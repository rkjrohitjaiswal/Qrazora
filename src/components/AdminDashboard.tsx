'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Activity,
  AlertTriangle,
  Check,
  Copy,
  Edit3,
  ExternalLink,
  LogOut,
  Pause,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { QrCodeDTO } from '@/lib/qr-service';
import { buildPermanentRedirectUrl } from '@/lib/env';

interface AdminDashboardProps {
  initialItems: QrCodeDTO[];
  username: string;
  canonicalBaseUrl: string;
  dbError?: string | null;
}

export function AdminDashboard({
  initialItems,
  username,
  canonicalBaseUrl,
  dbError = null,
}: AdminDashboardProps) {
  const router = useRouter();
  const [items, setItems] = useState<QrCodeDTO[]>(initialItems);
  const [errorMsg, setErrorMsg] = useState<string | null>(dbError);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Create form state
  const [newTitle, setNewTitle] = useState('');
  const [newDestination, setNewDestination] = useState('');
  const [creating, setCreating] = useState(false);

  // Edit modal state
  const [editingItem, setEditingItem] = useState<QrCodeDTO | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDestination, setEditDestination] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Delete safeguard modal state
  const [deletingItem, setDeletingItem] = useState<QrCodeDTO | null>(null);
  const [deleteConfirmCode, setDeleteConfirmCode] = useState('');
  const [deleting, setDeleting] = useState(false);

  const totalScans = items.reduce((sum, item) => sum + item.scanCount, 0);
  const activeCount = items.filter((item) => item.status === 'active').length;
  const pausedCount = items.filter((item) => item.status === 'paused').length;

  function resolveUrl(shortCode: string): string {
    const base =
      canonicalBaseUrl ||
      (typeof window !== 'undefined' ? window.location.origin : '');
    return buildPermanentRedirectUrl(shortCode, base);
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

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setCreating(true);

    try {
      const res = await fetch('/api/qr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newTitle,
          destinationUrl: newDestination,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not create QR code.');
        return;
      }
      setItems((prev) => [data.item, ...prev]);
      setNewTitle('');
      setNewDestination('');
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
      setItems((prev) => prev.map((q) => (q.id === item.id ? data.item : q)));
    } catch {
      setErrorMsg('Network error updating QR status.');
    }
  }

  function openEditModal(item: QrCodeDTO) {
    setEditingItem(item);
    setEditTitle(item.title);
    setEditDestination(item.destinationUrl);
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
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not update QR destination.');
        return;
      }
      setItems((prev) =>
        prev.map((q) => (q.id === editingItem.id ? data.item : q))
      );
      setEditingItem(null);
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
      const res = await fetch(`/api/qr/${deletingItem.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not delete QR code.');
        return;
      }
      setItems((prev) => prev.filter((q) => q.id !== deletingItem.id));
      setDeletingItem(null);
      setDeleteConfirmCode('');
    } catch {
      setErrorMsg('Network error deleting QR code.');
    } finally {
      setDeleting(false);
    }
  }

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
    window.location.assign('/admin/login');
  }

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-[#F3F0ED]">
            Admin Console
          </h1>
          <p className="mt-1 text-sm text-[#F3F0ED]/65">
            Signed in as <span className="text-[#E87945] font-medium">{username}</span> •
            Edit destinations, pause/resume, and monitor scan counts.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="rounded-xl border border-[#E87945]/40 bg-[#151619] px-4 py-2 text-sm font-medium text-[#E87945] hover:bg-[#E87945]/10"
          >
            Open QR Studio
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-2 rounded-xl border border-[#F3F0ED]/15 bg-[#151619] px-4 py-2 text-sm text-[#F3F0ED]/80 hover:border-red-500/40 hover:text-red-300"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="mb-6 flex items-center gap-3 rounded-xl border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Metrics Row */}
      <div className="mb-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="copper-panel-subtle rounded-2xl p-4">
          <div className="text-xs uppercase tracking-wider text-[#F3F0ED]/60">
            Total QR Codes
          </div>
          <div className="mt-1 text-2xl font-bold text-[#F3F0ED]">{items.length}</div>
        </div>
        <div className="copper-panel-subtle rounded-2xl p-4">
          <div className="text-xs uppercase tracking-wider text-[#F3F0ED]/60">
            Active
          </div>
          <div className="mt-1 text-2xl font-bold text-emerald-400">{activeCount}</div>
        </div>
        <div className="copper-panel-subtle rounded-2xl p-4">
          <div className="text-xs uppercase tracking-wider text-[#F3F0ED]/60">
            Paused
          </div>
          <div className="mt-1 text-2xl font-bold text-amber-400">{pausedCount}</div>
        </div>
        <div className="copper-panel-subtle rounded-2xl p-4">
          <div className="text-xs uppercase tracking-wider text-[#F3F0ED]/60">
            Total Scans
          </div>
          <div className="mt-1 text-2xl font-bold text-[#E87945]">{totalScans}</div>
        </div>
      </div>

      {/* Quick Create Dynamic QR */}
      <section className="copper-panel mb-8 rounded-2xl p-6">
        <div className="mb-4 flex items-center gap-2">
          <Plus className="h-5 w-5 text-[#E87945]" />
          <h2 className="text-lg font-semibold text-[#F3F0ED]">
            Create Dynamic QR Code
          </h2>
        </div>
        <form
          onSubmit={handleCreate}
          className="grid grid-cols-1 gap-4 md:grid-cols-12"
        >
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Title (e.g. Visiting Card — Alex)"
            required
            className="copper-input rounded-xl px-3.5 py-2.5 text-sm md:col-span-4"
          />
          <input
            type="url"
            value={newDestination}
            onChange={(e) => setNewDestination(e.target.value)}
            placeholder="Destination URL (https://...)"
            required
            className="copper-input rounded-xl px-3.5 py-2.5 font-mono text-sm md:col-span-6"
          />
          <button
            type="submit"
            disabled={creating}
            className="copper-btn inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm md:col-span-2"
          >
            {creating ? (
              <RefreshCw className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            <span>Mint QR</span>
          </button>
        </form>
      </section>

      {/* QR List */}
      <section className="space-y-4">
        {items.length === 0 ? (
          <div className="copper-panel-subtle rounded-2xl p-12 text-center">
            <QrCode className="mx-auto mb-3 h-10 w-10 text-[#E87945]/60" />
            <h3 className="text-lg font-medium text-[#F3F0ED]">No dynamic QRs yet</h3>
            <p className="mt-1 text-sm text-[#F3F0ED]/60">
              Create your first permanent dynamic QR code above or in the QR Studio.
            </p>
          </div>
        ) : (
          items.map((item) => {
            const permanentUrl = resolveUrl(item.shortCode);
            return (
              <div
                key={item.id}
                className="copper-panel-subtle rounded-2xl p-5 transition-colors hover:border-[#E87945]/40"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="text-base font-semibold text-[#F3F0ED]">
                        {item.title}
                      </h3>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          item.status === 'active'
                            ? 'border border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                            : 'border border-amber-500/35 bg-amber-500/10 text-amber-300'
                        }`}
                      >
                        {item.status === 'active' ? 'Active' : 'Paused'}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#E87945]/30 bg-[#090A0C] px-2.5 py-0.5 text-xs text-[#E87945]">
                        <Activity className="h-3 w-3" />
                        {item.scanCount} scans
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-[#F3F0ED]/50">Permanent Link:</span>
                      <code className="rounded bg-[#090A0C] px-2 py-0.5 font-mono text-[#E87945]">
                        {permanentUrl}
                      </code>
                      <button
                        type="button"
                        onClick={() => handleCopy(item)}
                        className="inline-flex items-center gap-1 rounded border border-[#F3F0ED]/15 px-2 py-0.5 text-[#F3F0ED]/75 hover:border-[#E87945]/40"
                      >
                        {copiedId === item.id ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-300" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" /> Copy
                          </>
                        )}
                      </button>
                      <a
                        href={`/r/${item.shortCode}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#F3F0ED]/65 hover:text-[#E87945]"
                      >
                        <ExternalLink className="h-3 w-3" /> Test
                      </a>
                    </div>

                    <div className="truncate text-xs text-[#F3F0ED]/70">
                      <span className="text-[#F3F0ED]/45">Destination: </span>
                      <span className="font-mono">{item.destinationUrl}</span>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Link
                      href={`/?qr=${item.id}`}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#E87945]/35 bg-[#090A0C] px-3 py-2 text-xs font-medium text-[#E87945] hover:bg-[#E87945]/10"
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      <span>Studio</span>
                    </Link>

                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#F3F0ED]/15 bg-[#090A0C] px-3 py-2 text-xs font-medium text-[#F3F0ED]/85 hover:border-[#E87945]/40"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>Edit Destination</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleStatus(item)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium ${
                        item.status === 'active'
                          ? 'border-amber-500/35 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                          : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                      }`}
                    >
                      {item.status === 'active' ? (
                        <>
                          <Pause className="h-3.5 w-3.5" /> Pause
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5" /> Resume
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setDeletingItem(item);
                        setDeleteConfirmCode('');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/35 bg-red-950/30 px-3 py-2 text-xs font-medium text-red-300 hover:bg-red-950/60"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </section>

      {/* Edit Destination Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="copper-panel w-full max-w-lg rounded-2xl p-6">
            <h2 className="text-lg font-semibold text-[#F3F0ED]">
              Edit Dynamic QR Destination
            </h2>
            <p className="mt-1 text-xs text-[#F3F0ED]/65">
              Short code{' '}
              <code className="text-[#E87945]">{editingItem.shortCode}</code> stays
              identical. Printed QR codes will redirect to the new destination
              immediately.
            </p>

            <form onSubmit={handleSaveEdit} className="mt-5 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-[#F3F0ED]/70">
                  Title
                </label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  required
                  className="copper-input w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-[#F3F0ED]/70">
                  Destination URL
                </label>
                <input
                  type="url"
                  value={editDestination}
                  onChange={(e) => setEditDestination(e.target.value)}
                  required
                  className="copper-input w-full rounded-xl px-3.5 py-2.5 font-mono text-sm"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="rounded-xl border border-[#F3F0ED]/15 px-4 py-2 text-sm text-[#F3F0ED]/80 hover:border-[#F3F0ED]/35"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="copper-btn rounded-xl px-4 py-2 text-sm"
                >
                  {savingEdit ? 'Saving...' : 'Save Destination'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Safeguard Confirmation Modal */}
      {deletingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="copper-panel w-full max-w-md rounded-2xl border-red-500/40 p-6">
            <div className="flex items-center gap-2.5 text-red-400">
              <AlertTriangle className="h-5 w-5" />
              <h2 className="text-lg font-semibold">Confirm Permanent Deletion</h2>
            </div>
            <p className="mt-2 text-sm text-[#F3F0ED]/75">
              Deleting <strong>{deletingItem.title}</strong> will permanently break any
              printed visiting cards using{' '}
              <code className="text-[#E87945]">/r/{deletingItem.shortCode}</code> and
              remove its scan history.
            </p>
            <p className="mt-3 text-xs text-[#F3F0ED]/65">
              Type <code className="text-[#E87945]">{deletingItem.shortCode}</code> to
              confirm:
            </p>
            <input
              type="text"
              value={deleteConfirmCode}
              onChange={(e) => setDeleteConfirmCode(e.target.value)}
              placeholder={deletingItem.shortCode}
              className="copper-input mt-2 w-full rounded-xl px-3.5 py-2 font-mono text-sm"
            />
            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeletingItem(null)}
                className="rounded-xl border border-[#F3F0ED]/15 px-4 py-2 text-sm text-[#F3F0ED]/80"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  deleting || deleteConfirmCode.trim() !== deletingItem.shortCode
                }
                onClick={handleConfirmDelete}
                className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {deleting ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
