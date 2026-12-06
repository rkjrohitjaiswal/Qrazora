'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Lock, QrCode, ShieldCheck, AlertTriangle } from 'lucide-react';

export default function AdminLoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Authentication failed.');
        return;
      }

      router.push('/admin');
      router.refresh();
    } catch {
      setError('Network error while signing in.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#090A0C] px-4">
      <Link href="/" className="mb-8 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#E87945] to-[#A84E32] text-[#090A0C] shadow-[0_0_20px_rgba(232,121,69,0.45)]">
          <QrCode className="h-5 w-5 stroke-[2.2]" />
        </div>
        <div>
          <div className="text-xl font-bold tracking-tight text-[#F3F0ED]">QRAZORA</div>
          <div className="text-[10px] font-medium uppercase tracking-[0.2em] text-[#E87945]">
            Admin Console
          </div>
        </div>
      </Link>

      <div className="copper-panel w-full max-w-md rounded-2xl p-8">
        <div className="mb-6 flex items-center gap-2.5">
          <ShieldCheck className="h-5 w-5 text-[#E87945]" />
          <h1 className="text-xl font-semibold text-[#F3F0ED]">Admin Sign In</h1>
        </div>

        {error && (
          <div className="mb-5 flex items-center gap-2.5 rounded-xl border border-red-500/40 bg-red-950/40 px-3.5 py-2.5 text-sm text-red-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-[#F3F0ED]/70">
              Username
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              autoComplete="username"
              className="copper-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-[#F3F0ED]/70">
              Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
              placeholder="••••••••••••"
              className="copper-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="copper-btn mt-2 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm"
          >
            <Lock className="h-4 w-4" />
            <span>{loading ? 'Signing in...' : 'Sign In to Qrazora'}</span>
          </button>
        </form>

        <div className="mt-6 text-center">
          <Link
            href="/"
            className="text-xs text-[#F3F0ED]/60 hover:text-[#E87945] transition-colors"
          >
            &larr; Back to QR Studio
          </Link>
        </div>
      </div>
    </div>
  );
}
