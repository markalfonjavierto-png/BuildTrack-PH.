import React, { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, Check } from 'lucide-react';
import { apiRequest, downloadWithAuth } from '../lib/api.ts';
import { formatDatePH, formatPHP, statusTextClass } from '../lib/format.ts';

const REPORT_TYPES = [
  { id: 'project-financial', label: 'Project Financial Reports' },
  { id: 'monthly-income', label: 'Monthly Income Reports' },
  { id: 'expenses', label: 'Expense Reports' },
  { id: 'outstanding-receivables', label: 'Outstanding Receivables' },
  { id: 'client-statements', label: 'Client Account Statements' },
  { id: 'billing-summary', label: 'Billing Summaries' },
  { id: 'payment-history', label: 'Payment Histories' },
  { id: 'accomplishment', label: 'Project Accomplishment Reports' },
  { id: 'profit-loss', label: 'Profit & Loss Summaries' },
];

export const ReportsView: React.FC = () => {
  const [selectedType, setSelectedType] = useState(REPORT_TYPES[0].id);
  const [report, setReport] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    apiRequest(`/api/reports/${selectedType}`)
      .then(setReport)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [selectedType]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Reports & Analytics</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">Generate real-time financial, receivables, and project accomplishment exports in PDF and Excel.</p>
        </div>
        {report && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => downloadWithAuth(`/api/reports/${selectedType}/pdf`, `${report.filename}.pdf`)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-900 dark:bg-blue-700 hover:bg-blue-950 dark:hover:bg-blue-600 rounded-lg whitespace-nowrap transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>Export PDF</span>
            </button>
            <button
              type="button"
              onClick={() => downloadWithAuth(`/api/reports/${selectedType}/xlsx`, `${report.filename}.xlsx`)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Export Excel (.xlsx)</span>
            </button>
          </div>
        )}
      </div>

      {/* Report Selector */}
      <div className="flex flex-wrap gap-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2">
        {REPORT_TYPES.map((rt) => (
          <button
            key={rt.id}
            type="button"
            onClick={() => setSelectedType(rt.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              selectedType === rt.id
                ? 'bg-blue-900 dark:bg-blue-700 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {rt.label}
          </button>
        ))}
      </div>

      {error && <div className="px-4 py-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/70 text-sm text-red-700 dark:text-red-300">{error}</div>}

      {loading ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-sm text-slate-500 dark:text-slate-400">Generating report...</div>
      ) : report && (
        <div className="space-y-4">
          {report.summaryPairs?.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {report.summaryPairs.map((sp: any) => (
                <div key={sp.label} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <div className="text-xs text-slate-500 dark:text-slate-400">{sp.label}</div>
                  <div className="font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-white mt-1">{sp.value}</div>
                </div>
              ))}
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <div className="font-display text-base font-bold text-slate-900 dark:text-white">{report.title}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">{report.subtitle}</div>
            </div>
            {report.rows.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">No records available for this report yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <tr>
                      {report.columns.map((col: any) => (
                        <th key={col.key} className={`font-semibold px-4 py-3 ${col.align === 'right' ? 'text-right' : 'text-left'}`}>
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {report.rows.map((row: any, rIdx: number) => (
                      <tr key={rIdx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        {report.columns.map((col: any) => (
                          <td
                            key={col.key}
                            className={`px-4 py-2.5 text-xs ${
                              col.align === 'right' ? 'text-right font-mono tabular-nums font-medium text-slate-900 dark:text-white' : 'text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {row[col.key]}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const SubscriptionView: React.FC<{ onSubscriptionUpdated: () => Promise<void> }> = ({ onSubscriptionUpdated }) => {
  const [data, setData] = useState<any>(null);
  const [supportList, setSupportList] = useState<any[]>([]);
  const [paymentMethod, setPaymentMethod] = useState('GCash/Maya');
  const [referenceNo, setReferenceNo] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [ticket, setTicket] = useState({ subject: '', message: '', priority: 'Normal' });

  async function load() {
    try {
      const [subRes, supRes] = await Promise.all([
        apiRequest('/api/subscription'),
        apiRequest<any[]>('/api/support'),
      ]);
      setData(subRes);
      setSupportList(supRes);
    } catch (err: any) {
      setError(err.message);
    }
  }

  useEffect(() => { load(); }, []);

  async function handlePlanChange(planSlug: string) {
    setError('');
    setMessage('');
    setSubmitting(true);
    try {
      await apiRequest('/api/subscription/change', {
        method: 'POST',
        body: { planSlug, paymentMethod, referenceNo },
      });
      setMessage('Subscription plan updated and payment posted.');
      setReferenceNo('');
      await load();
      await onSubscriptionUpdated();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function submitTicket(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/support', { method: 'POST', body: ticket });
      setTicket({ subject: '', message: '', priority: 'Normal' });
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  }

  if (!data) return <div className="p-8 text-sm text-slate-500 dark:text-slate-400">Loading subscription details...</div>;

  const { current, plans, payments, usage } = data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">SaaS Subscription & Billing</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">Manage your BuildTrack PH plan, usage limits, renewals, and priority support.</p>
      </div>

      {error && <div className="px-4 py-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/70 text-sm text-red-700 dark:text-red-300">{error}</div>}
      {message && <div className="px-4 py-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 text-sm text-emerald-800 dark:text-emerald-300">{message}</div>}

      {/* Current Subscription Summary */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Current Plan</div>
          <div className="font-display text-lg font-bold text-blue-900 dark:text-blue-400 mt-1">{current?.plan_name}</div>
          <div className={`text-xs mt-0.5 ${statusTextClass(current?.effectiveStatus || '')}`}>
            Status: {current?.effectiveStatus}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Monthly Rate</div>
          <div className="font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-white mt-1">{formatPHP(current?.price_php || 0)}/mo</div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{current?.daysRemaining} days remaining</div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Active Projects Quota</div>
          <div className="font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-white mt-1">
            {usage.activeProjects} / {current?.max_active_projects ?? 'Unlimited'}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Planning, Ongoing, On Hold</div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Team Members Quota</div>
          <div className="font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-white mt-1">
            {usage.activeUsers} / {current?.max_users ?? 'Unlimited'}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Active company seats</div>
        </div>
      </div>

      {/* Checkout Options */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">Upgrade / Downgrade Plan</h2>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
              <option value="GCash/Maya">GCash / Maya</option>
              <option value="Bank Transfer">BPI / BDO Bank Transfer</option>
              <option value="Credit/Debit Card">Credit / Debit Card</option>
            </select>
            <input
              type="text"
              value={referenceNo}
              onChange={(e) => setReferenceNo(e.target.value)}
              placeholder="Optional payment ref #"
              className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {plans.map((p: any) => {
            const isCurrent = current?.plan_slug === p.slug && current?.effectiveStatus === 'active';
            return (
              <div key={p.id} className={`border rounded-xl p-5 flex flex-col justify-between ${isCurrent ? 'border-blue-900 dark:border-blue-500 bg-blue-50/40 dark:bg-blue-950/30' : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'}`}>
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">{p.name}</div>
                  <div className="font-mono tabular-nums text-2xl font-bold text-blue-900 dark:text-blue-400 mt-1">
                    {formatPHP(p.price_php)}<span className="text-xs font-sans font-normal text-slate-500 dark:text-slate-400">/month</span>
                  </div>
                  <ul className="mt-4 space-y-2 text-xs text-slate-700 dark:text-slate-300">
                    {p.features.map((f: string) => (
                      <li key={f} className="flex items-start gap-2">
                        <Check className="w-3.5 h-3.5 text-blue-900 dark:text-blue-400 mt-0.5 shrink-0" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handlePlanChange(p.slug)}
                  className={`mt-5 w-full py-2 text-xs font-semibold rounded-lg transition-colors ${
                    isCurrent
                      ? 'bg-slate-900 dark:bg-slate-700 text-white hover:bg-slate-800 dark:hover:bg-slate-600'
                      : 'bg-blue-900 dark:bg-blue-700 text-white hover:bg-blue-950 dark:hover:bg-blue-600'
                  }`}
                >
                  {isCurrent ? 'Renew Current Plan' : `Activate ${p.name}`}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Billing History & Priority Support */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 font-display text-sm font-bold text-slate-900 dark:text-white">
            Subscription Payment History
          </div>
          {payments.length === 0 ? (
            <div className="p-6 text-xs text-slate-500 dark:text-slate-400">No subscription payments posted yet (Trial active).</div>
          ) : (
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="text-left px-4 py-2.5">Date</th>
                  <th className="text-left px-4 py-2.5">Plan & Method</th>
                  <th className="text-left px-4 py-2.5">Ref #</th>
                  <th className="text-right px-4 py-2.5">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-800 dark:text-slate-200">
                {payments.map((sp: any) => (
                  <tr key={sp.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2.5 font-mono text-slate-600 dark:text-slate-300">{formatDatePH(sp.paid_at)}</td>
                    <td className="px-4 py-2.5">{sp.plan_name} · {sp.payment_method}</td>
                    <td className="px-4 py-2.5 font-mono">{sp.reference_no}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold text-slate-900 dark:text-white">{formatPHP(sp.amount_php)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">Support Requests</h2>
          <form onSubmit={submitTicket} className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                required
                value={ticket.subject}
                onChange={(e) => setTicket({ ...ticket, subject: e.target.value })}
                placeholder="Support subject"
                className="col-span-2 px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
              />
              <select value={ticket.priority} onChange={(e) => setTicket({ ...ticket, priority: e.target.value })} className="px-2.5 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
                <option value="Normal">Normal</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
              </select>
            </div>
            <textarea rows={2} required value={ticket.message} onChange={(e) => setTicket({ ...ticket, message: e.target.value })} placeholder="Describe your request..." className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-700 hover:bg-slate-800 dark:hover:bg-blue-600 rounded-lg transition-colors">Submit Support Ticket</button>
          </form>

          {supportList.length > 0 && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800 pt-2">
              {supportList.map((sr) => (
                <div key={sr.id} className="py-2.5 text-xs">
                  <div className="flex justify-between font-semibold text-slate-900 dark:text-white">
                    <span>{sr.subject}</span>
                    <span className={statusTextClass(sr.status)}>{sr.status}</span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 mt-0.5">{sr.message}</p>
                  {sr.admin_reply && <p className="text-blue-900 dark:text-blue-400 mt-1 font-medium">Admin Reply: {sr.admin_reply}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
