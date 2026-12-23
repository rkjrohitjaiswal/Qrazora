'use client';

import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  LogOut,
  Shield,
  User,
} from 'lucide-react';

interface AccountSettingsProps {
  initialName: string;
  email: string;
  role: 'user' | 'admin';
  planLabel: string;
  emailVerified: boolean;
  isEnvAdmin: boolean;
}

export function AccountSettings({
  initialName,
  email,
  role,
  planLabel,
  emailVerified,
  isEnvAdmin,
}: AccountSettingsProps) {
  const [name, setName] = useState(initialName);
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const [revokingAll, setRevokingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSavingProfile(true);
    try {
      const res = await fetch('/api/account', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not update profile.');
        return;
      }
      setSuccess('Profile updated.');
    } catch {
      setError('Network error updating profile.');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSavingPassword(true);
    try {
      const res = await fetch('/api/account', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not update password.');
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setSuccess('Password changed. Other active sessions have been signed out.');
    } catch {
      setError('Network error changing password.');
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleSignOutAllDevices() {
    setError(null);
    setRevokingAll(true);
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ allDevices: true }),
      });
      window.location.assign('/login');
    } catch {
      setError('Could not sign out all devices.');
      setRevokingAll(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-[#17243A] sm:text-3xl">
          Account Settings
        </h1>
        <p className="mt-1 text-sm text-[#17243A]/65">
          Manage your profile, password, and active sessions.
        </p>
      </div>

      {error && (
        <div className="mb-6 flex items-center gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="mb-6 flex items-center gap-2.5 rounded-2xl border border-[#13A895]/30 bg-[#E6F7EF] px-4 py-3 text-sm text-[#17243A]">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#13A895]" />
          <span>{success}</span>
        </div>
      )}

      <div className="space-y-6">
        <section className="saas-card rounded-2xl p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2457D6]/10 text-[#2457D6]">
                <User className="h-4 w-4" />
              </div>
              <h2 className="text-base font-semibold text-[#17243A]">Profile</h2>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-[#E6F7EF] px-2.5 py-0.5 text-xs font-semibold text-[#0D7A4B]">
                {planLabel} Plan
              </span>
              <span className="rounded-full border border-[#E8EDF5] bg-[#F7F8FC] px-2.5 py-0.5 text-xs font-medium uppercase text-[#17243A]/70">
                {role}
              </span>
            </div>
          </div>

          {isEnvAdmin ? (
            <p className="text-sm text-[#17243A]/70">
              You are signed in with the environment-configured administrator account.
            </p>
          ) : (
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#17243A]/70">
                    Full Name
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    minLength={2}
                    className="saas-input w-full rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#17243A]/70">
                    Email ({emailVerified ? 'Verified' : 'Unverified'})
                  </label>
                  <input
                    type="email"
                    value={email}
                    disabled
                    className="saas-input w-full rounded-xl bg-[#F7F8FC] px-3.5 py-2.5 text-sm opacity-70"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={savingProfile}
                className="saas-btn-primary rounded-xl px-5 py-2.5 text-sm"
              >
                {savingProfile ? 'Saving...' : 'Save Profile'}
              </button>
            </form>
          )}
        </section>

        {!isEnvAdmin && (
          <section className="saas-card rounded-2xl p-6">
            <div className="mb-5 flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#13A895]/10 text-[#13A895]">
                <KeyRound className="h-4 w-4" />
              </div>
              <h2 className="text-base font-semibold text-[#17243A]">
                Change Password
              </h2>
            </div>
            <form onSubmit={handleChangePassword} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#17243A]/70">
                    Current Password
                  </label>
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    required
                    className="saas-input w-full rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#17243A]/70">
                    New Password
                  </label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    minLength={8}
                    placeholder="Min 8 chars with a number"
                    className="saas-input w-full rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={savingPassword}
                className="saas-btn-primary rounded-xl px-5 py-2.5 text-sm"
              >
                {savingPassword ? 'Updating...' : 'Update Password'}
              </button>
            </form>
          </section>
        )}

        <section className="saas-card rounded-2xl p-6">
          <div className="mb-3 flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-50 text-red-600">
              <Shield className="h-4 w-4" />
            </div>
            <h2 className="text-base font-semibold text-[#17243A]">Sessions</h2>
          </div>
          <p className="mb-4 text-sm text-[#17243A]/65">
            Revoke all active sessions across all browsers and devices.
          </p>
          <button
            type="button"
            disabled={revokingAll}
            onClick={handleSignOutAllDevices}
            className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-100 disabled:opacity-50"
          >
            <LogOut className="h-4 w-4" />
            <span>{revokingAll ? 'Signing out...' : 'Sign Out All Devices'}</span>
          </button>
        </section>
      </div>
    </div>
  );
}
