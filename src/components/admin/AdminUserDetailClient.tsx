'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowLeft, CheckCircle2, RefreshCw } from 'lucide-react';
import { SaasBadge, SaasCard } from '@/components/ui/SaasPrimitives';

interface UserDetailData {
  user: {
    id: string;
    name: string;
    email: string;
    role: 'user' | 'admin';
    status: 'active' | 'suspended' | 'pending_verification';
    emailVerified: boolean;
    planId: string;
    lastLoginAt: string | null;
    createdAt: string;
  };
  usage: {
    qrCount: number;
    monthlyScans: number;
    monthlyScanLimit: number;
  };
  recentQrs: {
    id: string;
    shortCode: string;
    title: string;
    qrType: string;
    status: string;
    scanCount: number;
  }[];
}

export function AdminUserDetailClient({ userId }: { userId: string }) {
  const [data, setData] = useState<UserDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/users/${userId}`, { cache: 'no-store' });
      const body = await res.json();
      if (!res.ok) {
        setError(body.error || 'Could not load user.');
        return;
      }
      setData(body);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    load();
  }, [load]);

  async function patchUser(payload: Record<string, unknown>, message: string) {
    setSaving(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.error || 'Action failed.');
        return;
      }
      setInfo(message);
      await load();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <Link
        href="/admin/users"
        className="mb-6 inline-flex items-center gap-1.5 text-xs font-semibold text-[#2457D6] hover:underline"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Users
      </Link>

      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertTriangle className="h-4 w-4 text-red-600" />
          <span>{error}</span>
        </div>
      )}
      {info && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-[#13A895]/30 bg-[#E6F7EF] px-4 py-3 text-sm text-[#17243A]">
          <CheckCircle2 className="h-4 w-4 text-[#13A895]" />
          <span>{info}</span>
        </div>
      )}

      {loading || !data ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-[#66758A]">
          <RefreshCw className="h-4 w-4 animate-spin text-[#2457D6]" />
          <span>Loading user details...</span>
        </div>
      ) : (
        <div className="space-y-6">
          <SaasCard>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h1 className="font-heading text-2xl font-bold text-[#17243A]">
                  {data.user.name}
                </h1>
                <p className="text-sm text-[#66758A]">{data.user.email}</p>
                <div className="mt-2.5 flex flex-wrap gap-2 text-xs">
                  <SaasBadge tone={data.user.role === 'admin' ? 'primary' : 'neutral'} className="uppercase">
                    {data.user.role}
                  </SaasBadge>
                  <SaasBadge tone="neutral" className="uppercase">
                    {data.user.planId}
                  </SaasBadge>
                  <SaasBadge tone={data.user.status === 'active' ? 'success' : 'warning'} className="capitalize">
                    {data.user.status}
                  </SaasBadge>
                  <SaasBadge tone={data.user.emailVerified ? 'success' : 'neutral'}>
                    {data.user.emailVerified ? 'Verified' : 'Unverified'}
                  </SaasBadge>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    patchUser(
                      { status: data.user.status === 'suspended' ? 'active' : 'suspended' },
                      data.user.status === 'suspended'
                        ? 'User reactivated.'
                        : 'User suspended and sessions revoked.'
                    )
                  }
                  className="rounded-xl border border-amber-300/60 bg-[#FFF3DF] px-3 py-1.5 text-xs font-semibold text-[#9A5B13]"
                >
                  {data.user.status === 'suspended' ? 'Reactivate' : 'Suspend'}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    patchUser(
                      { emailVerified: !data.user.emailVerified },
                      'Email verification status updated.'
                    )
                  }
                  className="saas-btn-secondary px-3 py-1.5 text-xs"
                >
                  {data.user.emailVerified ? 'Mark Unverified' : 'Mark Verified'}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    patchUser(
                      { role: data.user.role === 'admin' ? 'user' : 'admin' },
                      'User role updated.'
                    )
                  }
                  className="rounded-xl border border-[#2457D6]/30 bg-[#2457D6]/10 px-3 py-1.5 text-xs font-semibold text-[#2457D6]"
                >
                  {data.user.role === 'admin' ? 'Demote to User' : 'Promote to Admin'}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    patchUser({ revokeSessions: true }, 'All user sessions revoked.')
                  }
                  className="rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-100"
                >
                  Revoke Sessions
                </button>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-[#E8EDF5] bg-[#F7F8FC] p-4">
                <div className="text-xs font-medium text-[#66758A]">QR Codes Created</div>
                <div className="mt-1 font-heading text-2xl font-bold text-[#17243A]">
                  {data.usage.qrCount}
                </div>
              </div>
              <div className="rounded-xl border border-[#E8EDF5] bg-[#F7F8FC] p-4">
                <div className="text-xs font-medium text-[#66758A]">Monthly Scans</div>
                <div className="mt-1 font-heading text-2xl font-bold text-[#2457D6]">
                  {data.usage.monthlyScans} / {data.usage.monthlyScanLimit}
                </div>
              </div>
            </div>
          </SaasCard>

          <SaasCard>
            <h2 className="font-heading mb-4 text-base font-semibold text-[#17243A]">
              Recent QR Codes
            </h2>
            {data.recentQrs.length === 0 ? (
              <p className="text-xs text-[#66758A]">No QR codes created yet.</p>
            ) : (
              <div className="space-y-2 text-xs">
                {data.recentQrs.map((q) => (
                  <div
                    key={q.id}
                    className="flex items-center justify-between rounded-xl border border-[#E8EDF5] bg-[#F7F8FC] px-4 py-2.5"
                  >
                    <div>
                      <span className="font-semibold text-[#17243A]">{q.title}</span>{' '}
                      <code className="font-mono text-[#2457D6]">/r/{q.shortCode}</code>
                    </div>
                    <span className="text-[#66758A]">
                      {q.qrType} • {q.status} • {q.scanCount} scans
                    </span>
                  </div>
                ))}
              </div>
            )}
          </SaasCard>
        </div>
      )}
    </div>
  );
}
