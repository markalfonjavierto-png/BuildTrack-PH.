import React, { useEffect, useState } from 'react';
import { Trash2, Plus, DatabaseBackup, Sun, Moon } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { formatDatePH, formatPHP, statusTextClass } from '../lib/format.ts';
import { useTheme } from '../lib/theme.tsx';
import type { Company, UserProfile } from '../types.ts';

const inputCls = 'w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900 dark:focus:ring-blue-500';
const selectCls = 'w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900 dark:focus:ring-blue-500';

export const SettingsView: React.FC<{
  user: UserProfile;
  company: Company;
  onRefreshSession: () => Promise<void>;
}> = ({ user, company, onRefreshSession }) => {
  const { theme, setTheme } = useTheme();
  const isAdmin = user.roleSlug === 'owner_admin';
  const [tab, setTab] = useState<'company' | 'team' | 'profile' | 'audit'>(isAdmin ? 'company' : 'profile');
  const [compForm, setCompForm] = useState<any>({ ...company });
  const [profileForm, setProfileForm] = useState({ fullName: user.fullName, phone: user.phone || '', currentPassword: '', newPassword: '' });
  const [team, setTeam] = useState<{ members: any[]; roles: any[] }>({ members: [], roles: [] });
  const [newMember, setNewMember] = useState({ fullName: '', email: '', password: '', phone: '', roleSlug: 'project_manager', jobTitle: '' });
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  async function loadAdminExtras() {
    if (!isAdmin) return;
    try {
      const [tRes, aRes] = await Promise.all([
        apiRequest<{ members: any[]; roles: any[] }>('/api/team'),
        apiRequest<any[]>('/api/audit-logs'),
      ]);
      setTeam(tRes);
      setAuditLogs(aRes);
    } catch {}
  }

  useEffect(() => {
    setCompForm({ ...company });
    loadAdminExtras();
  }, [company]);

  async function saveCompany(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setMsg('');
    try {
      await apiRequest('/api/company', { method: 'PUT', body: compForm });
      setMsg('Company profile and Philippine tax settings saved.');
      await onRefreshSession();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setMsg('');
    try {
      await apiRequest('/api/auth/profile', { method: 'PUT', body: profileForm });
      setMsg('User profile updated.');
      setProfileForm((p) => ({ ...p, currentPassword: '', newPassword: '' }));
      await onRefreshSession();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function addMember(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setMsg('');
    try {
      await apiRequest('/api/team', { method: 'POST', body: newMember });
      setNewMember({ fullName: '', email: '', password: '', phone: '', roleSlug: 'project_manager', jobTitle: '' });
      setMsg('Team member added.');
      await loadAdminExtras();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function removeMember(id: number) {
    try {
      await apiRequest(`/api/team/${id}`, { method: 'DELETE' });
      await loadAdminExtras();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function triggerBackup() {
    try {
      const res = await apiRequest<{ message: string }>('/api/company/backup', { method: 'POST' });
      setMsg(res.message);
      await loadAdminExtras();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">Settings</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Configure appearance, company details, Philippine VAT/withholding tax, employees, and security logs.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={triggerBackup}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors"
          >
            <DatabaseBackup className="w-4 h-4" />
            <span>Create DB Backup</span>
          </button>
        )}
      </div>

      {/* Appearance & Theme Toggle — visible to all workspace roles */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">Appearance</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Switch BuildTrack PH between Light and Dark mode across all modules and charts.
          </p>
        </div>
        <div
          role="group"
          aria-label="Theme mode"
          className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg"
        >
          <button
            type="button"
            onClick={() => setTheme('light')}
            aria-pressed={theme === 'light'}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              theme === 'light'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Sun className="w-3.5 h-3.5" />
            <span>Light Mode</span>
          </button>
          <button
            type="button"
            onClick={() => setTheme('dark')}
            aria-pressed={theme === 'dark'}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              theme === 'dark'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Moon className="w-3.5 h-3.5" />
            <span>Dark Mode</span>
          </button>
        </div>
      </section>

      <div className="flex flex-wrap gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
        {isAdmin && (
          <button
            type="button"
            onClick={() => setTab('company')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              tab === 'company' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Company & Tax
          </button>
        )}
        {isAdmin && (
          <button
            type="button"
            onClick={() => setTab('team')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              tab === 'team' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Team & Roles
          </button>
        )}
        <button
          type="button"
          onClick={() => setTab('profile')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
            tab === 'profile' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          My Profile
        </button>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              tab === 'audit' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Audit Logs
          </button>
        )}
      </div>

      {err && <div className="px-4 py-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/70 text-sm text-red-700 dark:text-red-300">{err}</div>}
      {msg && <div className="px-4 py-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 text-sm text-emerald-800 dark:text-emerald-300">{msg}</div>}

      {tab === 'company' && isAdmin && (
        <form onSubmit={saveCompany} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Company Legal Name</label>
              <input type="text" required value={compForm.name || ''} onChange={(e) => setCompForm({ ...compForm, name: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">BIR TIN</label>
              <input type="text" value={compForm.tin || ''} onChange={(e) => setCompForm({ ...compForm, tin: e.target.value })} className={`${inputCls} font-mono`} />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Street / Building Address</label>
              <input type="text" value={compForm.address || ''} onChange={(e) => setCompForm({ ...compForm, address: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">City / Municipality</label>
              <input type="text" value={compForm.city || ''} onChange={(e) => setCompForm({ ...compForm, city: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Province / Region</label>
              <input type="text" value={compForm.province || ''} onChange={(e) => setCompForm({ ...compForm, province: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Phone</label>
              <input type="text" value={compForm.phone || ''} onChange={(e) => setCompForm({ ...compForm, phone: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Company Email</label>
              <input type="email" value={compForm.email || ''} onChange={(e) => setCompForm({ ...compForm, email: e.target.value })} className={inputCls} />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Tax Status</label>
              <select
                value={compForm.vat_registered ? '1' : '0'}
                onChange={(e) => setCompForm({ ...compForm, vat_registered: e.target.value === '1' ? 1 : 0 })}
                className={selectCls}
              >
                <option value="1">VAT-Registered (Configurable)</option>
                <option value="0">Non-VAT / Percentage Tax</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Default VAT / Tax Rate (%)</label>
              <input type="number" step="0.1" value={compForm.vat_rate ?? 12} onChange={(e) => setCompForm({ ...compForm, vat_rate: Number(e.target.value) })} className={`${inputCls} font-mono`} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Withholding Tax (%)</label>
              <input type="number" step="0.1" value={compForm.withholding_tax_rate ?? 2} onChange={(e) => setCompForm({ ...compForm, withholding_tax_rate: Number(e.target.value) })} className={`${inputCls} font-mono`} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Default Document Language</label>
              <select value={compForm.document_language || 'en'} onChange={(e) => setCompForm({ ...compForm, document_language: e.target.value })} className={selectCls}>
                <option value="en">English</option>
                <option value="fil">Filipino / Tagalog</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Quotation Prefix</label>
              <input type="text" value={compForm.quotation_prefix || 'QT'} onChange={(e) => setCompForm({ ...compForm, quotation_prefix: e.target.value })} className={`${inputCls} font-mono`} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Invoice Prefix</label>
              <input type="text" value={compForm.invoice_prefix || 'INV'} onChange={(e) => setCompForm({ ...compForm, invoice_prefix: e.target.value })} className={`${inputCls} font-mono`} />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Default Quotation & Billing Terms</label>
              <input type="text" value={compForm.default_terms || ''} onChange={(e) => setCompForm({ ...compForm, default_terms: e.target.value })} className={inputCls} />
            </div>
          </div>

          <div className="flex justify-end">
            <button type="submit" className="px-5 py-2 text-xs font-semibold text-white bg-blue-900 dark:bg-blue-700 hover:bg-blue-950 dark:hover:bg-blue-600 rounded-lg transition-colors">
              Save Company Settings
            </button>
          </div>
        </form>
      )}

      {tab === 'team' && isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 font-display text-sm font-bold text-slate-900 dark:text-slate-100">
              Company Team & Roles ({team.members.length})
            </div>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="text-left px-4 py-2.5">Name & Email</th>
                  <th className="text-left px-4 py-2.5">Role</th>
                  <th className="text-left px-4 py-2.5">Status</th>
                  <th className="text-right px-4 py-2.5">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {team.members.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{m.full_name}</div>
                      <div className="text-slate-500 dark:text-slate-400">{m.email} · {m.job_title}</div>
                    </td>
                    <td className="px-4 py-3 font-medium text-blue-900 dark:text-blue-400">{m.role_name}</td>
                    <td className={`px-4 py-3 ${statusTextClass(m.status)}`}>{m.status}</td>
                    <td className="px-4 py-3 text-right">
                      {m.user_id !== user.id && (
                        <button type="button" onClick={() => removeMember(m.id)} className="p-1 text-slate-500 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <form onSubmit={addMember} className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 h-fit">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">Add Employee / Team Member</h3>
            <input type="text" required placeholder="Full Name *" value={newMember.fullName} onChange={(e) => setNewMember({ ...newMember, fullName: e.target.value })} className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg" />
            <input type="email" required placeholder="Work Email *" value={newMember.email} onChange={(e) => setNewMember({ ...newMember, email: e.target.value })} className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg" />
            <input type="password" required minLength={8} placeholder="Temporary Password (min 8 chars) *" value={newMember.password} onChange={(e) => setNewMember({ ...newMember, password: e.target.value })} className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg" />
            <input type="text" placeholder="Job Title (e.g. Site Engineer)" value={newMember.jobTitle} onChange={(e) => setNewMember({ ...newMember, jobTitle: e.target.value })} className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg" />
            <select value={newMember.roleSlug} onChange={(e) => setNewMember({ ...newMember, roleSlug: e.target.value })} className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg">
              {team.roles.map((r) => <option key={r.slug} value={r.slug}>{r.name}</option>)}
            </select>
            <button type="submit" className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-white bg-blue-900 dark:bg-blue-700 hover:bg-blue-950 dark:hover:bg-blue-600 rounded-lg transition-colors">
              <Plus className="w-4 h-4" />
              <span>Add Team Member</span>
            </button>
          </form>
        </div>
      )}

      {tab === 'profile' && (
        <form onSubmit={saveProfile} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 max-w-xl space-y-4">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">User Profile & Password</h3>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Full Name</label>
            <input type="text" required value={profileForm.fullName} onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Phone</label>
            <input type="text" value={profileForm.phone} onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })} className={inputCls} />
          </div>
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Current Password (if changing)</label>
              <input type="password" value={profileForm.currentPassword} onChange={(e) => setProfileForm({ ...profileForm, currentPassword: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">New Password</label>
              <input type="password" minLength={8} value={profileForm.newPassword} onChange={(e) => setProfileForm({ ...profileForm, newPassword: e.target.value })} className={inputCls} />
            </div>
          </div>
          <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 dark:bg-blue-700 hover:bg-blue-950 dark:hover:bg-blue-600 rounded-lg transition-colors">
            Update Profile
          </button>
        </form>
      )}

      {tab === 'audit' && isAdmin && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 font-display text-sm font-bold text-slate-900 dark:text-slate-100">
            Recent Audit Logs
          </div>
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="text-left px-4 py-2.5">Timestamp</th>
                <th className="text-left px-4 py-2.5">User</th>
                <th className="text-left px-4 py-2.5">Action</th>
                <th className="text-left px-4 py-2.5">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {auditLogs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-2.5 font-mono text-slate-500 dark:text-slate-400">{formatDatePH(log.created_at)}</td>
                  <td className="px-4 py-2.5 text-slate-800 dark:text-slate-200">{log.user_email}</td>
                  <td className="px-4 py-2.5 font-mono font-semibold text-blue-900 dark:text-blue-400">{log.action}</td>
                  <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{log.entity_type} {log.entity_id ? `#${log.entity_id}` : ''} · {log.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export const SuperAdminView: React.FC = () => {
  const { theme, setTheme } = useTheme();
  const [overview, setOverview] = useState<any>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'companies' | 'plans' | 'payments' | 'support'>('companies');

  async function load() {
    try {
      const data = await apiRequest('/api/admin/overview');
      setOverview(data);
    } catch (err: any) {
      setError(err.message);
    }
  }

  useEffect(() => { load(); }, []);

  async function toggleCompanyStatus(id: number, currentStatus: string) {
    const next = currentStatus === 'active' ? 'suspended' : 'active';
    await apiRequest(`/api/admin/companies/${id}/status`, { method: 'PUT', body: { status: next } });
    await load();
  }

  async function updatePlanPrice(plan: any, newPrice: string) {
    await apiRequest(`/api/admin/plans/${plan.id}`, {
      method: 'PUT',
      body: {
        price_php: Number(newPrice),
        max_active_projects: plan.max_active_projects,
        max_users: plan.max_users,
        is_active: plan.is_active,
      },
    });
    await load();
  }

  async function resolveSupport(id: number) {
    await apiRequest(`/api/admin/support/${id}`, {
      method: 'PUT',
      body: { status: 'Resolved', adminReply: 'Reviewed and resolved by BuildTrack PH Platform Support.' },
    });
    await load();
  }

  if (error) return <div className="px-4 py-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/70 text-sm text-red-700 dark:text-red-300">{error}</div>;
  if (!overview) return <div className="p-8 text-sm text-slate-500 dark:text-slate-400">Loading platform administration console...</div>;

  const { metrics, companies, plans, subPayments, supportRequests } = overview;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">SaaS Super Admin Console</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">Monitor registered companies, MRR, active subscriptions, platform usage, and support tickets.</p>
        </div>
        <div
          role="group"
          aria-label="Theme mode"
          className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg"
        >
          <button
            type="button"
            onClick={() => setTheme('light')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              theme === 'light' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Sun className="w-3.5 h-3.5" />
            <span>Light</span>
          </button>
          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              theme === 'dark' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Moon className="w-3.5 h-3.5" />
            <span>Dark</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Monthly Recurring Revenue (MRR)</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-blue-900 dark:text-blue-400 mt-1">{formatPHP(metrics.mrrPhp)}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Registered Companies</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{metrics.totalCompanies}</div>
          <div className="text-xs text-slate-500 dark:text-slate-400">{metrics.activeSubscriptions} active · {metrics.trialingSubscriptions} trial</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Platform Usage</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{metrics.totalProjects} Projects</div>
          <div className="text-xs text-slate-500 dark:text-slate-400">{metrics.totalInvoices} total invoices issued</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Suspended Accounts</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-red-700 dark:text-red-400 mt-1">{metrics.suspendedCompanies}</div>
        </div>
      </div>

      <div className="flex flex-wrap gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
        {[
          { id: 'companies', label: 'Registered Companies' },
          { id: 'plans', label: 'Subscription Plans' },
          { id: 'payments', label: 'Subscription Payments' },
          { id: 'support', label: `Support Requests (${supportRequests.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as any)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              tab === t.id ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'companies' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="text-left px-4 py-3">Company</th>
                  <th className="text-left px-4 py-3">Plan & Sub Status</th>
                  <th className="text-right px-4 py-3">Projects / Users</th>
                  <th className="text-left px-4 py-3">Account Status</th>
                  <th className="text-right px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {companies.map((c: any) => (
                  <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{c.name} {c.is_demo ? '(Demo)' : ''}</div>
                      <div className="text-slate-500 dark:text-slate-400">{c.email} · {c.city || 'PH'}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-blue-900 dark:text-blue-400">{c.plan_name} ({formatPHP(c.price_php)})</div>
                      <div className={statusTextClass(c.sub_status || '')}>{c.sub_status}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-700 dark:text-slate-300">{c.project_count} / {c.user_count}</td>
                    <td className={`px-4 py-3 ${statusTextClass(c.status)}`}>{c.status}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleCompanyStatus(c.id, c.status)}
                        className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                          c.status === 'active'
                            ? 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/60'
                            : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
                        }`}
                      >
                        {c.status === 'active' ? 'Suspend' : 'Reactivate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'plans' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {plans.map((p: any) => (
            <div key={p.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <div className="font-display text-base font-bold text-slate-900 dark:text-slate-100">{p.name}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Max Active Projects: {p.max_active_projects ?? 'Unlimited'} · Max Users: {p.max_users ?? 'Unlimited'}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  defaultValue={p.price_php}
                  onBlur={(e) => {
                    if (Number(e.target.value) !== p.price_php) updatePlanPrice(p, e.target.value);
                  }}
                  className="w-32 px-3 py-1.5 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
                <span className="text-xs text-slate-500 dark:text-slate-400">PHP / month (blur to save)</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'payments' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="text-left px-4 py-3">Date</th>
                <th className="text-left px-4 py-3">Company</th>
                <th className="text-left px-4 py-3">Plan & Method</th>
                <th className="text-left px-4 py-3">Reference</th>
                <th className="text-right px-4 py-3">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {subPayments.map((sp: any) => (
                <tr key={sp.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-400">{formatDatePH(sp.paid_at)}</td>
                  <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">{sp.company_name}</td>
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{sp.plan_name} · {sp.payment_method}</td>
                  <td className="px-4 py-3 font-mono text-slate-700 dark:text-slate-300">{sp.reference_no}</td>
                  <td className="px-4 py-3 text-right font-mono font-bold text-slate-900 dark:text-slate-100">{formatPHP(sp.amount_php)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'support' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
          {supportRequests.length === 0 ? (
            <div className="p-6 text-sm text-slate-500 dark:text-slate-400">No support requests submitted yet.</div>
          ) : (
            supportRequests.map((sr: any) => (
              <div key={sr.id} className="p-4 flex items-center justify-between gap-4 text-xs">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">{sr.subject} · {sr.company_name}</div>
                  <div className="text-slate-600 dark:text-slate-300 mt-0.5">{sr.message}</div>
                  <div className="text-slate-400 dark:text-slate-500 mt-0.5">{sr.user_email} · Priority: {sr.priority}</div>
                </div>
                <div className="shrink-0 flex items-center gap-3">
                  <span className={statusTextClass(sr.status)}>{sr.status}</span>
                  {sr.status !== 'Resolved' && (
                    <button type="button" onClick={() => resolveSupport(sr.id)} className="px-3 py-1 bg-blue-900 dark:bg-blue-700 hover:bg-blue-950 dark:hover:bg-blue-600 text-white rounded-md font-semibold">
                      Mark Resolved
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
