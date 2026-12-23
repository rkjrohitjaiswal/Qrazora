'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Copy,
  CopyPlus,
  CreditCard,
  Download,
  Edit3,
  ExternalLink,
  Folder as FolderIcon,
  FolderPlus,
  Globe,
  LayoutGrid,
  List,
  MailCheck,
  MessageCircle,
  Pause,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  Trash2,
  UserSquare2,
  Wifi,
  Zap,
} from 'lucide-react';
import type { QrCodeDTO, QrDashboardStats } from '@/lib/qr-service';
import type { FolderDTO } from '@/lib/folder-service';
import { buildPermanentRedirectUrl } from '@/lib/env';
import {
  SaasBadge,
  SaasButton,
  SaasCard,
  SaasInput,
  SaasModal,
  SaasSkeleton,
} from '@/components/ui/SaasPrimitives';

interface TimelinePoint {
  date: string;
  totalScans: number;
  uniqueVisitors: number;
}

type TimelineRange = '7d' | '14d' | '30d' | '90d';

interface UserDashboardProps {
  initialItems: QrCodeDTO[];
  initialFolders: FolderDTO[];
  initialStats: QrDashboardStats;
  initialTotalPages: number;
  initialTotalFiltered: number;
  uniqueScanners: number;
  monthlyScans: number;
  maxMonthlyScans: number;
  timeline: TimelinePoint[];
  name: string;
  email: string;
  planLabel: string;
  maxQrCodes: number;
  canManageQr: boolean;
  canonicalBaseUrl: string;
  dbError?: string | null;
}

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function UserDashboard({
  initialItems,
  initialFolders,
  initialStats,
  initialTotalPages,
  initialTotalFiltered,
  uniqueScanners,
  monthlyScans,
  maxMonthlyScans,
  timeline: initialTimeline,
  name,
  planLabel,
  maxQrCodes,
  canManageQr,
  canonicalBaseUrl,
  dbError = null,
}: UserDashboardProps) {
  const [items, setItems] = useState<QrCodeDTO[]>(initialItems);
  const [folders, setFolders] = useState<FolderDTO[]>(initialFolders);
  const [stats, setStats] = useState<QrDashboardStats>(initialStats);

  // Scan Activity state
  const [timelineRange, setTimelineRange] = useState<TimelineRange>('14d');
  const [timeline, setTimeline] = useState<TimelinePoint[]>(initialTimeline);
  const [loadingTimeline, setLoadingTimeline] = useState(false);
  const [timelineError, setTimelineError] = useState<string | null>(null);
  const [hoveredPoint, setHoveredPoint] = useState<TimelinePoint | null>(null);

  // Filters & Pagination
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'paused'>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('list');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(initialTotalPages);
  const [totalFiltered, setTotalFiltered] = useState(initialTotalFiltered);
  const [loadingList, setLoadingList] = useState(false);

  // Feedback
  const [errorMsg, setErrorMsg] = useState<string | null>(dbError);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [resending, setResending] = useState(false);

  // Create QR
  const [newTitle, setNewTitle] = useState('');
  const [newDestination, setNewDestination] = useState('');
  const [newFolderId, setNewFolderId] = useState<string>('');
  const [creating, setCreating] = useState(false);

  // Edit QR Modal
  const [editingItem, setEditingItem] = useState<QrCodeDTO | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDestination, setEditDestination] = useState('');
  const [editFolderId, setEditFolderId] = useState<string>('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Delete QR Modal
  const [deletingItem, setDeletingItem] = useState<QrCodeDTO | null>(null);
  const [deleteConfirmCode, setDeleteConfirmCode] = useState('');
  const [deleting, setDeleting] = useState(false);

  // Bulk selection
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkFolderId, setBulkFolderId] = useState<string>('');
  const [bulkRunning, setBulkRunning] = useState(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  // Folder Modal
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<FolderDTO | null>(null);
  const [folderName, setFolderName] = useState('');
  const [folderColor, setFolderColor] = useState('#2457D6');
  const [savingFolder, setSavingFolder] = useState(false);

  const isFirstRender = useRef(true);

  const qrUsagePct = Math.min(
    100,
    Math.round((stats.totalCount / Math.max(1, maxQrCodes)) * 100)
  );
  const scanUsagePct = Math.min(
    100,
    Math.round((monthlyScans / Math.max(1, maxMonthlyScans)) * 100)
  );
  const maxTimelineScans = Math.max(1, ...timeline.map((t) => t.totalScans));
  const timelineHasScans = timeline.some((t) => t.totalScans > 0);
  const scanQuotaExhausted = monthlyScans >= maxMonthlyScans;

  const fetchTimelineRange = useCallback(
    async (range: TimelineRange) => {
      setTimelineRange(range);
      if (range === '14d') {
        setTimeline(initialTimeline);
        setTimelineError(null);
        return;
      }
      if (!canManageQr) return;
      setLoadingTimeline(true);
      setTimelineError(null);
      try {
        const res = await fetch(`/api/analytics/timeline?range=${range}`, {
          cache: 'no-store',
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !Array.isArray(data?.timeline)) {
          setTimelineError(data?.error || 'Could not load scan activity.');
          return;
        }
        setTimeline(data.timeline);
      } catch {
        setTimelineError('Network error loading scan activity.');
      } finally {
        setLoadingTimeline(false);
      }
    },
    [canManageQr, initialTimeline]
  );

  const fetchQrPage = useCallback(
    async (targetPage: number) => {
      if (!canManageQr) return;
      setLoadingList(true);
      setErrorMsg(null);

      try {
        const params = new URLSearchParams({
          page: String(targetPage),
          limit: '12',
          status: statusFilter,
          qrType: typeFilter,
          folderId: folderFilter,
        });
        if (searchQuery.trim()) {
          params.set('q', searchQuery.trim());
        }

        const res = await fetch(`/api/qr?${params.toString()}`, { cache: 'no-store' });
        const data = await res.json();
        if (!res.ok) {
          setErrorMsg(data.error || 'Could not load QR codes.');
          return;
        }
        setItems(data.items);
        setPage(data.pagination.page);
        setTotalPages(data.pagination.totalPages);
        setTotalFiltered(data.pagination.totalFiltered);
        setStats(data.stats);
        setSelectedIds([]);
      } catch {
        setErrorMsg('Network error loading QR codes.');
      } finally {
        setLoadingList(false);
      }
    },
    [canManageQr, folderFilter, searchQuery, statusFilter, typeFilter]
  );

  const refreshFolders = useCallback(async () => {
    if (!canManageQr) return;
    try {
      const res = await fetch('/api/folders', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && Array.isArray(data.items)) {
        setFolders(data.items);
      }
    } catch {
      // Non-fatal
    }
  }, [canManageQr]);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    const timer = setTimeout(() => {
      fetchQrPage(1);
    }, 220);
    return () => clearTimeout(timer);
  }, [searchQuery, statusFilter, typeFilter, folderFilter, fetchQrPage]);

  function resolveUrl(shortCode: string): string {
    const base =
      canonicalBaseUrl ||
      (typeof window !== 'undefined' ? window.location.origin : '');
    return buildPermanentRedirectUrl(shortCode, base);
  }

  function folderNameById(id: string | null): string | null {
    if (!id) return null;
    return folders.find((f) => f.id === id)?.name ?? null;
  }

  function resetLibraryFilters() {
    setSearchQuery('');
    setStatusFilter('all');
    setTypeFilter('all');
    setFolderFilter('all');
  }

  async function handleCopy(item: QrCodeDTO) {
    try {
      await navigator.clipboard.writeText(resolveUrl(item.shortCode));
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setErrorMsg('Failed to copy URL.');
    }
  }

  async function handleResendVerification() {
    setErrorMsg(null);
    setInfoMsg(null);
    setResending(true);
    try {
      const res = await fetch('/api/auth/resend-verification', { method: 'POST' });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(data?.error || 'Could not send verification email.');
      } else if (data?.sent) {
        setInfoMsg('Verification email sent. Please check your inbox.');
      } else {
        setInfoMsg(
          'Email delivery is not configured yet on this server. Set RESEND_API_KEY and EMAIL_FROM.'
        );
      }
    } catch {
      setErrorMsg('Network error sending verification email.');
    } finally {
      setResending(false);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setCreating(true);

    try {
      const res = await fetch('/api/qr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newTitle,
          destinationUrl: newDestination,
          folderId: newFolderId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not create QR code.');
        return;
      }
      setNewTitle('');
      setNewDestination('');
      setInfoMsg(`Created dynamic QR /r/${data.item.shortCode}`);
      await Promise.all([fetchQrPage(1), refreshFolders()]);
    } catch {
      setErrorMsg('Network error creating QR code.');
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleStatus(item: QrCodeDTO) {
    setErrorMsg(null);
    const nextStatus = item.status === 'active' ? 'paused' : 'active';
    try {
      const res = await fetch(`/api/qr/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not update QR status.');
        return;
      }
      await fetchQrPage(page);
    } catch {
      setErrorMsg('Network error updating QR status.');
    }
  }

  async function handleDuplicate(item: QrCodeDTO) {
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const res = await fetch(`/api/qr/${item.id}/duplicate`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not duplicate QR code.');
        return;
      }
      setInfoMsg(`Duplicated as /r/${data.item.shortCode}`);
      await Promise.all([fetchQrPage(1), refreshFolders()]);
    } catch {
      setErrorMsg('Network error duplicating QR code.');
    }
  }

  function openEditModal(item: QrCodeDTO) {
    setEditingItem(item);
    setEditTitle(item.title);
    setEditDestination(item.destinationUrl);
    setEditFolderId(item.folderId ?? '');
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingItem) return;
    setErrorMsg(null);
    setSavingEdit(true);

    try {
      const res = await fetch(`/api/qr/${editingItem.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: editTitle,
          destinationUrl: editDestination,
          folderId: editFolderId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not update QR code.');
        return;
      }
      setEditingItem(null);
      await Promise.all([fetchQrPage(page), refreshFolders()]);
    } catch {
      setErrorMsg('Network error saving changes.');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingItem) return;
    if (deleteConfirmCode.trim() !== deletingItem.shortCode) return;

    setErrorMsg(null);
    setDeleting(true);
    try {
      const res = await fetch(`/api/qr/${deletingItem.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not delete QR code.');
        return;
      }
      setDeletingItem(null);
      setDeleteConfirmCode('');
      await Promise.all([fetchQrPage(page), refreshFolders()]);
    } catch {
      setErrorMsg('Network error deleting QR code.');
    } finally {
      setDeleting(false);
    }
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleSelectAllOnPage() {
    if (selectedIds.length === items.length && items.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(items.map((i) => i.id));
    }
  }

  async function handleBulkAction(
    action: 'pause' | 'resume' | 'delete' | 'move_folder',
    folderId?: string | null
  ) {
    if (selectedIds.length === 0) return;
    setErrorMsg(null);
    setBulkRunning(true);
    try {
      const res = await fetch('/api/qr/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: selectedIds, action, folderId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Bulk operation failed.');
        return;
      }
      setConfirmBulkDelete(false);
      setSelectedIds([]);
      setInfoMsg(`Updated ${data.affectedCount} QR code(s).`);
      await Promise.all([fetchQrPage(page), refreshFolders()]);
    } catch {
      setErrorMsg('Network error executing bulk action.');
    } finally {
      setBulkRunning(false);
    }
  }

  function openNewFolderModal() {
    setEditingFolder(null);
    setFolderName('');
    setFolderColor('#2457D6');
    setFolderModalOpen(true);
  }

  function openRenameFolderModal(folder: FolderDTO) {
    setEditingFolder(folder);
    setFolderName(folder.name);
    setFolderColor(folder.color);
    setFolderModalOpen(true);
  }

  async function handleSaveFolder(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSavingFolder(true);

    try {
      const endpoint = editingFolder
        ? `/api/folders/${editingFolder.id}`
        : '/api/folders';
      const method = editingFolder ? 'PATCH' : 'POST';

      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: folderName, color: folderColor }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not save folder.');
        return;
      }
      setFolderModalOpen(false);
      await refreshFolders();
    } catch {
      setErrorMsg('Network error saving folder.');
    } finally {
      setSavingFolder(false);
    }
  }

  async function handleDeleteFolder(folder: FolderDTO) {
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/folders/${folder.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not delete folder.');
        return;
      }
      if (folderFilter === folder.id) {
        setFolderFilter('all');
      }
      await Promise.all([refreshFolders(), fetchQrPage(page)]);
    } catch {
      setErrorMsg('Network error deleting folder.');
    }
  }

  const quickActions = [
    {
      title: 'Create URL QR',
      subtitle: 'Dynamic website link',
      href: '/',
      icon: Globe,
      tone: 'text-[var(--color-primary)] bg-[var(--color-primary)]/10',
    },
    {
      title: 'Create vCard QR',
      subtitle: 'Digital contact card',
      href: '/',
      icon: UserSquare2,
      tone: 'text-[var(--color-accent)] bg-[var(--color-accent)]/10',
    },
    {
      title: 'Create Wi-Fi QR',
      subtitle: 'Instant network join',
      href: '/',
      icon: Wifi,
      tone: 'text-[var(--color-primary)] bg-[var(--color-primary)]/10',
    },
    {
      title: 'Create WhatsApp QR',
      subtitle: 'Pre-filled chat link',
      href: '/',
      icon: MessageCircle,
      tone: 'text-[var(--color-accent)] bg-[var(--color-accent)]/10',
    },
    {
      title: 'View all QR types',
      subtitle: '10 types, frames & logos',
      href: '/',
      icon: Sparkles,
      tone: 'text-[var(--color-primary)] bg-[var(--color-primary)]/10',
    },
  ];

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      {/* 1. Welcome Header */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            Welcome back, {name}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {stats.activeCount} active dynamic QR codes ·{' '}
            {stats.totalScans.toLocaleString()} total scans · {planLabel} plan
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/dashboard/analytics"
            className="saas-btn-secondary inline-flex items-center gap-2 px-4 py-2.5 text-sm"
          >
            <BarChart3 className="h-4 w-4 text-[var(--color-accent)]" />
            <span>View Analytics</span>
          </Link>
          <Link
            href="/"
            className="saas-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-sm"
          >
            <Plus className="h-4 w-4" />
            <span>Create QR Code</span>
          </Link>
        </div>
      </header>

      {/* Alerts */}
      {!canManageQr && (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-2xl border border-amber-300/50 bg-[var(--bg-warning)] px-5 py-4 text-sm text-[var(--text-primary)] sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <MailCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div>
              <p className="font-semibold">Email verification required</p>
              <p className="text-xs text-[var(--text-muted)]">
                Verify your email address to create, edit, organize, or delete dynamic QR codes.
              </p>
            </div>
          </div>
          <SaasButton
            type="button"
            size="sm"
            onClick={handleResendVerification}
            disabled={resending}
          >
            {resending && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
            <span>{resending ? 'Sending...' : 'Resend Verification Email'}</span>
          </SaasButton>
        </div>
      )}

      {scanQuotaExhausted && canManageQr && (
        <div className="flex flex-col gap-2 rounded-2xl border border-amber-300/50 bg-[var(--bg-warning)] px-5 py-3.5 text-xs text-[var(--text-primary)] sm:flex-row sm:items-center sm:justify-between">
          <span>
            <strong>
              Monthly scan limit reached ({monthlyScans.toLocaleString()}/
              {maxMonthlyScans.toLocaleString()}):
            </strong>{' '}
            Physical QR redirects remain active while detailed analytics pause until next month or plan upgrade.
          </span>
          <Link
            href="/dashboard/billing"
            className="shrink-0 font-semibold text-[var(--color-primary)] hover:underline"
          >
            Upgrade Plan &rarr;
          </Link>
        </div>
      )}

      {infoMsg && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-2xl border border-[var(--color-accent)]/30 bg-[var(--bg-success)] px-4 py-3 text-sm text-[var(--text-primary)]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--color-accent)]" />
          <span>{infoMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchQrPage(page)}
            className="rounded-lg border border-red-200 bg-white px-3 py-1 text-xs font-semibold text-red-700 hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      )}

      {/* 2. KPI Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SaasCard padding="md">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Total QR Codes
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--color-primary)]/10 text-[var(--color-primary)]">
              <QrCode className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 font-heading text-3xl font-bold text-[var(--text-primary)]">
            {stats.totalCount.toLocaleString()}
          </div>
          <div className="mt-1.5 text-xs text-[var(--text-muted)]">
            {stats.activeCount} active · {stats.pausedCount} paused
          </div>
        </SaasCard>

        <SaasCard padding="md">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Active Dynamic QRs
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--bg-success)] text-[var(--color-accent)]">
              <Zap className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 font-heading text-3xl font-bold text-[var(--color-primary)]">
            {stats.activeCount.toLocaleString()}
          </div>
          <div className="mt-1.5 text-xs text-[var(--text-muted)]">
            {stats.pausedCount} paused
          </div>
        </SaasCard>

        <SaasCard padding="md">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Total Scans
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--color-accent)]/10 text-[var(--color-accent)]">
              <Activity className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 font-heading text-3xl font-bold text-[var(--text-primary)]">
            {stats.totalScans.toLocaleString()}
          </div>
          <div className="mt-1.5 text-xs text-[var(--text-muted)]">
            {uniqueScanners.toLocaleString()} unique visitors (30d)
          </div>
        </SaasCard>

        <SaasCard padding="md">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Monthly Scans
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--color-primary)]/10 text-[var(--color-primary)]">
              <BarChart3 className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 font-heading text-3xl font-bold text-[var(--color-accent)]">
            {monthlyScans.toLocaleString()}
          </div>
          <div className="mt-1.5 text-xs text-[var(--text-muted)]">
            of {maxMonthlyScans.toLocaleString()} monthly quota
          </div>
        </SaasCard>
      </section>

      {/* 3. Scan Activity & 6. Subscription + Usage */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <SaasCard className="lg:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-heading text-base font-semibold text-[var(--text-primary)]">
                Scan Activity
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Daily scan volume and unique visitors
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div
                role="group"
                aria-label="Scan activity date range"
                className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 text-xs"
              >
                {(['7d', '14d', '30d', '90d'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => fetchTimelineRange(r)}
                    className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
                      timelineRange === r
                        ? 'bg-[var(--bg-surface)] text-[var(--color-primary)] shadow-xs'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {r.toUpperCase()}
                  </button>
                ))}
              </div>
              <Link
                href="/dashboard/analytics"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--color-primary)] hover:underline"
              >
                <span>Details</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          {loadingTimeline ? (
            <div className="space-y-3 py-4">
              <SaasSkeleton className="h-36 w-full" />
              <div className="flex justify-between">
                <SaasSkeleton className="h-3 w-16" />
                <SaasSkeleton className="h-3 w-16" />
              </div>
            </div>
          ) : timelineError ? (
            <div className="flex h-40 flex-col items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-center text-xs text-red-700">
              <span>{timelineError}</span>
              <button
                type="button"
                onClick={() => fetchTimelineRange(timelineRange)}
                className="rounded-lg border border-red-200 bg-white px-3 py-1 font-semibold hover:bg-red-100"
              >
                Retry
              </button>
            </div>
          ) : timeline.length === 0 || !timelineHasScans ? (
            <div className="flex h-44 flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 text-center">
              <BarChart3 className="mb-2 h-6 w-6 text-[var(--text-muted)]/60" />
              <p className="text-sm font-medium text-[var(--text-primary)]">
                No scan activity in this period
              </p>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Scan data will appear here once your dynamic QR codes receive traffic.
              </p>
            </div>
          ) : (
            <div>
              <div className="mb-2 flex h-5 items-center justify-between text-xs text-[var(--text-muted)]">
                <span>
                  {hoveredPoint
                    ? `${hoveredPoint.date}: ${hoveredPoint.totalScans.toLocaleString()} scans (${hoveredPoint.uniqueVisitors.toLocaleString()} unique)`
                    : 'Hover or focus a bar to inspect daily scans'}
                </span>
                <span className="font-mono text-[11px]">
                  Peak: {maxTimelineScans.toLocaleString()}
                </span>
              </div>
              <div className="flex gap-3">
                <div className="flex h-36 flex-col justify-between py-1 text-right font-mono text-[10px] text-[var(--text-muted)]">
                  <span>{maxTimelineScans}</span>
                  <span>{Math.round(maxTimelineScans / 2)}</span>
                  <span>0</span>
                </div>
                <div className="flex h-36 flex-1 items-end gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 pt-2 pb-1">
                  {timeline.map((pt) => {
                    const pct = Math.max(
                      6,
                      Math.round((pt.totalScans / maxTimelineScans) * 100)
                    );
                    return (
                      <button
                        key={pt.date}
                        type="button"
                        onMouseEnter={() => setHoveredPoint(pt)}
                        onMouseLeave={() => setHoveredPoint(null)}
                        onFocus={() => setHoveredPoint(pt)}
                        onBlur={() => setHoveredPoint(null)}
                        aria-label={`${pt.date}: ${pt.totalScans} scans, ${pt.uniqueVisitors} unique visitors`}
                        className="group flex h-full flex-1 flex-col items-center justify-end focus:outline-none"
                      >
                        <div
                          className="w-full rounded-t-md bg-[var(--color-primary)]/80 transition-colors group-hover:bg-[var(--color-accent)] group-focus:bg-[var(--color-accent)]"
                          style={{ height: `${pt.totalScans === 0 ? 4 : pct}%` }}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="mt-2 flex justify-between pl-8 font-mono text-[11px] text-[var(--text-muted)]">
                <span>{timeline[0]?.date}</span>
                <span>{timeline[Math.floor(timeline.length / 2)]?.date}</span>
                <span>{timeline[timeline.length - 1]?.date}</span>
              </div>
            </div>
          )}
        </SaasCard>

        {/* Subscription & Usage */}
        <SaasCard className="flex flex-col justify-between lg:col-span-5">
          <div>
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-heading text-base font-semibold text-[var(--text-primary)]">
                  Subscription & Usage
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Live plan entitlements and monthly quota
                </p>
              </div>
              <SaasBadge tone="success">{planLabel} Plan</SaasBadge>
            </div>

            <div className="mt-6 space-y-5">
              <div>
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-[var(--text-primary)]">
                    QR Creation Usage
                  </span>
                  <span className="font-mono font-semibold text-[var(--text-primary)]">
                    {stats.totalCount.toLocaleString()} / {maxQrCodes.toLocaleString()}
                  </span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-canvas)]">
                  <div
                    className="h-full rounded-full bg-[var(--color-primary)] transition-all"
                    style={{ width: `${qrUsagePct}%` }}
                  />
                </div>
                <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                  {qrUsagePct}% of active QR slots used
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-[var(--text-primary)]">
                    Monthly Scan Usage
                  </span>
                  <span className="font-mono font-semibold text-[var(--text-primary)]">
                    {monthlyScans.toLocaleString()} / {maxMonthlyScans.toLocaleString()}
                  </span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-canvas)]">
                  <div
                    className="h-full rounded-full bg-[var(--color-accent)] transition-all"
                    style={{ width: `${scanUsagePct}%` }}
                  />
                </div>
                <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                  {scanUsagePct}% of monthly tracked scan allowance
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
            <span className="text-xs text-[var(--text-muted)]">
              Unlock higher scan limits & CSV exports
            </span>
            <Link
              href="/dashboard/billing"
              className="saas-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--color-primary)]"
            >
              <CreditCard className="h-3.5 w-3.5" />
              <span>Upgrade Plan</span>
            </Link>
          </div>
        </SaasCard>
      </section>

      {/* 4. Quick Actions */}
      <section aria-label="Quick Actions">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-heading text-sm font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Quick Actions
          </h2>
          <Link
            href="/"
            className="text-xs font-semibold text-[var(--color-primary)] hover:underline"
          >
            Open QR Studio &rarr;
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {quickActions.map((qa) => {
            const Icon = qa.icon;
            return (
              <Link
                key={qa.title}
                href={qa.href}
                className="saas-card group p-4 transition-all hover:border-[var(--color-primary)]/40"
              >
                <div
                  className={`inline-flex h-9 w-9 items-center justify-center rounded-xl ${qa.tone}`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <div className="mt-3 text-sm font-semibold text-[var(--text-primary)] group-hover:text-[var(--color-primary)]">
                  {qa.title}
                </div>
                <div className="mt-0.5 text-xs text-[var(--text-muted)]">
                  {qa.subtitle}
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Quick Create Dynamic QR Bar */}
      <SaasCard>
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--color-primary)]/10 text-[var(--color-primary)]">
              <Plus className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-heading text-base font-semibold text-[var(--text-primary)]">
                Quick Create Dynamic QR
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Mint a permanent{' '}
                <code className="text-[var(--color-primary)]">/r/[shortCode]</code> link in seconds.
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleCreate} className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <SaasInput
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="QR Title (e.g. Visiting Card)"
            required
            disabled={!canManageQr}
            className="disabled:bg-[var(--bg-canvas)] disabled:opacity-60 md:col-span-3"
          />
          <SaasInput
            type="url"
            value={newDestination}
            onChange={(e) => setNewDestination(e.target.value)}
            placeholder="Destination URL (https://...)"
            required
            disabled={!canManageQr}
            className="font-mono disabled:bg-[var(--bg-canvas)] disabled:opacity-60 md:col-span-5"
          />
          <select
            value={newFolderId}
            onChange={(e) => setNewFolderId(e.target.value)}
            disabled={!canManageQr}
            aria-label="Assign to folder"
            className="saas-input px-3 py-2.5 text-sm disabled:bg-[var(--bg-canvas)] disabled:opacity-60 md:col-span-2"
          >
            <option value="">No Folder</option>
            {folders.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
          <SaasButton
            type="submit"
            disabled={!canManageQr || creating}
            className="md:col-span-2"
          >
            {creating ? (
              <RefreshCw className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            <span>{creating ? 'Creating...' : 'Create QR'}</span>
          </SaasButton>
        </form>
      </SaasCard>

      {/* Folders Bar */}
      {canManageQr && (
        <section id="folders" className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFolderFilter('all')}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors ${
              folderFilter === 'all'
                ? 'bg-[var(--color-primary)] text-white'
                : 'border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            All QRs ({stats.totalCount})
          </button>
          <button
            type="button"
            onClick={() => setFolderFilter('unfiled')}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors ${
              folderFilter === 'unfiled'
                ? 'bg-[var(--color-primary)] text-white'
                : 'border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            Unfiled
          </button>
          {folders.map((folder) => (
            <div key={folder.id} className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => setFolderFilter(folder.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  folderFilter === folder.id
                    ? 'bg-[var(--color-primary)] text-white'
                    : 'border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--text-muted)]'
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: folder.color }}
                />
                <span>{folder.name}</span>
                <span className="opacity-70">({folder.qrCount})</span>
              </button>
              <button
                type="button"
                onClick={() => openRenameFolderModal(folder)}
                aria-label={`Rename folder ${folder.name}`}
                title="Rename folder"
                className="rounded-lg p-1 text-[var(--text-muted)] hover:text-[var(--color-primary)]"
              >
                <Edit3 className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => handleDeleteFolder(folder)}
                aria-label={`Delete folder ${folder.name}`}
                title="Delete folder"
                className="rounded-lg p-1 text-[var(--text-muted)] hover:text-red-600"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={openNewFolderModal}
            className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-[var(--color-primary)]/40 bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--color-primary)] hover:bg-[var(--color-primary)]/5"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            <span>New Folder</span>
          </button>
        </section>
      )}

      {/* 5. Recent QR Codes & Library */}
      <SaasCard className="scroll-mt-6" padding="md">
        <div id="qr-library" className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-heading text-lg font-semibold text-[var(--text-primary)]">
              Recent QR Codes
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Manage dynamic destinations, status, exports, and per-QR analytics.
            </p>
          </div>
          <button
            type="button"
            onClick={resetLibraryFilters}
            className="text-xs font-semibold text-[var(--color-primary)] hover:underline"
          >
            View all QR Codes ({stats.totalCount})
          </button>
        </div>

        <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                disabled={!canManageQr}
                placeholder="Search by title or short code..."
                aria-label="Search QR codes"
                className="saas-input w-full py-2 pl-9 pr-3 text-sm"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'all' | 'active' | 'paused')
              }
              disabled={!canManageQr}
              aria-label="Filter by status"
              className="saas-input px-3 py-2 text-sm"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="paused">Paused</option>
            </select>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              disabled={!canManageQr}
              aria-label="Filter by QR type"
              className="saas-input px-3 py-2 text-sm"
            >
              <option value="all">All Types</option>
              <option value="url">URL</option>
              <option value="vcard">vCard</option>
              <option value="wifi">Wi-Fi</option>
              <option value="multilink">Multi-Link</option>
              <option value="whatsapp">WhatsApp</option>
              <option value="upi">UPI</option>
              <option value="email">Email</option>
              <option value="phone">Phone</option>
              <option value="sms">SMS</option>
              <option value="text">Text</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            {canManageQr && items.length > 0 && (
              <button
                type="button"
                onClick={toggleSelectAllOnPage}
                className="saas-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs"
              >
                {selectedIds.length === items.length ? (
                  <CheckSquare className="h-3.5 w-3.5 text-[var(--color-primary)]" />
                ) : (
                  <Square className="h-3.5 w-3.5" />
                )}
                <span>Select Page</span>
              </button>
            )}
            <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-label="List view"
                className={`rounded-lg p-1.5 ${
                  viewMode === 'list'
                    ? 'bg-[var(--bg-surface)] text-[var(--color-primary)] shadow-xs'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <List className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label="Grid view"
                className={`rounded-lg p-1.5 ${
                  viewMode === 'grid'
                    ? 'bg-[var(--bg-surface)] text-[var(--color-primary)] shadow-xs'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Bulk Action Bar */}
        {selectedIds.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--color-primary)]/25 bg-[var(--color-primary)]/5 px-4 py-2.5 text-xs">
            <span className="font-semibold text-[var(--text-primary)]">
              {selectedIds.length} selected
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={bulkRunning}
                onClick={() => handleBulkAction('pause')}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-medium text-[var(--text-primary)] hover:bg-[var(--bg-warning)]"
              >
                Pause
              </button>
              <button
                type="button"
                disabled={bulkRunning}
                onClick={() => handleBulkAction('resume')}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-medium text-[var(--color-accent)] hover:bg-[var(--bg-success)]"
              >
                Resume
              </button>
              {folders.length > 0 && (
                <div className="inline-flex items-center gap-1">
                  <select
                    value={bulkFolderId}
                    onChange={(e) => setBulkFolderId(e.target.value)}
                    aria-label="Target folder for bulk move"
                    className="saas-input rounded-lg px-2 py-1 text-xs"
                  >
                    <option value="">Unfiled</option>
                    {folders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={bulkRunning}
                    onClick={() =>
                      handleBulkAction('move_folder', bulkFolderId || null)
                    }
                    className="saas-btn-primary rounded-lg px-2.5 py-1 text-xs"
                  >
                    Move
                  </button>
                </div>
              )}
              <button
                type="button"
                disabled={bulkRunning}
                onClick={() => setConfirmBulkDelete(true)}
                className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 font-medium text-red-600 hover:bg-red-100"
              >
                Delete
              </button>
            </div>
          </div>
        )}

        {/* Content */}
        {!canManageQr ? (
          <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-10 text-center">
            <p className="text-sm text-[var(--text-muted)]">
              QR library is locked until your email address is verified.
            </p>
          </div>
        ) : loadingList ? (
          <div className="space-y-3 py-4">
            {[1, 2, 3].map((n) => (
              <SaasSkeleton key={n} className="h-20 w-full rounded-xl" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-10 text-center">
            <QrCode className="mx-auto mb-2.5 h-7 w-7 text-[var(--text-muted)]/60" />
            <p className="text-sm font-medium text-[var(--text-primary)]">
              No matching QR codes found
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Try adjusting your filters, or create your first dynamic QR code above.
            </p>
          </div>
        ) : (
          <div
            className={
              viewMode === 'grid'
                ? 'grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3'
                : 'space-y-3'
            }
          >
            {items.map((item) => {
              const shortUrl = resolveUrl(item.shortCode);
              const isPaused = item.status === 'paused';
              const isSelected = selectedIds.includes(item.id);
              const assignedFolder = folderNameById(item.folderId);

              return (
                <div
                  key={item.id}
                  className={`flex flex-col justify-between gap-4 rounded-xl border bg-[var(--bg-surface)] p-4 transition-all ${
                    isSelected
                      ? 'border-[var(--color-primary)] ring-2 ring-[var(--color-primary)]/12'
                      : 'border-[var(--border-subtle)] hover:border-[var(--text-muted)]/40'
                  } ${viewMode === 'list' ? 'lg:flex-row lg:items-center' : ''}`}
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleSelect(item.id)}
                        aria-label={`Select ${item.title}`}
                        className="text-[var(--text-muted)] hover:text-[var(--color-primary)]"
                      >
                        {isSelected ? (
                          <CheckSquare className="h-4 w-4 text-[var(--color-primary)]" />
                        ) : (
                          <Square className="h-4 w-4" />
                        )}
                      </button>
                      <h3 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {item.title}
                      </h3>
                      <SaasBadge tone={isPaused ? 'warning' : 'success'}>
                        {isPaused ? 'Paused' : 'Active'}
                      </SaasBadge>
                      <SaasBadge tone="neutral" className="uppercase">
                        {item.qrType}
                      </SaasBadge>
                      <SaasBadge tone="primary" className="capitalize">
                        {item.qrMode}
                      </SaasBadge>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-canvas)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-primary)]">
                        <Activity className="h-3 w-3 text-[var(--color-accent)]" />
                        {item.scanCount.toLocaleString()} scans
                      </span>
                      {assignedFolder && (
                        <SaasBadge tone="neutral">
                          <FolderIcon className="h-3 w-3 text-[var(--color-primary)]" />
                          {assignedFolder}
                        </SaasBadge>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <code className="rounded-md bg-[var(--bg-canvas)] px-2 py-0.5 font-mono font-medium text-[var(--color-primary)]">
                        /r/{item.shortCode}
                      </code>
                      <button
                        type="button"
                        onClick={() => handleCopy(item)}
                        className="inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--color-primary)]"
                        title="Copy permanent QR URL"
                      >
                        {copiedId === item.id ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-[var(--color-accent)]" />
                            <span className="font-medium text-[var(--color-accent)]">
                              Copied
                            </span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span className="hidden max-w-[220px] truncate sm:inline">
                              {shortUrl}
                            </span>
                          </>
                        )}
                      </button>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        Updated {formatShortDate(item.updatedAt)}
                      </span>
                    </div>

                    <div className="truncate font-mono text-xs text-[var(--text-muted)]">
                      &rarr; {item.destinationUrl || '(typed payload)'}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Link
                      href={`/dashboard/qr/${item.id}`}
                      className="saas-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs"
                    >
                      <BarChart3 className="h-3.5 w-3.5 text-[var(--color-accent)]" />
                      <span>View</span>
                    </Link>

                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      className="saas-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>Edit</span>
                    </button>

                    <Link
                      href={`/?qr=${item.id}`}
                      className="saas-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs"
                      title="Open in QR Studio to export PNG/SVG"
                    >
                      <Download className="h-3.5 w-3.5 text-[var(--color-primary)]" />
                      <span>Download</span>
                    </Link>

                    <button
                      type="button"
                      onClick={() => handleDuplicate(item)}
                      title="Duplicate QR"
                      aria-label={`Duplicate ${item.title}`}
                      className="saas-btn-secondary inline-flex items-center rounded-lg px-2.5 py-1.5 text-xs"
                    >
                      <CopyPlus className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleStatus(item)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                        isPaused
                          ? 'border-[var(--color-accent)]/30 bg-[var(--bg-success)] text-[#0D7A4B]'
                          : 'border-amber-300/50 bg-[var(--bg-warning)] text-[#9A5B13]'
                      }`}
                    >
                      {isPaused ? (
                        <>
                          <Play className="h-3.5 w-3.5" />
                          <span>Resume</span>
                        </>
                      ) : (
                        <>
                          <Pause className="h-3.5 w-3.5" />
                          <span>Pause</span>
                        </>
                      )}
                    </button>

                    <a
                      href={`/r/${item.shortCode}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="saas-btn-secondary inline-flex items-center rounded-lg px-2 py-1.5 text-xs"
                      title="Test redirect"
                      aria-label={`Test redirect for ${item.title}`}
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>

                    <button
                      type="button"
                      onClick={() => {
                        setDeletingItem(item);
                        setDeleteConfirmCode('');
                      }}
                      className="inline-flex items-center rounded-lg border border-red-200 bg-red-50 px-2 py-1.5 text-xs text-red-600 hover:bg-red-100"
                      title="Delete QR code"
                      aria-label={`Delete ${item.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {canManageQr && totalPages > 1 && (
          <div className="mt-6 flex items-center justify-between border-t border-[var(--border-subtle)] pt-4 text-xs text-[var(--text-muted)]">
            <span>
              Page {page} of {totalPages} ({totalFiltered} total)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1 || loadingList}
                onClick={() => fetchQrPage(page - 1)}
                className="saas-btn-secondary inline-flex items-center gap-1 rounded-lg px-3 py-1.5 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>Previous</span>
              </button>
              <button
                type="button"
                disabled={page >= totalPages || loadingList}
                onClick={() => fetchQrPage(page + 1)}
                className="saas-btn-secondary inline-flex items-center gap-1 rounded-lg px-3 py-1.5 disabled:opacity-40"
              >
                <span>Next</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </SaasCard>

      {/* Edit QR Modal */}
      <SaasModal
        open={Boolean(editingItem)}
        onClose={() => setEditingItem(null)}
        title="Edit Dynamic QR"
        description={
          editingItem
            ? `Short code /r/${editingItem.shortCode} stays unchanged.`
            : undefined
        }
      >
        {editingItem && (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Title
              </label>
              <SaasInput
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                required
              />
            </div>

            {editingItem.qrType === 'url' && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Destination URL
                </label>
                <SaasInput
                  type="url"
                  value={editDestination}
                  onChange={(e) => setEditDestination(e.target.value)}
                  required
                  className="font-mono"
                />
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Folder
              </label>
              <select
                value={editFolderId}
                onChange={(e) => setEditFolderId(e.target.value)}
                className="saas-input w-full px-3.5 py-2.5 text-sm"
              >
                <option value="">No Folder</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <SaasButton
                type="button"
                variant="secondary"
                onClick={() => setEditingItem(null)}
              >
                Cancel
              </SaasButton>
              <SaasButton type="submit" disabled={savingEdit}>
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </SaasButton>
            </div>
          </form>
        )}
      </SaasModal>

      {/* Delete Safeguard Modal */}
      <SaasModal
        open={Boolean(deletingItem)}
        onClose={() => setDeletingItem(null)}
        title="Delete Permanent QR Code?"
        maxWidthClass="max-w-md"
      >
        {deletingItem && (
          <div>
            <p className="text-sm text-[var(--text-muted)]">
              This will permanently break any printed QR codes using{' '}
              <code className="text-[var(--color-primary)]">/r/{deletingItem.shortCode}</code>.
            </p>
            <p className="mt-3 text-xs text-[var(--text-muted)]">
              Type <strong className="text-[var(--text-primary)]">{deletingItem.shortCode}</strong>{' '}
              to confirm deletion:
            </p>
            <SaasInput
              type="text"
              value={deleteConfirmCode}
              onChange={(e) => setDeleteConfirmCode(e.target.value)}
              placeholder={deletingItem.shortCode}
              className="mt-2 font-mono"
            />
            <div className="mt-5 flex justify-end gap-3">
              <SaasButton
                type="button"
                variant="secondary"
                onClick={() => setDeletingItem(null)}
              >
                Cancel
              </SaasButton>
              <SaasButton
                type="button"
                variant="danger"
                disabled={deleting || deleteConfirmCode.trim() !== deletingItem.shortCode}
                onClick={handleConfirmDelete}
              >
                {deleting ? 'Deleting...' : 'Delete Permanently'}
              </SaasButton>
            </div>
          </div>
        )}
      </SaasModal>

      {/* Bulk Delete Confirmation Modal */}
      <SaasModal
        open={confirmBulkDelete}
        onClose={() => setConfirmBulkDelete(false)}
        title={`Delete ${selectedIds.length} QR Code(s)?`}
        description="This will permanently delete the selected QR codes and their scan history."
        maxWidthClass="max-w-md"
      >
        <div className="mt-2 flex justify-end gap-3">
          <SaasButton
            type="button"
            variant="secondary"
            onClick={() => setConfirmBulkDelete(false)}
          >
            Cancel
          </SaasButton>
          <SaasButton
            type="button"
            variant="danger"
            disabled={bulkRunning}
            onClick={() => handleBulkAction('delete')}
          >
            {bulkRunning ? 'Deleting...' : 'Delete Selected'}
          </SaasButton>
        </div>
      </SaasModal>

      {/* Folder Create / Rename Modal */}
      <SaasModal
        open={folderModalOpen}
        onClose={() => setFolderModalOpen(false)}
        title={editingFolder ? 'Rename Folder' : 'Create Folder'}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveFolder} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Folder Name
            </label>
            <SaasInput
              type="text"
              value={folderName}
              onChange={(e) => setFolderName(e.target.value)}
              required
              maxLength={60}
              placeholder="e.g. Visiting Cards"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Color Tag
            </label>
            <input
              type="color"
              value={folderColor}
              onChange={(e) => setFolderColor(e.target.value)}
              className="h-10 w-16 cursor-pointer rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <SaasButton
              type="button"
              variant="secondary"
              onClick={() => setFolderModalOpen(false)}
            >
              Cancel
            </SaasButton>
            <SaasButton type="submit" disabled={savingFolder}>
              {savingFolder ? 'Saving...' : 'Save Folder'}
            </SaasButton>
          </div>
        </form>
      </SaasModal>
    </div>
  );
}
