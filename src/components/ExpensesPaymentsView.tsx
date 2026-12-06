import React, { useEffect, useState } from 'react';
import { Plus, Search, Trash2, Download, Paperclip } from 'lucide-react';
import { apiRequest, downloadWithAuth } from '../lib/api.ts';
import { formatDatePH, formatPHP, statusTextClass, todayManilaISO } from '../lib/format.ts';
import type { Expense, Invoice, Payment, Project } from '../types.ts';
import { Modal } from './AppShell.tsx';

const EXPENSE_CATEGORIES = [
  'Construction Materials',
  'Labor Expenses',
  'Equipment Rentals',
  'Transportation',
  'Administrative Expenses',
  'Other Project Costs',
];

interface ExpensesViewProps {
  canManage: boolean;
  initialOpenCreate?: boolean;
  onInitialOpenConsumed?: () => void;
}

export const ExpensesView: React.FC<ExpensesViewProps> = ({
  canManage,
  initialOpenCreate,
  onInitialOpenConsumed,
}) => {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('All');
  const [projFilter, setProjFilter] = useState('All');
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    project_id: '',
    category_name: EXPENSE_CATEGORIES[0],
    expense_ref: '',
    description: '',
    vendor_name: '',
    amount: '',
    expense_date: todayManilaISO(),
  });
  const [receiptFile, setReceiptFile] = useState<File | null>(null);

  async function load() {
    setLoading(true);
    try {
      const [expRes, projList] = await Promise.all([
        apiRequest<{ expenses: Expense[] }>('/api/expenses'),
        apiRequest<Project[]>('/api/projects'),
      ]);
      setExpenses(expRes.expenses);
      setProjects(projList);
      if (projList[0]) {
        setForm((prev) => (prev.project_id ? prev : { ...prev, project_id: String(projList[0].id) }));
      }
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
      project_id: projects[0] ? String(projects[0].id) : '',
      category_name: EXPENSE_CATEGORIES[0],
      expense_ref: '',
      description: '',
      vendor_name: '',
      amount: '',
      expense_date: todayManilaISO(),
    });
    setReceiptFile(null);
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const fd = new FormData();
      fd.append('project_id', form.project_id);
      fd.append('category_name', form.category_name);
      if (form.expense_ref) fd.append('expense_ref', form.expense_ref);
      fd.append('description', form.description);
      fd.append('vendor_name', form.vendor_name);
      fd.append('amount', form.amount);
      fd.append('expense_date', form.expense_date);
      if (receiptFile) fd.append('receipt', receiptFile);

      await apiRequest('/api/expenses', { method: 'POST', body: fd, isFormData: true });
      setModalOpen(false);
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleDelete(id: number) {
    try {
      await apiRequest(`/api/expenses/${id}`, { method: 'DELETE' });
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  }

  const filtered = expenses.filter((e) => {
    const q = search.toLowerCase();
    const matchesSearch = !q || [e.expense_ref, e.description, e.vendor_name, e.project_title, e.project_ref].some((v) =>
      String(v || '').toLowerCase().includes(q)
    );
    const matchesCat = catFilter === 'All' || e.category_name === catFilter;
    const matchesProj = projFilter === 'All' || String(e.project_id) === projFilter;
    return matchesSearch && matchesCat && matchesProj;
  });

  const filteredTotal = filtered.reduce((s, e) => s + Number(e.amount), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Expenses</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">Monitor construction materials, labor payroll, equipment rentals, and attach supplier receipts.</p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-900 dark:bg-blue-700 hover:bg-blue-950 dark:hover:bg-blue-600 rounded-lg whitespace-nowrap transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Record Expense</span>
          </button>
        )}
      </div>

      {error && (
        <div className="px-4 py-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/70 text-sm text-red-700 dark:text-red-300">{error}</div>
      )}

      {/* Summary & Filters */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Filtered Total Expenses</div>
          <div className="font-mono tabular-nums text-xl font-bold text-slate-900 dark:text-white mt-1">{formatPHP(filteredTotal)}</div>
        </div>
        <div className="md:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ref #, description, or supplier..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
            />
          </div>
          <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
            <option value="All">All Categories</option>
            {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={projFilter} onChange={(e) => setProjFilter(e.target.value)} className="px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
            <option value="All">All Projects</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.project_ref}</option>)}
          </select>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">Loading expenses...</div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">No expense records found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="text-left font-semibold px-4 py-3">Ref # & Date</th>
                  <th className="text-left font-semibold px-4 py-3">Project & Category</th>
                  <th className="text-left font-semibold px-4 py-3">Description & Vendor</th>
                  <th className="text-left font-semibold px-4 py-3">Receipt</th>
                  <th className="text-right font-semibold px-4 py-3">Amount</th>
                  <th className="text-right font-semibold px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((exp) => (
                  <tr key={exp.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-mono text-xs font-semibold text-blue-900 dark:text-blue-400">{exp.expense_ref}</div>
                      <div className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">{formatDatePH(exp.expense_date)}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900 dark:text-white">{exp.project_ref} · {exp.project_title}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">{exp.category_name}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-slate-900 dark:text-slate-100">{exp.description}</div>
                      {exp.vendor_name && <div className="text-xs text-slate-500 dark:text-slate-400">Supplier: {exp.vendor_name}</div>}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {exp.receipt_doc_id ? (
                        <button
                          type="button"
                          onClick={() => downloadWithAuth(`/api/documents/${exp.receipt_doc_id}/download`, exp.receipt_filename || 'receipt')}
                          className="inline-flex items-center gap-1 text-blue-900 dark:text-blue-400 hover:underline font-medium"
                        >
                          <Paperclip className="w-3.5 h-3.5" />
                          <span>{exp.receipt_filename}</span>
                        </button>
                      ) : (
                        <span className="text-slate-400 dark:text-slate-500">None</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white whitespace-nowrap">
                      {formatPHP(exp.amount)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {canManage && (
                        <button type="button" onClick={() => handleDelete(exp.id)} title="Delete Expense" className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 rounded-md hover:bg-red-50 dark:hover:bg-red-950/50">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={modalOpen} title="Record Project Expense" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Project *</label>
              <select
                required
                value={form.project_id}
                onChange={(e) => setForm({ ...form, project_id: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="">Select project...</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.project_ref} · {p.title}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Expense Category *</label>
              <select
                value={form.category_name}
                onChange={(e) => setForm({ ...form, category_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Expense Ref # (Auto if blank)</label>
              <input type="text" value={form.expense_ref} onChange={(e) => setForm({ ...form, expense_ref: e.target.value })} placeholder="EXP-2026-010" className="w-full px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Transaction Date *</label>
              <input type="date" required value={form.expense_date} onChange={(e) => setForm({ ...form, expense_date: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Amount (PHP) *</label>
              <input type="number" step="0.01" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Supplier / Payee</label>
              <input type="text" value={form.vendor_name} onChange={(e) => setForm({ ...form, vendor_name: e.target.value })} placeholder="Wilcon Depot / Hardware" className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Description *</label>
              <input type="text" required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Attach Official Receipt / Voucher (Optional)</label>
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp"
                onChange={(e) => setReceiptFile(e.target.files?.[0] || null)}
                className="w-full text-xs text-slate-600 dark:text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-slate-100 dark:file:bg-slate-800 file:text-slate-700 dark:file:text-slate-200 hover:file:bg-slate-200 dark:hover:file:bg-slate-700"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 dark:bg-blue-700 hover:bg-blue-950 dark:hover:bg-blue-600 rounded-lg">Save Expense</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export const PaymentsView: React.FC<{ canManage: boolean }> = ({ canManage }) => {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    invoice_id: '',
    payment_no: '',
    payment_date: todayManilaISO(),
    amount: '',
    payment_method: 'Bank Transfer',
    reference_no: '',
    notes: '',
  });

  async function load() {
    setLoading(true);
    try {
      const [payList, invList] = await Promise.all([
        apiRequest<Payment[]>('/api/payments'),
        apiRequest<Invoice[]>('/api/invoices'),
      ]);
      setPayments(payList);
      setInvoices(invList);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  const openInvoices = invoices.filter((i) => Number(i.total_amount) > Number(i.amount_paid));

  function openNew() {
    setError('');
    const first = openInvoices[0];
    const remaining = first ? Math.max(0, Number(first.total_amount) - Number(first.amount_paid)) : 0;
    setForm({
      invoice_id: first ? String(first.id) : '',
      payment_no: '',
      payment_date: todayManilaISO(),
      amount: first ? String(remaining.toFixed(2)) : '',
      payment_method: 'Bank Transfer',
      reference_no: '',
      notes: '',
    });
    setModalOpen(true);
  }

  function handleInvoiceSelect(invId: string) {
    const found = invoices.find((i) => String(i.id) === invId);
    const remaining = found ? Math.max(0, Number(found.total_amount) - Number(found.amount_paid)) : 0;
    setForm((prev) => ({
      ...prev,
      invoice_id: invId,
      amount: found ? String(remaining.toFixed(2)) : '',
    }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/payments', {
        method: 'POST',
        body: {
          ...form,
          invoice_id: Number(form.invoice_id),
          amount: Number(form.amount),
        },
      });
      setModalOpen(false);
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleDelete(id: number) {
    try {
      await apiRequest(`/api/payments/${id}`, { method: 'DELETE' });
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  }

  const filtered = payments.filter((p) => {
    const q = search.toLowerCase();
    return !q || [p.payment_no, p.invoice_no, p.client_name, p.reference_no, p.payment_method].some((v) =>
      String(v || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Payments Monitoring</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">Track collections, remaining invoice balances, payment methods, and print official payment records.</p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openNew}
            disabled={openInvoices.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-900 dark:bg-blue-700 hover:bg-blue-950 dark:hover:bg-blue-600 rounded-lg whitespace-nowrap disabled:opacity-50 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Record Payment</span>
          </button>
        )}
      </div>

      {error && (
        <div className="px-4 py-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/70 text-sm text-red-700 dark:text-red-300">{error}</div>
      )}

      {/* Open Invoice Receivables Summary */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white mb-3">Open Receivables Status ({openInvoices.length})</h2>
        {openInvoices.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">All issued invoices are fully paid.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {openInvoices.map((inv) => {
              const rem = Math.max(0, Number(inv.total_amount) - Number(inv.amount_paid));
              return (
                <div key={inv.id} className="border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 rounded-lg p-3 text-xs flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-blue-900 dark:text-blue-400">{inv.invoice_no}</div>
                    <div className="font-medium text-slate-900 dark:text-white truncate">{inv.client_name}</div>
                    <div className="text-slate-500 dark:text-slate-400">Due {formatDatePH(inv.due_date)}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">{formatPHP(rem)}</div>
                    <div className={statusTextClass(inv.status)}>{inv.status}</div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search payment #, invoice #, client, method, or bank reference..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
          />
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">Loading payment history...</div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">No payments recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="text-left font-semibold px-4 py-3">Payment # & Date</th>
                  <th className="text-left font-semibold px-4 py-3">Invoice & Client</th>
                  <th className="text-left font-semibold px-4 py-3">Method & Ref</th>
                  <th className="text-right font-semibold px-4 py-3">Amount Paid</th>
                  <th className="text-left font-semibold px-4 py-3">Invoice Status</th>
                  <th className="text-right font-semibold px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-mono text-xs font-semibold text-blue-900 dark:text-blue-400">{p.payment_no}</div>
                      <div className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">{formatDatePH(p.payment_date)}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-white">{p.client_name}</div>
                      <div className="text-xs font-mono text-slate-500 dark:text-slate-400">{p.invoice_no} {p.project_ref ? `· ${p.project_ref}` : ''}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-slate-900 dark:text-slate-100">{p.payment_method}</div>
                      <div className="text-xs font-mono text-slate-500 dark:text-slate-400">{p.reference_no || '-'}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      {formatPHP(p.amount)}
                    </td>
                    <td className={`px-4 py-3 text-xs whitespace-nowrap ${statusTextClass(p.invoice_status || '')}`}>
                      {p.invoice_status}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => downloadWithAuth(`/api/payments/${p.id}/pdf`, `${p.payment_no}.pdf`)}
                          title="Download Official Payment Record PDF"
                          className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-blue-900 dark:hover:text-blue-400 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => handleDelete(p.id)}
                            title="Delete Payment"
                            className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 rounded-md hover:bg-red-50 dark:hover:bg-red-950/50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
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

      <Modal open={modalOpen} title="Record Client Payment" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Invoice *</label>
              <select
                required
                value={form.invoice_id}
                onChange={(e) => handleInvoiceSelect(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="">Select open invoice...</option>
                {openInvoices.map((inv) => {
                  const rem = Math.max(0, Number(inv.total_amount) - Number(inv.amount_paid));
                  return (
                    <option key={inv.id} value={inv.id}>
                      {inv.invoice_no} — {inv.client_name} (Bal: {formatPHP(rem)})
                    </option>
                  );
                })}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Payment # (Auto if blank)</label>
              <input type="text" value={form.payment_no} onChange={(e) => setForm({ ...form, payment_no: e.target.value })} placeholder="PAY-2026-005" className="w-full px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Payment Date *</label>
              <input type="date" required value={form.payment_date} onChange={(e) => setForm({ ...form, payment_date: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Amount Paid (PHP) *</label>
              <input type="number" step="0.01" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Payment Method *</label>
              <select value={form.payment_method} onChange={(e) => setForm({ ...form, payment_method: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Check">Check</option>
                <option value="Cash">Cash</option>
                <option value="GCash/Maya">GCash / Maya</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Bank / Check / Transaction Reference #</label>
              <input type="text" value={form.reference_no} onChange={(e) => setForm({ ...form, reference_no: e.target.value })} placeholder="BPI-12345678 / Check #004921" className="w-full px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Notes</label>
              <input type="text" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 dark:bg-blue-700 hover:bg-blue-950 dark:hover:bg-blue-600 rounded-lg">Post Payment</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
