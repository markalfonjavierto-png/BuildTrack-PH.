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
import { ArrowRight, FileSpreadsheet, FolderPlus, Receipt } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { formatDatePH, formatDateTimeManila, formatPHP, statusTextClass } from '../lib/format.ts';
import { useTheme } from '../lib/theme.tsx';
import type { DashboardActivity, DashboardQuickAction, NavSection } from '../types.ts';

interface DashboardViewProps {
  onNavigate: (section: NavSection) => void;
  onQuickAction: (action: DashboardQuickAction) => void;
  permissions?: {
    canCreateProject: boolean;
    canLogExpense: boolean;
    canCreateInvoice: boolean;
  };
}

type ActivityFilter = 'all' | 'projects' | 'billing' | 'expenses' | 'team';

export const DashboardView: React.FC<DashboardViewProps> = ({
  onNavigate,
  onQuickAction,
  permissions = { canCreateProject: true, canLogExpense: true, canCreateInvoice: true },
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>('all');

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
            <div key={i} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 h-24 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/70 rounded-xl p-5 text-sm text-red-700 dark:text-red-300">
        {error || 'Unable to display dashboard figures.'}
      </div>
    );
  }

  const {
    kpis,
    monthlyChart,
    projectPerformance,
    recentTransactions,
    upcomingDeadlines,
    recentActivities = [],
  } = data;

  const filteredActivities: DashboardActivity[] = (recentActivities as DashboardActivity[]).filter(
    (act) => activityFilter === 'all' || act.category === activityFilter
  );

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
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">Executive Financial Overview</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">Live project performance, collections, receivables, and operating margins in PHP (₱).</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('quotations')}
            className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            New Quotation
          </button>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 dark:bg-blue-700 hover:bg-blue-950 dark:hover:bg-blue-600 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Financial Reports
          </button>
        </div>
      </div>

      {/* Quick Actions */}
      <section aria-label="Quick Actions" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">Quick Actions</h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">Jump directly to create a record</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800">
          <button
            type="button"
            disabled={!permissions.canCreateProject}
            onClick={() => onQuickAction('create_project')}
            title={permissions.canCreateProject ? 'Open Create New Project modal' : 'Requires project management permission'}
            className="group text-left px-5 py-4 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-900 dark:text-blue-300 flex items-center justify-center shrink-0">
                <FolderPlus className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 group-hover:text-blue-900 dark:group-hover:text-blue-400 transition-colors">
                  Create New Project
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  Set up client, contract amount, and timeline
                </div>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-blue-900 dark:group-hover:text-blue-400 group-hover:translate-x-0.5 transition-all shrink-0" />
          </button>

          <button
            type="button"
            disabled={!permissions.canLogExpense}
            onClick={() => onQuickAction('log_expense')}
            title={permissions.canLogExpense ? 'Open Log Expense modal' : 'Requires expense management permission'}
            className="group text-left px-5 py-4 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                <Receipt className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 group-hover:text-blue-900 dark:group-hover:text-blue-400 transition-colors">
                  Log Expense
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  Record materials, labor, and attach receipts
                </div>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-blue-900 dark:group-hover:text-blue-400 group-hover:translate-x-0.5 transition-all shrink-0" />
          </button>

          <button
            type="button"
            disabled={!permissions.canCreateInvoice}
            onClick={() => onQuickAction('create_invoice')}
            title={permissions.canCreateInvoice ? 'Open Create Invoice modal' : 'Requires billing permission'}
            className="group text-left px-5 py-4 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 group-hover:text-blue-900 dark:group-hover:text-blue-400 transition-colors">
                  Create Invoice
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  Generate progress, partial, or final billing
                </div>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-blue-900 dark:group-hover:text-blue-400 group-hover:translate-x-0.5 transition-all shrink-0" />
          </button>
        </div>
      </section>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {kpiCards.map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={() => onNavigate(card.nav)}
            className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-900/40 dark:hover:border-blue-500/50 rounded-xl p-5 transition-colors"
          >
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{card.label}</div>
            <div className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1.5">
              {card.value}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">{card.sub}</div>
          </button>
        ))}
      </div>

      {/* Interactive Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">Monthly Collections vs. Expenses</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Cash collected compared to recorded project disbursements</p>
            </div>
          </div>
          {monthlyChart.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
              Record invoices, payments, or expenses to see monthly cash flow trends.
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#334155' : '#E2E8F0'} />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: isDark ? '#94A3B8' : '#475569' }} />
                  <YAxis tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#475569' }} tickFormatter={(v) => `₱${(v / 1000).toFixed(0)}k`} />
                  <Tooltip
                    formatter={(value: any) => formatPHP(Number(value))}
                    contentStyle={{
                      borderRadius: '8px',
                      borderColor: isDark ? '#334155' : '#E2E8F0',
                      backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                      color: isDark ? '#F1F5F9' : '#0F172A',
                      fontSize: '12px',
                    }}
                    itemStyle={{ color: isDark ? '#E2E8F0' : '#0F172A' }}
                    labelStyle={{ color: isDark ? '#F8FAFC' : '#0F172A', fontWeight: 600 }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', color: isDark ? '#CBD5E1' : '#334155' }} />
                  <Bar dataKey="collections" name="Collections" fill={isDark ? '#3B82F6' : '#1E3A8A'} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expenses" name="Expenses" fill={isDark ? '#F59E0B' : '#D97706'} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="mb-4">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">Project Performance</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Physical completion vs. cost-to-contract utilization</p>
          </div>
          {projectPerformance.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
              No projects registered yet.
            </div>
          ) : (
            <div className="space-y-4 max-h-64 overflow-y-auto pr-1">
              {projectPerformance.map((proj: any) => (
                <div key={proj.id} className="pb-3 border-b border-slate-100 dark:border-slate-800 last:border-b-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">{proj.ref} · {proj.title}</span>
                    <span className={`text-xs shrink-0 ${statusTextClass(proj.status)}`}>{proj.status}</span>
                  </div>
                  <div className="mt-2 flex items-center gap-3">
                    <div className="flex-1 h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-900 dark:bg-blue-500 rounded-full"
                        style={{ width: `${Math.min(100, Math.max(0, proj.completionPct))}%` }}
                      />
                    </div>
                    <span className="font-mono tabular-nums text-xs font-semibold text-slate-700 dark:text-slate-300 w-10 text-right">
                      {proj.completionPct}%
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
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
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">Recent Transactions</h2>
            <button
              type="button"
              onClick={() => onNavigate('payments')}
              className="text-xs font-semibold text-blue-900 dark:text-blue-400 hover:underline"
            >
              View Ledger
            </button>
          </div>
          {recentTransactions.length === 0 ? (
            <div className="p-6 text-sm text-slate-500 dark:text-slate-400">No payments or expenses recorded yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="text-left font-semibold px-4 py-2.5">Ref / Type</th>
                    <th className="text-left font-semibold px-4 py-2.5">Party / Project</th>
                    <th className="text-left font-semibold px-4 py-2.5">Date</th>
                    <th className="text-right font-semibold px-4 py-2.5">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {recentTransactions.map((tx: any) => (
                    <tr key={tx.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-2.5">
                        <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">{tx.ref}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">{tx.type}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="text-slate-900 dark:text-slate-100 font-medium truncate max-w-[200px]">{tx.party}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[200px]">{tx.project}</div>
                      </td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {formatDatePH(tx.date)}
                      </td>
                      <td className={`px-4 py-2.5 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                        tx.direction === 'in' ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-900 dark:text-slate-100'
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

        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">Upcoming Deadlines</h2>
            <button
              type="button"
              onClick={() => onNavigate('progress')}
              className="text-xs font-semibold text-blue-900 dark:text-blue-400 hover:underline"
            >
              View Schedule
            </button>
          </div>
          {upcomingDeadlines.length === 0 ? (
            <div className="p-6 text-sm text-slate-500 dark:text-slate-400">No upcoming project targets or open invoice due dates.</div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {upcomingDeadlines.map((d: any) => (
                <div key={d.id} className="px-5 py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{d.title}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {d.kind} · <span className="font-mono">{d.ref}</span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono tabular-nums text-xs font-semibold text-slate-900 dark:text-slate-100">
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

      {/* Recent Activities Team Accountability Feed */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">Recent Activities</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Team accountability feed covering project creation, quotations, invoices, expenses, and site updates
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {([
                ['all', 'All'],
                ['projects', 'Projects'],
                ['billing', 'Billing'],
                ['expenses', 'Expenses'],
                ['team', 'Team'],
              ] as [ActivityFilter, string][]).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActivityFilter(key)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    activityFilter === key
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="text-xs font-semibold text-blue-900 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
            >
              Audit Logs
            </button>
          </div>
        </div>

        {filteredActivities.length === 0 ? (
          <div className="p-6 flex flex-wrap items-center justify-between gap-4">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {activityFilter === 'all'
                ? 'No team activities logged yet. Actions such as creating projects, generating invoices, and logging expenses will appear here.'
                : `No recent ${activityFilter} activities recorded yet.`}
            </p>
            {activityFilter !== 'all' ? (
              <button
                type="button"
                onClick={() => setActivityFilter('all')}
                className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Show All Activities
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('projects')}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 dark:bg-blue-700 hover:bg-blue-950 dark:hover:bg-blue-600 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Create Project
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredActivities.slice(0, 10).map((act) => (
              <div
                key={act.id}
                className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-sm text-slate-900 dark:text-slate-100 truncate">
                    <span className="font-semibold">{act.title}</span>
                    {act.details && (
                      <span className="text-slate-600 dark:text-slate-400 font-normal"> · {act.details}</span>
                    )}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-medium text-slate-700 dark:text-slate-300">{act.actorName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{act.entityLabel}</span>
                    {act.actorEmail && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{act.actorEmail}</span>
                      </>
                    )}
                  </div>
                </div>
                <div className="shrink-0 flex items-center gap-4">
                  <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {formatDateTimeManila(act.createdAt)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate(act.section)}
                    className="px-2.5 py-1 text-xs font-semibold text-blue-900 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60 rounded-md transition-colors whitespace-nowrap shrink-0"
                  >
                    Open
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
