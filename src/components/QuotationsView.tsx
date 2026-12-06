import React, { useEffect, useState } from 'react';
import { Plus, Download, Printer, Trash2, Search } from 'lucide-react';
import { apiRequest, downloadWithAuth } from '../lib/api.ts';
import { formatDatePH, formatPHP, statusTextClass, todayManilaISO, addDaysISO } from '../lib/format.ts';
import type { Client, Project, Quotation, QuotationItem } from '../types.ts';
import { Modal } from './AppShell.tsx';

export const QuotationsView: React.FC<{ canManage: boolean }> = ({ canManage }) => {
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [printPreview, setPrintPreview] = useState<Quotation | null>(null);
  const [form, setForm] = useState({
    quotation_no: '',
    client_id: '',
    project_id: '',
    issue_date: todayManilaISO(),
    valid_until: addDaysISO(todayManilaISO(), 30),
    title: '',
    description: '',
    language: 'en' as 'en' | 'fil',
    discount_type: 'fixed' as 'fixed' | 'percent',
    discount_value: '0',
    tax_rate: '12',
    terms: '40% Down Payment upon approval. Balance via monthly progress billing.',
    prepared_by: '',
    approved_by: '',
    status: 'Draft',
  });
  const [items, setItems] = useState<QuotationItem[]>([
    { item_type: 'Material', description: 'Reinforced Concrete & Steel Rebars', unit: 'lot', quantity: 1, unit_price: 250000, line_total: 250000 },
  ]);

  async function load() {
    setLoading(true);
    try {
      const [qList, cList, pList] = await Promise.all([
        apiRequest<Quotation[]>('/api/quotations'),
        apiRequest<Client[]>('/api/clients'),
        apiRequest<Project[]>('/api/projects'),
      ]);
      setQuotations(qList);
      setClients(cList);
      setProjects(pList);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  function openNew() {
    setError('');
    setForm({
      quotation_no: '',
      client_id: clients[0] ? String(clients[0].id) : '',
      project_id: '',
      issue_date: todayManilaISO(),
      valid_until: addDaysISO(todayManilaISO(), 30),
      title: '',
      description: '',
      language: 'en',
      discount_type: 'fixed',
      discount_value: '0',
      tax_rate: '12',
      terms: '40% Down Payment upon approval. Balance via monthly progress billing.',
      prepared_by: '',
      approved_by: '',
      status: 'Draft',
    });
    setItems([
      { item_type: 'Material', description: '', unit: 'lot', quantity: 1, unit_price: 0, line_total: 0 },
    ]);
    setModalOpen(true);
  }

  function updateItem(idx: number, patch: Partial<QuotationItem>) {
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
  const discVal = Number(form.discount_value || 0);
  const discountAmount = form.discount_type === 'percent' ? (subtotal * discVal) / 100 : discVal;
  const taxable = Math.max(0, subtotal - discountAmount);
  const taxAmount = (taxable * Number(form.tax_rate || 0)) / 100;
  const grandTotal = taxable + taxAmount;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/quotations', {
        method: 'POST',
        body: {
          ...form,
          client_id: Number(form.client_id),
          project_id: form.project_id ? Number(form.project_id) : null,
          discount_value: Number(form.discount_value || 0),
          tax_rate: Number(form.tax_rate || 0),
          items,
        },
      });
      setModalOpen(false);
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function updateStatus(id: number, status: string) {
    try {
      await apiRequest(`/api/quotations/${id}`, { method: 'PUT', body: { status } });
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleDelete(id: number) {
    try {
      await apiRequest(`/api/quotations/${id}`, { method: 'DELETE' });
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  }

  const filtered = quotations.filter((q) => {
    const s = search.toLowerCase();
    return !s || [q.quotation_no, q.title, q.client_name, q.project_ref].some((v) => String(v || '').toLowerCase().includes(s));
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">Quotations</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">Generate itemized materials & labor proposals with configurable VAT, discounts, and bilingual PDF export.</p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-900 dark:bg-blue-700 hover:bg-blue-950 dark:hover:bg-blue-600 rounded-lg whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Create Quotation</span>
          </button>
        )}
      </div>

      {error && (
        <div className="px-4 py-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/70 text-sm text-red-700 dark:text-red-300 no-print">{error}</div>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 no-print">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search quotation #, title, client, or project..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900 dark:focus:ring-blue-500"
          />
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden no-print">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">Loading quotations...</div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">No quotations found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="text-left font-semibold px-4 py-3">Quotation #</th>
                  <th className="text-left font-semibold px-4 py-3">Title & Client</th>
                  <th className="text-left font-semibold px-4 py-3">Dates</th>
                  <th className="text-right font-semibold px-4 py-3">Grand Total</th>
                  <th className="text-left font-semibold px-4 py-3">Status</th>
                  <th className="text-right font-semibold px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((q) => (
                  <tr key={q.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-mono text-xs font-semibold text-blue-900 dark:text-blue-400">{q.quotation_no}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{q.language === 'fil' ? 'Filipino' : 'English'}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{q.title}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">{q.client_name} {q.project_ref ? `· ${q.project_ref}` : ''}</div>
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      <div>Issued: {formatDatePH(q.issue_date)}</div>
                      <div>Valid: {formatDatePH(q.valid_until)}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatPHP(q.total_amount)}
                    </td>
                    <td className="px-4 py-3">
                      {canManage ? (
                        <select
                          value={q.status}
                          onChange={(e) => updateStatus(q.id, e.target.value)}
                          className={`text-xs border border-slate-200 dark:border-slate-700 rounded px-2 py-1 bg-white dark:bg-slate-950 ${statusTextClass(q.status)}`}
                        >
                          {['Draft', 'Sent', 'Approved', 'Declined', 'Converted'].map((s) => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </select>
                      ) : (
                        <span className={`text-xs ${statusTextClass(q.status)}`}>{q.status}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => downloadWithAuth(`/api/quotations/${q.id}/pdf`, `${q.quotation_no}.pdf`)}
                          title="Download PDF"
                          className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-blue-900 dark:hover:text-blue-400 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPrintPreview(q)}
                          title="Print Preview"
                          className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-blue-900 dark:hover:text-blue-400 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => handleDelete(q.id)}
                            title="Delete Quotation"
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

      {/* Create Quotation Modal */}
      <Modal open={modalOpen} title="Create Itemized Quotation" onClose={() => setModalOpen(false)} maxWidth="max-w-4xl">
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Quotation # (Auto if blank)</label>
              <input
                type="text"
                value={form.quotation_no}
                onChange={(e) => setForm({ ...form, quotation_no: e.target.value })}
                placeholder="QT-2026-003"
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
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
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Linked Project (Optional)</label>
              <select
                value={form.project_id}
                onChange={(e) => setForm({ ...form, project_id: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="">No project yet</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.project_ref} · {p.title}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Quotation Title *</label>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Document Language</label>
              <select
                value={form.language}
                onChange={(e) => setForm({ ...form, language: e.target.value as 'en' | 'fil' })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="en">English</option>
                <option value="fil">Filipino / Tagalog</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Issue Date</label>
              <input type="date" value={form.issue_date} onChange={(e) => setForm({ ...form, issue_date: e.target.value })} className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Valid Until</label>
              <input type="date" value={form.valid_until} onChange={(e) => setForm({ ...form, valid_until: e.target.value })} className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Prepared By</label>
              <input type="text" value={form.prepared_by} onChange={(e) => setForm({ ...form, prepared_by: e.target.value })} className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg" />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200">Itemized Materials & Labor</span>
              <button
                type="button"
                onClick={() => setItems([...items, { item_type: 'Labor', description: '', unit: 'lot', quantity: 1, unit_price: 0, line_total: 0 }])}
                className="text-xs font-semibold text-blue-900 dark:text-blue-400 hover:underline"
              >
                + Add Line Item
              </button>
            </div>
            <div className="space-y-2">
              {items.map((it, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <select
                    value={it.item_type}
                    onChange={(e) => updateItem(idx, { item_type: e.target.value as any })}
                    className="col-span-2 px-2 py-1.5 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    <option value="Material">Material</option>
                    <option value="Labor">Labor</option>
                    <option value="Equipment">Equipment</option>
                    <option value="Subcontract">Subcontract</option>
                  </select>
                  <input
                    type="text"
                    required
                    value={it.description}
                    onChange={(e) => updateItem(idx, { description: e.target.value })}
                    placeholder="Item description"
                    className="col-span-4 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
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
                    placeholder="lot"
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
                      <button
                        type="button"
                        onClick={() => setItems(items.filter((_, i) => i !== idx))}
                        className="text-slate-400 hover:text-red-700 dark:hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Discount Type</label>
                  <select
                    value={form.discount_type}
                    onChange={(e) => setForm({ ...form, discount_type: e.target.value as any })}
                    className="w-full px-2 py-1.5 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    <option value="fixed">Fixed (₱)</option>
                    <option value="percent">Percent (%)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Discount</label>
                  <input
                    type="number"
                    step="0.01"
                    value={form.discount_value}
                    onChange={(e) => setForm({ ...form, discount_value: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">VAT / Tax %</label>
                  <input
                    type="number"
                    step="0.01"
                    value={form.tax_rate}
                    onChange={(e) => setForm({ ...form, tax_rate: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Terms & Conditions</label>
                <textarea rows={2} value={form.terms} onChange={(e) => setForm({ ...form, terms: e.target.value })} className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg" />
              </div>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg p-4 space-y-1.5 text-xs">
              <div className="flex justify-between"><span className="text-slate-600 dark:text-slate-300">Subtotal</span><span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{formatPHP(subtotal)}</span></div>
              <div className="flex justify-between"><span className="text-slate-600 dark:text-slate-300">Discount</span><span className="font-mono text-slate-900 dark:text-slate-100">- {formatPHP(discountAmount)}</span></div>
              <div className="flex justify-between"><span className="text-slate-600 dark:text-slate-300">Tax ({form.tax_rate}%)</span><span className="font-mono text-slate-900 dark:text-slate-100">{formatPHP(taxAmount)}</span></div>
              <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-slate-100">
                <span>Grand Total</span>
                <span className="font-mono text-blue-900 dark:text-blue-400">{formatPHP(grandTotal)}</span>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 dark:bg-blue-700 hover:bg-blue-950 dark:hover:bg-blue-600 rounded-lg">Save Quotation</button>
          </div>
        </form>
      </Modal>

      {/* Print View Modal — paper sheet stays white for accurate print preview */}
      <Modal open={Boolean(printPreview)} title={printPreview ? `Printable Quotation — ${printPreview.quotation_no}` : 'Print'} onClose={() => setPrintPreview(null)} maxWidth="max-w-3xl">
        {printPreview && (
          <div className="space-y-4">
            <div className="border border-slate-200 rounded-lg p-6 space-y-4 bg-white text-slate-900">
              <div className="flex justify-between items-start border-b border-slate-200 pb-4">
                <div>
                  <h3 className="font-display text-lg font-bold text-slate-900">{printPreview.title}</h3>
                  <p className="text-xs text-slate-600 mt-1">Client: {printPreview.client_name}</p>
                </div>
                <div className="text-right font-mono text-xs text-slate-700">
                  <div className="font-bold text-blue-900">{printPreview.quotation_no}</div>
                  <div>Issued: {formatDatePH(printPreview.issue_date)}</div>
                  <div>Valid Until: {formatDatePH(printPreview.valid_until)}</div>
                </div>
              </div>
              <table className="w-full text-xs text-slate-800">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="text-left py-2">Type</th>
                    <th className="text-left py-2">Description</th>
                    <th className="text-right py-2">Qty</th>
                    <th className="text-right py-2">Unit Price</th>
                    <th className="text-right py-2">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {printPreview.items.map((it, i) => (
                    <tr key={i}>
                      <td className="py-2">{it.item_type}</td>
                      <td className="py-2">{it.description}</td>
                      <td className="py-2 text-right font-mono">{it.quantity} {it.unit}</td>
                      <td className="py-2 text-right font-mono">{formatPHP(it.unit_price)}</td>
                      <td className="py-2 text-right font-mono font-semibold">{formatPHP(it.line_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="text-right space-y-1 text-xs pt-3 border-t border-slate-200 text-slate-700">
                <div>Subtotal: <span className="font-mono">{formatPHP(printPreview.subtotal)}</span></div>
                <div>Discount: <span className="font-mono">- {formatPHP(printPreview.discount_amount)}</span></div>
                <div>Tax ({printPreview.tax_rate}%): <span className="font-mono">{formatPHP(printPreview.tax_amount)}</span></div>
                <div className="text-sm font-bold text-slate-900">Grand Total: <span className="font-mono text-blue-900">{formatPHP(printPreview.total_amount)}</span></div>
              </div>
            </div>
            <div className="flex justify-end gap-2 no-print">
              <button type="button" onClick={() => window.print()} className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 dark:bg-blue-700 hover:bg-blue-950 dark:hover:bg-blue-600 rounded-lg">
                Print Document
              </button>
              <button
                type="button"
                onClick={() => downloadWithAuth(`/api/quotations/${printPreview.id}/pdf`, `${printPreview.quotation_no}.pdf`)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                Download PDF
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
