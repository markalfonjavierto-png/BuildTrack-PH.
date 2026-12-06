import React, { useEffect, useState } from 'react';
import { Plus, Download, Search, Trash2, Printer } from 'lucide-react';
import { apiRequest, downloadWithAuth } from '../lib/api.ts';
import { formatDatePH, formatPHP, statusTextClass, todayManilaISO, addDaysISO } from '../lib/format.ts';
import type { Client, Invoice, InvoiceItem, Project, Quotation } from '../types.ts';
import { Modal } from './AppShell.tsx';

const BILLING_TYPES = ['Down Payment', 'Progress Billing', 'Partial Billing', 'Final Billing'];

interface InvoicesViewProps {
  canManage: boolean;
  initialOpenCreate?: boolean;
  onInitialOpenConsumed?: () => void;
}

export const InvoicesView: React.FC<InvoicesViewProps> = ({
  canManage,
  initialOpenCreate,
  onInitialOpenConsumed,
}) => {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [printPreview, setPrintPreview] = useState<Invoice | null>(null);
  const [form, setForm] = useState({
    invoice_no: '',
    client_id: '',
    project_id: '',
    quotation_id: '',
    billing_type: 'Progress Billing',
    progress_pct: '30',
    issue_date: todayManilaISO(),
    due_date: addDaysISO(todayManilaISO(), 15),
    payment_terms: 'Net 15 Days',
    additional_charges: '0',
    discount_amount: '0',
    tax_rate: '12',
    retention_rate: '10',
    notes: '',
  });
  const [items, setItems] = useState<InvoiceItem[]>([
    { description: 'Progress Billing #1 — Structural & Civil Works', unit: 'lot', quantity: 1, unit_price: 500000, line_total: 500000 },
  ]);

  async function load() {
    setLoading(true);
    try {
      const [invList, cList, pList, qList] = await Promise.all([
        apiRequest<Invoice[]>('/api/invoices'),
        apiRequest<Client[]>('/api/clients'),
        apiRequest<Project[]>('/api/projects'),
        apiRequest<Quotation[]>('/api/quotations'),
      ]);
      setInvoices(invList);
      setClients(cList);
      setProjects(pList);
      setQuotations(qList);
      setForm((prev) => ({
        ...prev,
        client_id: prev.client_id || (cList[0] ? String(cList[0].id) : ''),
        project_id: prev.project_id || (pList[0] ? String(pList[0].id) : ''),
      }));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (initialOpenCreate && canManage) {
      openNew();
      onInitialOpenConsumed?.();
    }
  }, [initialOpenCreate, canManage]);

  function openNew() {
    setError('');
    setForm({
      invoice_no: '',
      client_id: clients[0] ? String(clients[0].id) : '',
      project_id: projects[0] ? String(projects[0].id) : '',
      quotation_id: '',
      billing_type: 'Progress Billing',
      progress_pct: '30',
      issue_date: todayManilaISO(),
      due_date: addDaysISO(todayManilaISO(), 15),
      payment_terms: 'Net 15 Days',
      additional_charges: '0',
      discount_amount: '0',
      tax_rate: '12',
      retention_rate: '10',
      notes: '',
    });
    setItems([
      { description: 'Progress Billing Accomplishment', unit: 'lot', quantity: 1, unit_price: 0, line_total: 0 },
    ]);
    setModalOpen(true);
  }

  function applyQuotation(qIdStr: string) {
    setForm((prev) => ({ ...prev, quotation_id: qIdStr }));
    const q = quotations.find((x) => String(x.id) === qIdStr);
    if (!q) return;
    setForm((prev) => ({
      ...prev,
      quotation_id: qIdStr,
      client_id: String(q.client_id),
      project_id: q.project_id ? String(q.project_id) : prev.project_id,
      tax_rate: String(q.tax_rate),
      discount_amount: String(q.discount_amount),
    }));
    setItems(
      q.items.map((it) => ({
        description: it.description,
        unit: it.unit,
        quantity: it.quantity,
        unit_price: it.unit_price,
        line_total: it.line_total,
      }))
    );
  }

  function updateItem(idx: number, patch: Partial<InvoiceItem>) {
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== idx) return it;
        const merged = { ...it, ...patch };
        merged.line_total = Number((Number(merged.quantity || 0) * Number(merged.unit_price || 0)).toFixed(2));
        return merged;
      })
    );
  }

  const subtotal = items.reduce((s, it) => s + Number(it.quantity || 0) * Number(it.unit_price || 0), 0);
  const addCharges = Number(form.additional_charges || 0);
  const discAmt = Number(form.discount_amount || 0);
  const taxable = Math.max(0, subtotal + addCharges - discAmt);
  const taxAmt = (taxable * Number(form.tax_rate || 0)) / 100;
  const gross = taxable + taxAmt;
  const retentionAmt = (gross * Number(form.retention_rate || 0)) / 100;
  const netPayable = Math.max(0, gross - retentionAmt);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/invoices', {
        method: 'POST',
        body: {
          ...form,
          client_id: Number(form.client_id),
          project_id: form.project_id ? Number(form.project_id) : null,
          quotation_id: form.quotation_id ? Number(form.quotation_id) : null,
          progress_pct: Number(form.progress_pct || 0),
          additional_charges: addCharges,
          discount_amount: discAmt,
          tax_rate: Number(form.tax_rate || 0),
          retention_rate: Number(form.retention_rate || 0),
          items,
        },
      });
      setModalOpen(false);
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleDelete(inv: Invoice) {
    setError('');
    try {
      await apiRequest(`/api/invoices/${inv.id}`, { method: 'DELETE' });
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  }

  const filtered = invoices.filter((inv) => {
    const q = search.toLowerCase();
    const matchesSearch = !q || [inv.invoice_no, inv.client_name, inv.project_ref, inv.project_title, inv.billing_type].some((v) =>
      String(v || '').toLowerCase().includes(q)
    );
    const matchesStatus = statusFilter === 'All' || inv.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">Billing and Invoices</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">Issue down payments, progress billings, partial/final statements with retention and VAT.</p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-900 dark:bg-blue-700 hover:bg-blue-950 dark:hover:bg-blue-600 rounded-lg whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>New Billing / Invoice</span>
          </button>
        )}
      </div>

      {error && (
        <div className="px-4 py-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/70 text-sm text-red-700 dark:text-red-300 no-print">{error}</div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 no-print">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search invoice #, client, project, or billing type..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900 dark:focus:ring-blue-500"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          {['All', 'Unpaid', 'Partially Paid', 'Fully Paid', 'Overdue'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                statusFilter === st ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden no-print">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">Loading invoices...</div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">No invoices match your filter.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="text-left font-semibold px-4 py-3">Invoice # & Type</th>
                  <th className="text-left font-semibold px-4 py-3">Client & Project</th>
                  <th className="text-left font-semibold px-4 py-3">Dates</th>
                  <th className="text-right font-semibold px-4 py-3">Net Payable</th>
                  <th className="text-right font-semibold px-4 py-3">Paid</th>
                  <th className="text-right font-semibold px-4 py-3">Balance</th>
                  <th className="text-left font-semibold px-4 py-3">Status</th>
                  <th className="text-right font-semibold px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((inv) => {
                  const balance = Math.max(0, Number(inv.total_amount) - Number(inv.amount_paid));
                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <div className="font-mono text-xs font-semibold text-blue-900 dark:text-blue-400">{inv.invoice_no}</div>
                        <div className="text-xs text-slate-600 dark:text-slate-400">{inv.billing_type} ({inv.progress_pct}%)</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{inv.client_name}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">{inv.project_ref ? `${inv.project_ref} · ${inv.project_title}` : '-'}</div>
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        <div>Issued: {formatDatePH(inv.issue_date)}</div>
                        <div>Due: {formatDatePH(inv.due_date)}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatPHP(inv.total_amount)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                        {formatPHP(inv.amount_paid)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatPHP(balance)}
                      </td>
                      <td className={`px-4 py-3 text-xs whitespace-nowrap ${statusTextClass(inv.status)}`}>
                        {inv.status}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => downloadWithAuth(`/api/invoices/${inv.id}/pdf`, `${inv.invoice_no}.pdf`)}
                            title="Download Billing PDF"
                            className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-blue-900 dark:hover:text-blue-400 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPrintPreview(inv)}
                            title="Print Billing Statement"
                            className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-blue-900 dark:hover:text-blue-400 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          {canManage && Number(inv.amount_paid) === 0 && (
                            <button
                              type="button"
                              onClick={() => handleDelete(inv)}
                              title="Delete Invoice"
                              className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 rounded-md hover:bg-red-50 dark:hover:bg-red-950/50"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Invoice Modal */}
      <Modal open={modalOpen} title="Create Billing Statement / Invoice" onClose={() => setModalOpen(false)} maxWidth="max-w-4xl">
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Invoice # (Auto if blank)</label>
              <input
                type="text"
                value={form.invoice_no}
                onChange={(e) => setForm({ ...form, invoice_no: e.target.value })}
                placeholder="INV-2026-006"
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Load From Quotation (Optional)</label>
              <select
                value={form.quotation_id}
                onChange={(e) => applyQuotation(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="">Manual entry</option>
                {quotations.map((q) => <option key={q.id} value={q.id}>{q.quotation_no} · {q.title}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Client *</label>
              <select
                required
                value={form.client_id}
                onChange={(e) => setForm({ ...form, client_id: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="">Select client...</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Project</label>
              <select
                value={form.project_id}
                onChange={(e) => setForm({ ...form, project_id: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="">Select project...</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.project_ref} · {p.title}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Billing Type</label>
              <select
                value={form.billing_type}
                onChange={(e) => setForm({ ...form, billing_type: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                {BILLING_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Progress Billed (%)</label>
              <input
                type="number"
                step="0.5"
                value={form.progress_pct}
                onChange={(e) => setForm({ ...form, progress_pct: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Billing Date</label>
              <input type="date" value={form.issue_date} onChange={(e) => setForm({ ...form, issue_date: e.target.value })} className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Due Date</label>
              <input type="date" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Payment Terms</label>
              <input type="text" value={form.payment_terms} onChange={(e) => setForm({ ...form, payment_terms: e.target.value })} className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg" />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200">Billing Line Items</span>
              <button
                type="button"
                onClick={() => setItems([...items, { description: '', unit: 'lot', quantity: 1, unit_price: 0, line_total: 0 }])}
                className="text-xs font-semibold text-blue-900 dark:text-blue-400 hover:underline"
              >
                + Add Line
              </button>
            </div>
            <div className="space-y-2">
              {items.map((it, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    required
                    value={it.description}
                    onChange={(e) => updateItem(idx, { description: e.target.value })}
                    placeholder="Billing item description"
                    className="col-span-6 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={it.quantity}
                    onChange={(e) => updateItem(idx, { quantity: Number(e.target.value) })}
                    className="col-span-1 px-2 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg text-right"
                  />
                  <input
                    type="text"
                    value={it.unit}
                    onChange={(e) => updateItem(idx, { unit: e.target.value })}
                    className="col-span-1 px-2 py-1.5 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg text-center"
                  />
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={it.unit_price}
                    onChange={(e) => updateItem(idx, { unit_price: Number(e.target.value) })}
                    className="col-span-2 px-2 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg text-right"
                  />
                  <div className="col-span-2 flex items-center justify-end gap-1.5">
                    <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">{formatPHP(it.line_total)}</span>
                    {items.length > 1 && (
                      <button type="button" onClick={() => setItems(items.filter((_, i) => i !== idx))} className="text-slate-400 hover:text-red-700 dark:hover:text-red-400">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Additional Charges (₱)</label>
                <input type="number" step="0.01" value={form.additional_charges} onChange={(e) => setForm({ ...form, additional_charges: e.target.value })} className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Discount (₱)</label>
                <input type="number" step="0.01" value={form.discount_amount} onChange={(e) => setForm({ ...form, discount_amount: e.target.value })} className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">VAT / Tax (%)</label>
                <input type="number" step="0.01" value={form.tax_rate} onChange={(e) => setForm({ ...form, tax_rate: e.target.value })} className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Retention Deduction (%)</label>
                <input type="number" step="0.01" value={form.retention_rate} onChange={(e) => setForm({ ...form, retention_rate: e.target.value })} className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg" />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Notes / Remarks</label>
                <input type="text" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg" />
              </div>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg p-4 space-y-1.5 text-xs">
              <div className="flex justify-between"><span className="text-slate-600 dark:text-slate-300">Subtotal</span><span className="font-mono text-slate-900 dark:text-slate-100">{formatPHP(subtotal)}</span></div>
              <div className="flex justify-between"><span className="text-slate-600 dark:text-slate-300">Additional Charges</span><span className="font-mono text-slate-900 dark:text-slate-100">{formatPHP(addCharges)}</span></div>
              <div className="flex justify-between"><span className="text-slate-600 dark:text-slate-300">VAT ({form.tax_rate}%)</span><span className="font-mono text-slate-900 dark:text-slate-100">{formatPHP(taxAmt)}</span></div>
              <div className="flex justify-between"><span className="text-slate-600 dark:text-slate-300">Less Retention ({form.retention_rate}%)</span><span className="font-mono text-amber-700 dark:text-amber-400">- {formatPHP(retentionAmt)}</span></div>
              <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-slate-100">
                <span>Net Payable</span>
                <span className="font-mono text-blue-900 dark:text-blue-400">{formatPHP(netPayable)}</span>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 dark:bg-blue-700 hover:bg-blue-950 dark:hover:bg-blue-600 rounded-lg">Issue Billing Statement</button>
          </div>
        </form>
      </Modal>

      {/* Print Modal — paper sheet stays crisp white for accurate print preview */}
      <Modal open={Boolean(printPreview)} title={printPreview ? `Billing Statement — ${printPreview.invoice_no}` : 'Print'} onClose={() => setPrintPreview(null)} maxWidth="max-w-3xl">
        {printPreview && (
          <div className="space-y-4">
            <div className="border border-slate-200 rounded-lg p-6 bg-white text-slate-900 space-y-4 text-xs">
              <div className="flex justify-between border-b border-slate-200 pb-3">
                <div>
                  <div className="font-display text-lg font-bold text-slate-900">{printPreview.billing_type} ({printPreview.progress_pct}%)</div>
                  <div className="text-slate-600">Client: {printPreview.client_name} · Project: {printPreview.project_ref || '-'}</div>
                </div>
                <div className="text-right font-mono text-slate-700">
                  <div className="font-bold text-blue-900">{printPreview.invoice_no}</div>
                  <div>Issued: {formatDatePH(printPreview.issue_date)}</div>
                  <div>Due: {formatDatePH(printPreview.due_date)}</div>
                </div>
              </div>
              <table className="w-full text-slate-800">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="text-left py-2">Description</th>
                    <th className="text-right py-2">Qty</th>
                    <th className="text-right py-2">Rate</th>
                    <th className="text-right py-2">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {printPreview.items.map((it, idx) => (
                    <tr key={idx}>
                      <td className="py-2">{it.description}</td>
                      <td className="py-2 text-right font-mono">{it.quantity} {it.unit}</td>
                      <td className="py-2 text-right font-mono">{formatPHP(it.unit_price)}</td>
                      <td className="py-2 text-right font-mono font-semibold">{formatPHP(it.line_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="text-right space-y-1 pt-3 border-t border-slate-200 text-slate-700">
                <div>VAT ({printPreview.tax_rate}%): <span className="font-mono">{formatPHP(printPreview.tax_amount)}</span></div>
                <div>Retention ({printPreview.retention_rate}%): <span className="font-mono">- {formatPHP(printPreview.retention_amount)}</span></div>
                <div className="text-sm font-bold text-slate-900">Net Payable: <span className="font-mono text-blue-900">{formatPHP(printPreview.total_amount)}</span></div>
                <div>Balance Due: <span className="font-mono font-bold text-red-700">{formatPHP(Math.max(0, Number(printPreview.total_amount) - Number(printPreview.amount_paid)))}</span></div>
              </div>
            </div>
            <div className="flex justify-end gap-2 no-print">
              <button type="button" onClick={() => window.print()} className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 dark:bg-blue-700 hover:bg-blue-950 dark:hover:bg-blue-600 rounded-lg">Print Statement</button>
              <button type="button" onClick={() => downloadWithAuth(`/api/invoices/${printPreview.id}/pdf`, `${printPreview.invoice_no}.pdf`)} className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg">Download PDF</button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
