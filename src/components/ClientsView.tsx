import React, { useEffect, useState } from 'react';
import { Plus, Search, Pencil, Trash2, History } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { formatDatePH, formatPHP, statusTextClass } from '../lib/format.ts';
import type { Client } from '../types.ts';
import { Modal } from './AppShell.tsx';

export const ClientsView: React.FC<{ canManage: boolean }> = ({ canManage }) => {
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [balanceFilter, setBalanceFilter] = useState<'all' | 'with_balance'>('all');
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Client | null>(null);
  const [form, setForm] = useState({
    name: '', company_name: '', contact_person: '', email: '', phone: '', address: '', tin: '', notes: '',
  });

  const [historyModal, setHistoryModal] = useState<any>(null);

  async function load() {
    setLoading(true);
    try {
      const data = await apiRequest<Client[]>('/api/clients');
      setClients(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  function openNew() {
    setEditing(null);
    setForm({ name: '', company_name: '', contact_person: '', email: '', phone: '', address: '', tin: '', notes: '' });
    setModalOpen(true);
  }

  function openEdit(c: Client) {
    setEditing(c);
    setForm({
      name: c.name || '',
      company_name: c.company_name || '',
      contact_person: c.contact_person || '',
      email: c.email || '',
      phone: c.phone || '',
      address: c.address || '',
      tin: c.tin || '',
      notes: c.notes || '',
    });
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      if (editing) {
        await apiRequest(`/api/clients/${editing.id}`, { method: 'PUT', body: form });
      } else {
        await apiRequest('/api/clients', { method: 'POST', body: form });
      }
      setModalOpen(false);
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleDelete(c: Client) {
    setError('');
    try {
      await apiRequest(`/api/clients/${c.id}`, { method: 'DELETE' });
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function openHistory(c: Client) {
    try {
      const data = await apiRequest(`/api/clients/${c.id}/history`);
      setHistoryModal(data);
    } catch (err: any) {
      setError(err.message);
    }
  }

  const filtered = clients.filter((c) => {
    const q = search.toLowerCase();
    const matchesSearch = !q || [c.name, c.company_name, c.contact_person, c.email, c.phone, c.address].some((v) =>
      String(v || '').toLowerCase().includes(q)
    );
    const matchesBal = balanceFilter === 'all' || Number(c.outstanding_balance || 0) > 0;
    return matchesSearch && matchesBal;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">Clients</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">Manage client directory, contact records, project histories, and outstanding balances.</p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-900 dark:bg-blue-700 hover:bg-blue-950 dark:hover:bg-blue-600 rounded-lg whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Client</span>
          </button>
        )}
      </div>

      {error && (
        <div className="px-4 py-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/70 text-sm text-red-700 dark:text-red-300">{error}</div>
      )}

      {/* Search & Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search client name, company, contact, or address..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900 dark:focus:ring-blue-500"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => setBalanceFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
              balanceFilter === 'all' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            All Clients ({clients.length})
          </button>
          <button
            type="button"
            onClick={() => setBalanceFilter('with_balance')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
              balanceFilter === 'with_balance' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            With Balance
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">Loading clients...</div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm text-slate-500 dark:text-slate-400">No clients match your search or filter.</p>
            {canManage && clients.length === 0 && (
              <button type="button" onClick={openNew} className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 dark:bg-blue-700 rounded-lg">
                Register First Client
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="text-left font-semibold px-4 py-3">Client / Organization</th>
                  <th className="text-left font-semibold px-4 py-3">Contact</th>
                  <th className="text-left font-semibold px-4 py-3">Address & TIN</th>
                  <th className="text-right font-semibold px-4 py-3">Projects</th>
                  <th className="text-right font-semibold px-4 py-3">Outstanding</th>
                  <th className="text-right font-semibold px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{c.name}</div>
                      {c.company_name && <div className="text-xs text-slate-500 dark:text-slate-400">{c.company_name}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-slate-800 dark:text-slate-200">{c.contact_person || '-'}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {[c.phone, c.email].filter(Boolean).join(' · ') || '-'}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-xs text-slate-700 dark:text-slate-300 max-w-[240px] truncate">{c.address || '-'}</div>
                      {c.tin && <div className="text-xs font-mono text-slate-500 dark:text-slate-400">TIN: {c.tin}</div>}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {c.project_count || 0}
                    </td>
                    <td className={`px-4 py-3 text-right font-mono tabular-nums font-semibold ${
                      Number(c.outstanding_balance || 0) > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-slate-700 dark:text-slate-300'
                    }`}>
                      {formatPHP(c.outstanding_balance || 0)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openHistory(c)}
                          title="View Client History"
                          className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-blue-900 dark:hover:text-blue-400 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <History className="w-4 h-4" />
                        </button>
                        {canManage && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEdit(c)}
                              title="Edit Client"
                              className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-blue-900 dark:hover:text-blue-400 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(c)}
                              title="Delete Client"
                              className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 rounded-md hover:bg-red-50 dark:hover:bg-red-950/50"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Client Modal */}
      <Modal open={modalOpen} title={editing ? 'Edit Client' : 'Register New Client'} onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Client Name *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Company / Business Name</label>
              <input
                type="text"
                value={form.company_name}
                onChange={(e) => setForm({ ...form, company_name: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Contact Person</label>
              <input
                type="text"
                value={form.contact_person}
                onChange={(e) => setForm({ ...form, contact_person: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Phone / Mobile</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+63 917 000 0000"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Email Address</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Business / Project Address</label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">TIN</label>
              <input
                type="text"
                value={form.tin}
                onChange={(e) => setForm({ ...form, tin: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Notes</label>
              <input
                type="text"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 dark:bg-blue-700 hover:bg-blue-950 dark:hover:bg-blue-600 rounded-lg">
              {editing ? 'Save Changes' : 'Register Client'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Client History Modal */}
      <Modal
        open={Boolean(historyModal)}
        title={historyModal ? `Account History — ${historyModal.client?.name}` : 'Client History'}
        onClose={() => setHistoryModal(null)}
        maxWidth="max-w-3xl"
      >
        {historyModal && (
          <div className="space-y-6">
            <div>
              <h4 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 mb-2">Projects ({historyModal.projects.length})</h4>
              {historyModal.projects.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">No projects assigned yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {historyModal.projects.map((p: any) => (
                    <div key={p.id} className="px-3.5 py-2.5 flex items-center justify-between text-xs text-slate-800 dark:text-slate-200">
                      <div>
                        <span className="font-mono font-semibold">{p.project_ref}</span> · {p.title}
                      </div>
                      <div className="flex items-center gap-4">
                        <span className="font-mono tabular-nums font-semibold">{formatPHP(p.contract_amount)}</span>
                        <span className={statusTextClass(p.status)}>{p.status}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h4 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 mb-2">Invoices & Balances ({historyModal.invoices.length})</h4>
              {historyModal.invoices.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">No invoices billed yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {historyModal.invoices.map((inv: any) => (
                    <div key={inv.id} className="px-3.5 py-2.5 flex items-center justify-between text-xs text-slate-800 dark:text-slate-200">
                      <div>
                        <span className="font-mono font-semibold">{inv.invoice_no}</span> · {inv.billing_type} · Due {formatDatePH(inv.due_date)}
                      </div>
                      <div className="flex items-center gap-4">
                        <span className="font-mono tabular-nums">
                          Paid {formatPHP(inv.amount_paid)} / {formatPHP(inv.total_amount)}
                        </span>
                        <span className={statusTextClass(inv.status)}>{inv.status}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
