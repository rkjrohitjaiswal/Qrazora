'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, RefreshCw, Search } from 'lucide-react';
import { SaasBadge, SaasCard } from '@/components/ui/SaasPrimitives';

interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  emailVerified: boolean;
  planId: string;
  createdAt: string;
}

export function AdminUsersClient() {
  const [items, setItems] = useState<AdminUserRow[]>([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [role, setRole] = useState('all');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (targetPage: number) => {
    setLoading(true);
    try {
      const sp = new URLSearchParams({
        page: String(targetPage),
        limit: '20',
        status,
        role,
      });
      if (q.trim()) sp.set('q', q.trim());
      const res = await fetch(`/api/admin/users?${sp.toString()}`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok) {
        setItems(data.items ?? []);
        setPage(data.pagination?.page ?? 1);
        setTotalPages(data.pagination?.totalPages ?? 1);
      }
    } finally {
      setLoading(false);
    }
  }, [q, status, role]);

  useEffect(() => {
    const t = setTimeout(() => load(1), 200);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <h1 className="font-heading mb-6 text-3xl font-bold text-[#17243A]">
        User Management
      </h1>

      <div className="mb-6 flex flex-wrap gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#66758A]" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by name or email..."
            className="saas-input w-full py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="saas-input px-3 py-2 text-sm"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
        </select>
        <select
          value={role}
          onChange={(e) => setRole(e.target.value)}
          className="saas-input px-3 py-2 text-sm"
        >
          <option value="all">All Roles</option>
          <option value="user">Customer</option>
          <option value="admin">Admin</option>
        </select>
      </div>

      <SaasCard>
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-[#66758A]">
            <RefreshCw className="h-4 w-4 animate-spin text-[#2457D6]" />
            <span>Loading users...</span>
          </div>
        ) : items.length === 0 ? (
          <p className="py-8 text-center text-sm text-[#66758A]">No users found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E8EDF5] text-[#66758A]">
                <tr>
                  <th className="py-2 pr-4 font-semibold">Name</th>
                  <th className="py-2 pr-4 font-semibold">Email</th>
                  <th className="py-2 pr-4 font-semibold">Role</th>
                  <th className="py-2 pr-4 font-semibold">Plan</th>
                  <th className="py-2 pr-4 font-semibold">Status</th>
                  <th className="py-2 pr-4 font-semibold">Verified</th>
                  <th className="py-2 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8EDF5]">
                {items.map((u) => (
                  <tr key={u.id} className="hover:bg-[#F7F8FC]">
                    <td className="py-3 pr-4 font-semibold text-[#17243A]">{u.name}</td>
                    <td className="py-3 pr-4 text-[#66758A]">{u.email}</td>
                    <td className="py-3 pr-4">
                      <SaasBadge tone={u.role === 'admin' ? 'primary' : 'neutral'} className="uppercase">
                        {u.role}
                      </SaasBadge>
                    </td>
                    <td className="py-3 pr-4 uppercase font-medium text-[#17243A]">
                      {u.planId}
                    </td>
                    <td className="py-3 pr-4 capitalize">
                      <SaasBadge tone={u.status === 'active' ? 'success' : 'warning'}>
                        {u.status}
                      </SaasBadge>
                    </td>
                    <td className="py-3 pr-4 text-[#17243A]">
                      {u.emailVerified ? 'Yes' : 'No'}
                    </td>
                    <td className="py-3">
                      <Link
                        href={`/admin/users/${u.id}`}
                        className="font-semibold text-[#2457D6] hover:underline"
                      >
                        Manage
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between border-t border-[#E8EDF5] pt-4 text-xs text-[#66758A]">
            <span>
              Page {page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => load(page - 1)}
                className="saas-btn-secondary inline-flex items-center gap-1 px-3 py-1 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => load(page + 1)}
                className="saas-btn-secondary inline-flex items-center gap-1 px-3 py-1 disabled:opacity-40"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </SaasCard>
    </div>
  );
}
