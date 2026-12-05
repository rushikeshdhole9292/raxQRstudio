import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { CheckCircle2, Cloud, Plus, Save, Shield, Trash2, Upload } from 'lucide-react';
import { apiRequest, uploadImageFile } from '../lib/api';
import { BOOTSTRAP_ADMIN_EMAILS } from '../lib/firestoreStore';
import type {
  AdminRole,
  AdminUser,
  CardActivityLog,
  CardStatus,
  PlatformSettings,
  PrintFormat,
  QrTemplate,
} from '../types';

type SettingsTab = 'general' | 'qr' | 'print' | 'analytics' | 'security';

export function SettingsView({
  currentAdmin,
  templates,
  onSettingsUpdated,
}: {
  currentAdmin: AdminUser;
  templates: QrTemplate[];
  onSettingsUpdated: (s: PlatformSettings) => void;
}) {
  const [tab, setTab] = useState<SettingsTab>('general');
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [adminUsers, setAdminUsers] = useState<AdminUser[]>([]);
  const [activityLogs, setActivityLogs] = useState<CardActivityLog[]>([]);

  // New Admin Invite
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminRole, setNewAdminRole] = useState<AdminRole>('admin');

  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadSettingsData() {
    const [sRes, logRes] = await Promise.all([
      apiRequest<{ settings: PlatformSettings }>('/api/admin/settings'),
      apiRequest<{ logs: CardActivityLog[] }>('/api/admin/activity-logs'),
    ]);
    setSettings(sRes.settings);
    setActivityLogs(logRes.logs);

    if (currentAdmin.role === 'super_admin' || currentAdmin.role === 'admin') {
      apiRequest<{ users: AdminUser[] }>('/api/admin/users')
        .then((uRes) => setAdminUsers(uRes.users))
        .catch(() => {});
    }
  }

  useEffect(() => {
    loadSettingsData();
  }, []);

  async function savePlatformSettings(e: FormEvent) {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ settings: PlatformSettings }>('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ settings }),
      });
      setSettings(res.settings);
      onSettingsUpdated(res.settings);
      setNotice('Settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  }

  async function handleLogoUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !settings) return;
    try {
      const url = await uploadImageFile(file);
      setSettings({ ...settings, logo_url: url });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Logo upload failed.');
    }
  }

  async function handleAddAdmin(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          name: newAdminName,
          email: newAdminEmail,
          role: newAdminRole,
        }),
      });
      setNewAdminName('');
      setNewAdminEmail('');
      setNotice('Administrator invite saved. They can now sign in with Google.');
      await loadSettingsData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to invite admin user.');
    }
  }

  async function handleRemoveAdminInvite(email: string) {
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/api/admin/users/${encodeURIComponent(email)}`, { method: 'DELETE' });
      setNotice(`Removed invite for ${email}.`);
      await loadSettingsData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove admin invite.');
    }
  }

  if (!settings) {
    return <div className="p-8 text-sm text-zinc-500">Loading platform settings...</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-950">Platform Settings</h1>
        <p className="mt-1 text-sm text-zinc-600">
          Configure platform branding, QR serial defaults, print parameters, analytics privacy, and admin security.
        </p>
      </div>

      {/* Tab Bar */}
      <div className="inline-flex flex-wrap rounded-xl border border-zinc-200 bg-zinc-50 p-1 gap-1">
        {(
          [
            ['general', 'General'],
            ['qr', 'QR Settings'],
            ['print', 'Print Settings'],
            ['analytics', 'Analytics'],
            ['security', 'Security & RBAC'],
          ] as Array<[SettingsTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setTab(id);
              setNotice(null);
              setError(null);
            }}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors ${
              tab === id ? 'bg-white text-zinc-950 shadow-sm' : 'text-zinc-600 hover:text-zinc-950'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          {error}
        </div>
      )}

      {tab !== 'security' ? (
        <form onSubmit={savePlatformSettings} className="rounded-xl border border-zinc-200 bg-white p-6 space-y-5 max-w-3xl">
          {tab === 'general' && (
            <>
              <h2 className="text-base font-semibold text-zinc-950">General Settings</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="set-pname" className="block text-xs font-medium text-zinc-700 mb-1">
                    Platform Name
                  </label>
                  <input
                    id="set-pname"
                    type="text"
                    value={settings.platform_name}
                    onChange={(e) => setSettings({ ...settings, platform_name: e.target.value })}
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm text-zinc-950"
                  />
                </div>
                <div>
                  <label htmlFor="set-aemail" className="block text-xs font-medium text-zinc-700 mb-1">
                    Admin Contact Email
                  </label>
                  <input
                    id="set-aemail"
                    type="email"
                    value={settings.admin_email}
                    onChange={(e) => setSettings({ ...settings, admin_email: e.target.value })}
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm text-zinc-950"
                  />
                </div>
                <div>
                  <label htmlFor="set-phone" className="block text-xs font-medium text-zinc-700 mb-1">
                    Contact Phone
                  </label>
                  <input
                    id="set-phone"
                    type="text"
                    value={settings.contact_phone}
                    onChange={(e) => setSettings({ ...settings, contact_phone: e.target.value })}
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm text-zinc-950"
                  />
                </div>
                <div>
                  <label htmlFor="set-addr" className="block text-xs font-medium text-zinc-700 mb-1">
                    Business Address
                  </label>
                  <input
                    id="set-addr"
                    type="text"
                    value={settings.contact_address}
                    onChange={(e) => setSettings({ ...settings, contact_address: e.target.value })}
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm text-zinc-950"
                  />
                </div>
                <div>
                  <label htmlFor="set-tz" className="block text-xs font-medium text-zinc-700 mb-1">
                    Time Zone
                  </label>
                  <input
                    id="set-tz"
                    type="text"
                    value={settings.timezone}
                    onChange={(e) => setSettings({ ...settings, timezone: e.target.value })}
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm text-zinc-950"
                  />
                </div>
                <div>
                  <label htmlFor="set-lang" className="block text-xs font-medium text-zinc-700 mb-1">
                    Default Language
                  </label>
                  <select
                    id="set-lang"
                    value={settings.default_language}
                    onChange={(e) => setSettings({ ...settings, default_language: e.target.value })}
                    className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950"
                  >
                    <option value="en">English (en)</option>
                    <option value="es">Spanish (es)</option>
                    <option value="fr">French (fr)</option>
                    <option value="de">German (de)</option>
                  </select>
                </div>
              </div>

              <div className="pt-2">
                <div className="text-xs font-medium text-zinc-700 mb-2">Platform Logo</div>
                <div className="flex items-center gap-3">
                  <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50">
                    <Upload className="h-3.5 w-3.5" />
                    <span>Upload Logo</span>
                    <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={handleLogoUpload} />
                  </label>
                  {settings.logo_url && (
                    <img
                      src={settings.logo_url}
                      alt="Platform logo"
                      className="h-10 w-10 rounded object-contain border border-zinc-200"
                      referrerPolicy="no-referrer"
                    />
                  )}
                </div>
              </div>
            </>
          )}

          {tab === 'qr' && (
            <>
              <h2 className="text-base font-semibold text-zinc-950">QR Generation Defaults</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="set-prefix" className="block text-xs font-medium text-zinc-700 mb-1">
                    Serial ID Prefix
                  </label>
                  <input
                    id="set-prefix"
                    type="text"
                    value={settings.serial_prefix}
                    onChange={(e) => setSettings({ ...settings, serial_prefix: e.target.value.toUpperCase() })}
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2 font-mono text-sm text-zinc-950"
                  />
                </div>
                <div>
                  <label htmlFor="set-qstatus" className="block text-xs font-medium text-zinc-700 mb-1">
                    Default QR Status
                  </label>
                  <select
                    id="set-qstatus"
                    value={settings.default_qr_status}
                    onChange={(e) => setSettings({ ...settings, default_qr_status: e.target.value as CardStatus })}
                    className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950"
                  >
                    <option value="active">Active</option>
                    <option value="unassigned">Unassigned</option>
                    <option value="draft">Draft</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="set-qfmt" className="block text-xs font-medium text-zinc-700 mb-1">
                    Default Print Format
                  </label>
                  <select
                    id="set-qfmt"
                    value={settings.default_qr_format}
                    onChange={(e) => setSettings({ ...settings, default_qr_format: e.target.value as PrintFormat })}
                    className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950"
                  >
                    <option value="4.72x4.72">4.72 × 4.72 Inches (12×12 cm)</option>
                    <option value="4x4">4 × 4 Inches</option>
                    <option value="4x6">4 × 6 Inches</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="set-qecl" className="block text-xs font-medium text-zinc-700 mb-1">
                    QR Error Correction Level
                  </label>
                  <select
                    id="set-qecl"
                    value={settings.qr_error_correction}
                    onChange={(e) =>
                      setSettings({ ...settings, qr_error_correction: e.target.value as 'L' | 'M' | 'Q' | 'H' })
                    }
                    className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950"
                  >
                    <option value="H">H — High (30% recovery, best for print)</option>
                    <option value="Q">Q — Quartile (25% recovery)</option>
                    <option value="M">M — Medium (15% recovery)</option>
                    <option value="L">L — Low (7% recovery)</option>
                  </select>
                </div>
              </div>
            </>
          )}

          {tab === 'print' && (
            <>
              <h2 className="text-base font-semibold text-zinc-950">Print &amp; Export Settings</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="set-deftpl" className="block text-xs font-medium text-zinc-700 mb-1">
                    Default Template
                  </label>
                  <select
                    id="set-deftpl"
                    value={settings.default_template_id || ''}
                    onChange={(e) => setSettings({ ...settings, default_template_id: Number(e.target.value) })}
                    className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950"
                  >
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="set-margin" className="block text-xs font-medium text-zinc-700 mb-1">
                    Print Margin (inches)
                  </label>
                  <input
                    id="set-margin"
                    type="number"
                    step="0.05"
                    min="0.125"
                    max="0.75"
                    value={settings.print_margin_inches}
                    onChange={(e) => setSettings({ ...settings, print_margin_inches: Number(e.target.value) })}
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2 font-mono text-sm text-zinc-950"
                  />
                </div>
                <div>
                  <label htmlFor="set-dpi" className="block text-xs font-medium text-zinc-700 mb-1">
                    Export Quality (DPI)
                  </label>
                  <select
                    id="set-dpi"
                    value={settings.export_dpi}
                    onChange={(e) => setSettings({ ...settings, export_dpi: Number(e.target.value) })}
                    className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm text-zinc-950"
                  >
                    <option value={300}>300 DPI (Print Press)</option>
                    <option value={200}>200 DPI (Standard)</option>
                    <option value={150}>150 DPI (Fast Draft)</option>
                  </select>
                </div>
              </div>
            </>
          )}

          {tab === 'analytics' && (
            <>
              <h2 className="text-base font-semibold text-zinc-950">Analytics &amp; Privacy Settings</h2>
              <div className="space-y-3 text-sm">
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.scan_tracking_enabled}
                    onChange={(e) => setSettings({ ...settings, scan_tracking_enabled: e.target.checked })}
                    className="h-4 w-4 rounded border-zinc-300"
                  />
                  <span>Enable QR Scan Tracking on public landing pages</span>
                </label>
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.unique_visitor_tracking_enabled}
                    onChange={(e) => setSettings({ ...settings, unique_visitor_tracking_enabled: e.target.checked })}
                    className="h-4 w-4 rounded border-zinc-300"
                  />
                  <span>Enable privacy-safe anonymous Unique Visitor hashing (never stores raw IP)</span>
                </label>
                <div className="max-w-xs pt-2">
                  <label htmlFor="set-ret" className="block text-xs font-medium text-zinc-700 mb-1">
                    Analytics Retention (Days)
                  </label>
                  <input
                    id="set-ret"
                    type="number"
                    min={30}
                    max={3650}
                    value={settings.analytics_retention_days}
                    onChange={(e) => setSettings({ ...settings, analytics_retention_days: Number(e.target.value) })}
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2 font-mono text-sm text-zinc-950"
                  />
                </div>
              </div>
            </>
          )}

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-zinc-950 px-5 py-2 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
            >
              <Save className="h-4 w-4 text-amber-400" />
              <span>{saving ? 'Saving...' : 'Save Settings'}</span>
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-6">
          {/* Google Auth & Cloud Sync Status */}
          <div className="rounded-xl border border-zinc-200 bg-white p-6 space-y-3">
            <div className="flex items-center gap-2">
              <Cloud className="h-4 w-4 text-amber-700" />
              <h2 className="text-base font-semibold text-zinc-950">Google Authentication &amp; Cloud Sync</h2>
            </div>
            <p className="text-xs text-zinc-600 leading-relaxed">
              Signed in via Firebase Google Authentication as{' '}
              <span className="font-semibold text-zinc-950">{currentAdmin.email}</span> ({currentAdmin.role}).
              All QR cards, NFC settings, hospitality menus, and uploaded brand assets sync across desktop, mobile, and live deployments automatically.
            </p>
          </div>

          {/* Admin Access Control (RBAC) */}
          {(currentAdmin.role === 'super_admin' || currentAdmin.role === 'admin') && (
            <div className="rounded-xl border border-zinc-200 bg-white p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-amber-700" />
                <h2 className="text-base font-semibold text-zinc-950">Admin Access Control (RBAC)</h2>
              </div>

              {currentAdmin.role === 'super_admin' && (
                <form onSubmit={handleAddAdmin} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end bg-zinc-50 p-3 rounded-xl border border-zinc-200">
                  <input
                    type="text"
                    required
                    aria-label="New admin name"
                    value={newAdminName}
                    onChange={(e) => setNewAdminName(e.target.value)}
                    placeholder="Full Name"
                    className="rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-xs"
                  />
                  <input
                    type="email"
                    required
                    aria-label="New admin Google email"
                    value={newAdminEmail}
                    onChange={(e) => setNewAdminEmail(e.target.value)}
                    placeholder="Google Email (e.g. name@gmail.com)"
                    className="rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-xs"
                  />
                  <select
                    aria-label="New admin role"
                    value={newAdminRole}
                    onChange={(e) => setNewAdminRole(e.target.value as AdminRole)}
                    className="rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-xs"
                  >
                    <option value="admin">Admin</option>
                    <option value="editor">Editor</option>
                    <option value="super_admin">Super Admin</option>
                  </select>
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-1 rounded-lg bg-zinc-950 px-3 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Invite Admin</span>
                  </button>
                </form>
              )}

              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-200 text-zinc-500">
                  <tr>
                    <th className="py-2">Name</th>
                    <th className="py-2">Google Email</th>
                    <th className="py-2">Role</th>
                    <th className="py-2">Status</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {adminUsers.map((u) => {
                    const isPrimaryBootstrap = (BOOTSTRAP_ADMIN_EMAILS as readonly string[]).includes(
                      u.email.toLowerCase()
                    );
                    return (
                      <tr key={`${u.id}-${u.email}`}>
                        <td className="py-2 font-medium text-zinc-950">{u.name}</td>
                        <td className="py-2 text-zinc-600">{u.email}</td>
                        <td className="py-2 font-mono text-zinc-800">{u.role}</td>
                        <td className="py-2">{u.is_active ? 'Active' : 'Disabled'}</td>
                        <td className="py-2 text-right">
                          {currentAdmin.role === 'super_admin' && !isPrimaryBootstrap ? (
                            <button
                              type="button"
                              onClick={() => handleRemoveAdminInvite(u.email)}
                              aria-label={`Remove ${u.email}`}
                              className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-red-700 hover:bg-red-50"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>Remove</span>
                            </button>
                          ) : (
                            <span className="text-[11px] text-zinc-400">Primary</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Activity Audit Logs */}
          <div className="rounded-xl border border-zinc-200 bg-white p-6 space-y-3">
            <h2 className="text-base font-semibold text-zinc-950">Admin Audit &amp; Activity Logs</h2>
            <div className="max-h-60 overflow-y-auto divide-y divide-zinc-100 text-xs">
              {activityLogs.map((log) => (
                <div key={log.id} className="py-2 flex items-center justify-between gap-4">
                  <div>
                    <span className="font-mono font-semibold text-zinc-900">{log.action_type}</span>
                    <span className="text-zinc-400"> · </span>
                    <span className="text-zinc-600">
                      {log.entity_type} #{log.entity_id}
                    </span>
                    {log.admin_email && <span className="text-zinc-400"> by {log.admin_email}</span>}
                  </div>
                  <span className="font-mono text-zinc-500 tabular-nums shrink-0">{log.created_at}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
