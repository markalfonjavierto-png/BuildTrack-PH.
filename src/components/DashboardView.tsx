import React, { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import { apiRequest } from '../lib/api.ts';
import { formatDatePH, formatPHP, statusTextClass } from '../lib/format.ts';
import type { NavSection } from '../types.ts';

interface DashboardViewProps {
  onNavigate: (section: NavSection) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ onNavigate }) => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    apiRequest('/api/dashboard')
      .then(setData)
      .catch((err) => setError(err.message || 'Failed to load dashboard'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="bg-white border border-slate-200 rounded-xl p-5 h-24 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-xl p-5 text-sm text-red-700">
        {error || 'Unable to display dashboard figures.'}
      </div>
    );
  }

  const { kpis, monthlyChart, projectPerformance, recentTransactions, upcomingDeadlines } = data;

  const kpiCards = [
    { label: 'Active Projects', value: String(kpis.activeProjectsCount), sub: `${kpis.completedProjectsCount} completed`, nav: 'projects' as NavSection },
    { label: 'Total Contract Value', value: formatPHP(kpis.totalContractValue), sub: 'Active & completed contracts', nav: 'projects' as NavSection },
    { label: 'Collected Payments', value: formatPHP(kpis.totalCollected), sub: `Total billed ${formatPHP(kpis.totalBilled)}`, nav: 'payments' as NavSection },
    { label: 'Outstanding Receivables', value: formatPHP(kpis.outstandingReceivables), sub: 'Open & overdue invoices', nav: 'invoices' as NavSection },
    { label: 'Total Project Expenses', value: formatPHP(kpis.totalExpenses), sub: 'Materials, labor & overhead', nav: 'expenses' as NavSection },
    { label: 'Estimated Project Profit', value: formatPHP(kpis.estimatedProfit), sub: 'Contract value less expenses', nav: 'reports' as NavSection },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Executive Financial Overview</h1>
          <p className="text-sm text-slate-500 mt-0.5">Live project performance, collections, receivables, and operating margins in PHP (₱).</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('quotations')}
            className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            New Quotation
          </button>
          <button
            type="button"
            onClick={() => onNavigate('invoices')}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg transition-colors whitespace-nowrap"
          >
            Create Progress Billing
          </button>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {kpiCards.map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={() => onNavigate(card.nav)}
            className="text-left bg-white border border-slate-200 hover:border-blue-900/40 rounded-xl p-5 transition-colors"
          >
            <div className="text-xs font-medium text-slate-500">{card.label}</div>
            <div className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-slate-900 mt-1.5">
              {card.value}
            </div>
            <div className="text-xs text-slate-500 mt-1">{card.sub}</div>
          </button>
        ))}
      </div>

      {/* Interactive Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">Monthly Collections vs. Expenses</h2>
              <p className="text-xs text-slate-500">Cash collected compared to recorded project disbursements</p>
            </div>
          </div>
          {monthlyChart.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-slate-500">
              Record invoices, payments, or expenses to see monthly cash flow trends.
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#475569' }} tickFormatter={(v) => `₱${(v / 1000).toFixed(0)}k`} />
                  <Tooltip
                    formatter={(value: any) => formatPHP(Number(value))}
                    contentStyle={{ borderRadius: '8px', borderColor: '#E2E8F0', fontSize: '12px' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="collections" name="Collections" fill="#1E3A8A" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expenses" name="Expenses" fill="#D97706" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          <div className="mb-4">
            <h2 className="font-display text-base font-bold text-slate-900">Project Performance</h2>
            <p className="text-xs text-slate-500">Physical completion vs. cost-to-contract utilization</p>
          </div>
          {projectPerformance.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-slate-500">
              No projects registered yet.
            </div>
          ) : (
            <div className="space-y-4 max-h-64 overflow-y-auto pr-1">
              {projectPerformance.map((proj: any) => (
                <div key={proj.id} className="pb-3 border-b border-slate-100 last:border-b-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="font-semibold text-slate-900 truncate">{proj.ref} · {proj.title}</span>
                    <span className={`text-xs shrink-0 ${statusTextClass(proj.status)}`}>{proj.status}</span>
                  </div>
                  <div className="mt-2 flex items-center gap-3">
                    <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-900 rounded-full"
                        style={{ width: `${Math.min(100, Math.max(0, proj.completionPct))}%` }}
                      />
                    </div>
                    <span className="font-mono tabular-nums text-xs font-semibold text-slate-700 w-10 text-right">
                      {proj.completionPct}%
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500 font-mono tabular-nums">
                    <span>Collected: {formatPHP(proj.collected)}</span>
                    <span>Expenses: {formatPHP(proj.expenses)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Transactions & Upcoming Deadlines */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-slate-900">Recent Transactions</h2>
            <button
              type="button"
              onClick={() => onNavigate('payments')}
              className="text-xs font-semibold text-blue-900 hover:underline"
            >
              View Ledger
            </button>
          </div>
          {recentTransactions.length === 0 ? (
            <div className="p-6 text-sm text-slate-500">No payments or expenses recorded yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="text-left font-semibold px-4 py-2.5">Ref / Type</th>
                    <th className="text-left font-semibold px-4 py-2.5">Party / Project</th>
                    <th className="text-left font-semibold px-4 py-2.5">Date</th>
                    <th className="text-right font-semibold px-4 py-2.5">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentTransactions.map((tx: any) => (
                    <tr key={tx.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5">
                        <div className="font-mono text-xs font-semibold text-slate-900">{tx.ref}</div>
                        <div className="text-xs text-slate-500">{tx.type}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="text-slate-900 font-medium truncate max-w-[200px]">{tx.party}</div>
                        <div className="text-xs text-slate-500 truncate max-w-[200px]">{tx.project}</div>
                      </td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                        {formatDatePH(tx.date)}
                      </td>
                      <td className={`px-4 py-2.5 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                        tx.direction === 'in' ? 'text-emerald-700' : 'text-slate-900'
                      }`}>
                        {tx.direction === 'in' ? '+' : '-'}{formatPHP(tx.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-slate-900">Upcoming Deadlines</h2>
            <button
              type="button"
              onClick={() => onNavigate('progress')}
              className="text-xs font-semibold text-blue-900 hover:underline"
            >
              View Schedule
            </button>
          </div>
          {upcomingDeadlines.length === 0 ? (
            <div className="p-6 text-sm text-slate-500">No upcoming project targets or open invoice due dates.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {upcomingDeadlines.map((d: any) => (
                <div key={d.id} className="px-5 py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">{d.title}</div>
                    <div className="text-xs text-slate-500">
                      {d.kind} · <span className="font-mono">{d.ref}</span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono tabular-nums text-xs font-semibold text-slate-900">
                      {formatDatePH(d.dueDate)}
                    </div>
                    <div className={`text-xs ${statusTextClass(d.status)}`}>{d.status}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
