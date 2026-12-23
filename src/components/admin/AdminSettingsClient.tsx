'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Lock, RefreshCw, Save } from 'lucide-react';
import type { PlatformSettingsDTO } from '@/lib/platform-settings';
import { SaasCard } from '@/components/ui/SaasPrimitives';

export function AdminSettingsClient({
  isEnvAdmin = false,
  adminEmail = '',
}: {
  isEnvAdmin?: boolean;
  adminEmail?: string;
}) {
  const [settings, setSettings] = useState<PlatformSettingsDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSavedMsg, setPwSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch('/api/admin/settings', { cache: 'no-store' });
        const data = await res.json();
        if (res.ok) setSettings(data.settings);
        else setError(data.error || 'Could not load settings.');
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setError(null);
    setSavedMsg(null);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          registrationEnabled: settings.registrationEnabled,
          maintenanceMode: settings.maintenanceMode,
          freePlanMaxQrs: Number(settings.freePlanMaxQrs),
          freePlanMaxMonthlyScans: Number(settings.freePlanMaxMonthlyScans),
          maxLogoSizeKb: Number(settings.maxLogoSizeKb),
          scanRetentionDaysDefault: Number(settings.scanRetentionDaysDefault),
          announcementBanner: settings.announcementBanner,
          scanQuotaPolicy: settings.scanQuotaPolicy,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to save settings.');
        return;
      }
      setSettings(data.settings);
      setSavedMsg('Platform settings saved and audited.');
    } finally {
      setSaving(false);
    }
  }

  async function handlePasswordSave(e: React.FormEvent) {
    e.preventDefault();
    setPwError(null);
    setPwSavedMsg(null);
    if (newPassword !== confirmNewPassword) {
      setPwError('New passwords do not match.');
      return;
    }
    setPwSaving(true);
    try {
      const res = await fetch('/api/account', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setPwError(data?.error || 'Unable to update administrator password.');
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPwSavedMsg('Administrator password updated. Other sessions have been revoked.');
    } finally {
      setPwSaving(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <h1 className="font-heading mb-6 text-3xl font-bold text-[#17243A]">
        Platform Settings
      </h1>

      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertTriangle className="h-4 w-4 text-red-600" />
          <span>{error}</span>
        </div>
      )}
      {savedMsg && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-[#13A895]/30 bg-[#E6F7EF] px-4 py-3 text-sm text-[#17243A]">
          <CheckCircle2 className="h-4 w-4 text-[#13A895]" />
          <span>{savedMsg}</span>
        </div>
      )}

      {loading || !settings ? (
        <div className="flex items-center justify-center gap-2 py-12 text-sm text-[#66758A]">
          <RefreshCw className="h-4 w-4 animate-spin text-[#2457D6]" />
          <span>Loading settings...</span>
        </div>
      ) : (
        <SaasCard>
          <form onSubmit={handleSave} className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="flex items-center justify-between rounded-xl border border-[#E8EDF5] bg-[#F7F8FC] p-4 text-sm font-medium text-[#17243A]">
                <span>Allow New Registrations</span>
                <input
                  type="checkbox"
                  checked={settings.registrationEnabled}
                  onChange={(e) =>
                    setSettings({ ...settings, registrationEnabled: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#2457D6]"
                />
              </label>

              <label className="flex items-center justify-between rounded-xl border border-[#E8EDF5] bg-[#F7F8FC] p-4 text-sm font-medium text-[#17243A]">
                <span>Maintenance Mode</span>
                <input
                  type="checkbox"
                  checked={settings.maintenanceMode}
                  onChange={(e) =>
                    setSettings({ ...settings, maintenanceMode: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#2457D6]"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase text-[#66758A]">
                  Free Plan Max QRs
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={settings.freePlanMaxQrs}
                  onChange={(e) =>
                    setSettings({ ...settings, freePlanMaxQrs: Number(e.target.value) })
                  }
                  className="saas-input w-full px-3.5 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase text-[#66758A]">
                  Free Plan Monthly Scan Limit
                </label>
                <input
                  type="number"
                  min={100}
                  max={100000}
                  value={settings.freePlanMaxMonthlyScans}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      freePlanMaxMonthlyScans: Number(e.target.value),
                    })
                  }
                  className="saas-input w-full px-3.5 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase text-[#66758A]">
                  Max Logo Upload (KB)
                </label>
                <input
                  type="number"
                  min={10}
                  max={1024}
                  value={settings.maxLogoSizeKb}
                  onChange={(e) =>
                    setSettings({ ...settings, maxLogoSizeKb: Number(e.target.value) })
                  }
                  className="saas-input w-full px-3.5 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase text-[#66758A]">
                  Scan Quota Policy
                </label>
                <select
                  value={settings.scanQuotaPolicy}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      scanQuotaPolicy: e.target.value as PlatformSettingsDTO['scanQuotaPolicy'],
                    })
                  }
                  className="saas-input w-full px-3.5 py-2 text-sm"
                >
                  <option value="preserve_redirect_pause_analytics">
                    Preserve Redirect, Pause Analytics
                  </option>
                  <option value="preserve_redirect_only">Preserve Redirect Always</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase text-[#66758A]">
                Announcement Banner
              </label>
              <input
                type="text"
                maxLength={300}
                value={settings.announcementBanner}
                onChange={(e) =>
                  setSettings({ ...settings, announcementBanner: e.target.value })
                }
                placeholder="Optional platform-wide notice..."
                className="saas-input w-full px-3.5 py-2 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="saas-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? 'Saving...' : 'Save Settings'}</span>
            </button>
          </form>
        </SaasCard>
      )}

      <SaasCard className="mt-8">
        <div className="mb-4 flex items-center gap-2">
          <Lock className="h-4 w-4 text-[#2457D6]" />
          <h2 className="font-heading text-lg font-semibold text-[#17243A]">
            Administrator Security & Password
          </h2>
        </div>

        {isEnvAdmin ? (
          <p className="text-sm text-[#66758A]">
            You are currently signed in via the legacy environment administrator account.
            Sign in with your database administrator email and password to manage passwords
            in Admin Settings.
          </p>
        ) : (
          <form onSubmit={handlePasswordSave} className="space-y-4">
            {adminEmail && (
              <p className="text-xs text-[#66758A]">
                Signed in as <span className="font-semibold text-[#17243A]">{adminEmail}</span>
              </p>
            )}
            {pwError && (
              <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
                <AlertTriangle className="h-4 w-4 text-red-600" />
                <span>{pwError}</span>
              </div>
            )}
            {pwSavedMsg && (
              <div className="flex items-center gap-2 rounded-xl border border-[#13A895]/30 bg-[#E6F7EF] px-4 py-2.5 text-sm text-[#17243A]">
                <CheckCircle2 className="h-4 w-4 text-[#13A895]" />
                <span>{pwSavedMsg}</span>
              </div>
            )}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase text-[#66758A]">
                  Current Password
                </label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  autoComplete="current-password"
                  className="saas-input w-full px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase text-[#66758A]">
                  New Password
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  autoComplete="new-password"
                  className="saas-input w-full px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase text-[#66758A]">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  autoComplete="new-password"
                  className="saas-input w-full px-3.5 py-2 text-sm"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={pwSaving}
              className="saas-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm"
            >
              <Lock className="h-4 w-4" />
              <span>{pwSaving ? 'Updating...' : 'Update Admin Password'}</span>
            </button>
          </form>
        )}
      </SaasCard>
    </div>
  );
}
