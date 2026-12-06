import { Router } from 'express';
import * as XLSX from 'xlsx';
import { db } from './db.ts';
import { requireAuth, requirePermission, type AuthedRequest } from './middleware.ts';
import { formatPhpPdf, formatDateDDMMYYYY, streamTableReportPdf } from './pdf-generator.ts';

export const reportsRouter = Router();

interface ReportPayload {
  title: string;
  subtitle: string;
  columns: { key: string; label: string; align?: 'left' | 'right' }[];
  rows: Record<string, any>[];
  summaryPairs: { label: string; value: string }[];
  filename: string;
}

function buildReport(companyId: number, type: string): ReportPayload | null {
  const projects = db.prepare(`
    SELECT p.*, c.name as client_name
    FROM projects p LEFT JOIN clients c ON c.id = p.client_id
    WHERE p.company_id = ? ORDER BY p.id DESC
  `).all(companyId) as any[];
  const clients = db.prepare('SELECT * FROM clients WHERE company_id = ? ORDER BY name ASC').all(companyId) as any[];
  const invoices = db.prepare(`
    SELECT i.*, c.name as client_name, p.project_ref, p.title as project_title
    FROM invoices i
    LEFT JOIN clients c ON c.id = i.client_id
    LEFT JOIN projects p ON p.id = i.project_id
    WHERE i.company_id = ? ORDER BY i.issue_date DESC
  `).all(companyId) as any[];
  const payments = db.prepare(`
    SELECT pay.*, i.invoice_no, c.name as client_name, p.project_ref
    FROM payments pay
    LEFT JOIN invoices i ON i.id = pay.invoice_id
    LEFT JOIN clients c ON c.id = pay.client_id
    LEFT JOIN projects p ON p.id = pay.project_id
    WHERE pay.company_id = ? ORDER BY pay.payment_date DESC
  `).all(companyId) as any[];
  const expenses = db.prepare(`
    SELECT e.*, p.project_ref, p.title as project_title
    FROM expenses e LEFT JOIN projects p ON p.id = e.project_id
    WHERE e.company_id = ? ORDER BY e.expense_date DESC
  `).all(companyId) as any[];

  switch (type) {
    case 'project-financial': {
      const rows = projects.map((p) => {
        const billed = invoices.filter((i) => i.project_id === p.id).reduce((s, i) => s + Number(i.total_amount), 0);
        const collected = payments.filter((pay) => pay.project_id === p.id).reduce((s, pay) => s + Number(pay.amount), 0);
        const exp = expenses.filter((e) => e.project_id === p.id).reduce((s, e) => s + Number(e.amount), 0);
        const profit = Number(p.contract_amount) - exp;
        return {
          ref: p.project_ref,
          title: p.title,
          client: p.client_name || '-',
          status: p.status,
          contract: formatPhpPdf(p.contract_amount),
          billed: formatPhpPdf(billed),
          collected: formatPhpPdf(collected),
          expenses: formatPhpPdf(exp),
          est_profit: formatPhpPdf(profit),
        };
      });
      const totalContract = projects.reduce((s, p) => s + Number(p.contract_amount), 0);
      const totalExp = expenses.reduce((s, e) => s + Number(e.amount), 0);
      const totalCol = payments.reduce((s, p) => s + Number(p.amount), 0);
      return {
        title: 'Project Financial Report',
        subtitle: 'Per-Project Contract, Billing & Profitability',
        filename: 'BuildTrack-Project-Financial-Report',
        columns: [
          { key: 'ref', label: 'Ref' },
          { key: 'title', label: 'Project' },
          { key: 'status', label: 'Status' },
          { key: 'contract', label: 'Contract Value', align: 'right' },
          { key: 'collected', label: 'Collected', align: 'right' },
          { key: 'expenses', label: 'Expenses', align: 'right' },
          { key: 'est_profit', label: 'Est. Profit', align: 'right' },
        ],
        rows,
        summaryPairs: [
          { label: 'Total Contract Value', value: formatPhpPdf(totalContract) },
          { label: 'Total Collected', value: formatPhpPdf(totalCol) },
          { label: 'Total Expenses', value: formatPhpPdf(totalExp) },
          { label: 'Net Est. Profit', value: formatPhpPdf(totalContract - totalExp) },
        ],
      };
    }

    case 'monthly-income': {
      const map = new Map<string, { month: string; billed: number; collected: number; expenses: number }>();
      for (const inv of invoices) {
        const m = String(inv.issue_date).slice(0, 7);
        const cur = map.get(m) || { month: m, billed: 0, collected: 0, expenses: 0 };
        cur.billed += Number(inv.total_amount);
        map.set(m, cur);
      }
      for (const p of payments) {
        const m = String(p.payment_date).slice(0, 7);
        const cur = map.get(m) || { month: m, billed: 0, collected: 0, expenses: 0 };
        cur.collected += Number(p.amount);
        map.set(m, cur);
      }
      for (const e of expenses) {
        const m = String(e.expense_date).slice(0, 7);
        const cur = map.get(m) || { month: m, billed: 0, collected: 0, expenses: 0 };
        cur.expenses += Number(e.amount);
        map.set(m, cur);
      }
      const sorted = Array.from(map.values()).sort((a, b) => b.month.localeCompare(a.month));
      return {
        title: 'Monthly Income Report',
        subtitle: 'Collections vs. Operating Expenses by Month',
        filename: 'BuildTrack-Monthly-Income-Report',
        columns: [
          { key: 'month', label: 'Month (YYYY-MM)' },
          { key: 'billed', label: 'Total Billed', align: 'right' },
          { key: 'collected', label: 'Cash Collected', align: 'right' },
          { key: 'expenses', label: 'Expenses', align: 'right' },
          { key: 'net_cash', label: 'Net Cash Flow', align: 'right' },
        ],
        rows: sorted.map((m) => ({
          month: m.month,
          billed: formatPhpPdf(m.billed),
          collected: formatPhpPdf(m.collected),
          expenses: formatPhpPdf(m.expenses),
          net_cash: formatPhpPdf(m.collected - m.expenses),
        })),
        summaryPairs: [
          { label: 'Total Collected', value: formatPhpPdf(sorted.reduce((s, x) => s + x.collected, 0)) },
          { label: 'Total Expenses', value: formatPhpPdf(sorted.reduce((s, x) => s + x.expenses, 0)) },
        ],
      };
    }

    case 'expenses': {
      const total = expenses.reduce((s, e) => s + Number(e.amount), 0);
      return {
        title: 'Expense Report',
        subtitle: 'Itemized Project Costs & Materials Ledger',
        filename: 'BuildTrack-Expense-Report',
        columns: [
          { key: 'ref', label: 'Ref' },
          { key: 'date', label: 'Date' },
          { key: 'project', label: 'Project' },
          { key: 'category', label: 'Category' },
          { key: 'description', label: 'Description' },
          { key: 'amount', label: 'Amount', align: 'right' },
        ],
        rows: expenses.map((e) => ({
          ref: e.expense_ref,
          date: formatDateDDMMYYYY(e.expense_date),
          project: e.project_ref || '-',
          category: e.category_name,
          description: e.description,
          amount: formatPhpPdf(e.amount),
        })),
        summaryPairs: [
          { label: 'Total Records', value: String(expenses.length) },
          { label: 'Total Expenses', value: formatPhpPdf(total) },
        ],
      };
    }

    case 'outstanding-receivables': {
      const open = invoices.filter((i) => Number(i.total_amount) > Number(i.amount_paid));
      const totalBal = open.reduce((s, i) => s + Math.max(0, Number(i.total_amount) - Number(i.amount_paid)), 0);
      return {
        title: 'Outstanding Receivables',
        subtitle: 'Unpaid, Partially Paid & Overdue Invoices',
        filename: 'BuildTrack-Outstanding-Receivables',
        columns: [
          { key: 'invoice_no', label: 'Invoice #' },
          { key: 'client', label: 'Client' },
          { key: 'due_date', label: 'Due Date' },
          { key: 'status', label: 'Status' },
          { key: 'total', label: 'Total Billed', align: 'right' },
          { key: 'paid', label: 'Paid', align: 'right' },
          { key: 'balance', label: 'Balance Due', align: 'right' },
        ],
        rows: open.map((i) => ({
          invoice_no: i.invoice_no,
          client: i.client_name || '-',
          due_date: formatDateDDMMYYYY(i.due_date),
          status: i.status,
          total: formatPhpPdf(i.total_amount),
          paid: formatPhpPdf(i.amount_paid),
          balance: formatPhpPdf(Math.max(0, Number(i.total_amount) - Number(i.amount_paid))),
        })),
        summaryPairs: [
          { label: 'Open Invoices', value: String(open.length) },
          { label: 'Total Receivables', value: formatPhpPdf(totalBal) },
        ],
      };
    }

    case 'client-statements': {
      const rows = clients.map((c) => {
        const cInvs = invoices.filter((i) => i.client_id === c.id);
        const billed = cInvs.reduce((s, i) => s + Number(i.total_amount), 0);
        const paid = cInvs.reduce((s, i) => s + Number(i.amount_paid), 0);
        return {
          client: c.name,
          company: c.company_name || '-',
          projects: String(projects.filter((p) => p.client_id === c.id).length),
          billed: formatPhpPdf(billed),
          paid: formatPhpPdf(paid),
          balance: formatPhpPdf(Math.max(0, billed - paid)),
        };
      });
      return {
        title: 'Client Account Statements',
        subtitle: 'Summary of Client Contracts, Billings & Balances',
        filename: 'BuildTrack-Client-Account-Statements',
        columns: [
          { key: 'client', label: 'Client Name' },
          { key: 'company', label: 'Organization' },
          { key: 'projects', label: 'Projects', align: 'right' },
          { key: 'billed', label: 'Total Billed', align: 'right' },
          { key: 'paid', label: 'Total Paid', align: 'right' },
          { key: 'balance', label: 'Balance Due', align: 'right' },
        ],
        rows,
        summaryPairs: [{ label: 'Total Clients', value: String(clients.length) }],
      };
    }

    case 'billing-summary': {
      return {
        title: 'Billing Summary Report',
        subtitle: 'Down Payments, Progress Billings & Retentions',
        filename: 'BuildTrack-Billing-Summary',
        columns: [
          { key: 'invoice_no', label: 'Invoice #' },
          { key: 'type', label: 'Billing Type' },
          { key: 'project', label: 'Project' },
          { key: 'issue_date', label: 'Issue Date' },
          { key: 'retention', label: 'Retention', align: 'right' },
          { key: 'total', label: 'Net Payable', align: 'right' },
          { key: 'status', label: 'Status' },
        ],
        rows: invoices.map((i) => ({
          invoice_no: i.invoice_no,
          type: `${i.billing_type} (${i.progress_pct}%)`,
          project: i.project_ref || '-',
          issue_date: formatDateDDMMYYYY(i.issue_date),
          retention: formatPhpPdf(i.retention_amount),
          total: formatPhpPdf(i.total_amount),
          status: i.status,
        })),
        summaryPairs: [
          { label: 'Total Invoices', value: String(invoices.length) },
          { label: 'Total Billed', value: formatPhpPdf(invoices.reduce((s, i) => s + Number(i.total_amount), 0)) },
        ],
      };
    }

    case 'payment-history': {
      return {
        title: 'Payment History Report',
        subtitle: 'Verified Client Collections Ledger',
        filename: 'BuildTrack-Payment-History',
        columns: [
          { key: 'payment_no', label: 'Receipt #' },
          { key: 'date', label: 'Date' },
          { key: 'client', label: 'Client' },
          { key: 'invoice_no', label: 'Invoice #' },
          { key: 'method', label: 'Method' },
          { key: 'reference', label: 'Reference' },
          { key: 'amount', label: 'Amount', align: 'right' },
        ],
        rows: payments.map((p) => ({
          payment_no: p.payment_no,
          date: formatDateDDMMYYYY(p.payment_date),
          client: p.client_name || '-',
          invoice_no: p.invoice_no || '-',
          method: p.payment_method,
          reference: p.reference_no || '-',
          amount: formatPhpPdf(p.amount),
        })),
        summaryPairs: [
          { label: 'Total Payments', value: String(payments.length) },
          { label: 'Total Collected', value: formatPhpPdf(payments.reduce((s, p) => s + Number(p.amount), 0)) },
        ],
      };
    }

    case 'accomplishment': {
      return {
        title: 'Project Accomplishment Summary',
        subtitle: 'Completion Rates, Schedules & Managers',
        filename: 'BuildTrack-Accomplishment-Summary',
        columns: [
          { key: 'ref', label: 'Ref' },
          { key: 'title', label: 'Project' },
          { key: 'manager', label: 'Project Manager' },
          { key: 'start', label: 'Start Date' },
          { key: 'target', label: 'Target Completion' },
          { key: 'pct', label: 'Completion', align: 'right' },
          { key: 'status', label: 'Status' },
        ],
        rows: projects.map((p) => ({
          ref: p.project_ref,
          title: p.title,
          manager: p.project_manager_name || '-',
          start: formatDateDDMMYYYY(p.start_date),
          target: formatDateDDMMYYYY(p.target_completion_date),
          pct: `${p.completion_pct}%`,
          status: p.status,
        })),
        summaryPairs: [{ label: 'Total Projects', value: String(projects.length) }],
      };
    }

    case 'profit-loss': {
      const totalRevenueCollected = payments.reduce((s, p) => s + Number(p.amount), 0);
      const totalBilled = invoices.reduce((s, i) => s + Number(i.total_amount), 0);
      const byCategory = new Map<string, number>();
      for (const e of expenses) {
        byCategory.set(e.category_name, (byCategory.get(e.category_name) || 0) + Number(e.amount));
      }
      const totalExp = expenses.reduce((s, e) => s + Number(e.amount), 0);
      const rows = [
        { line_item: 'Gross Billed Revenue (Invoices)', category: 'Revenue', amount: formatPhpPdf(totalBilled) },
        { line_item: 'Cash Collected (Payments)', category: 'Cash Inflow', amount: formatPhpPdf(totalRevenueCollected) },
        ...Array.from(byCategory.entries()).map(([cat, amt]) => ({
          line_item: cat,
          category: 'Operating Expense',
          amount: `- ${formatPhpPdf(amt)}`,
        })),
        { line_item: 'Net Operating Income (Cash Basis)', category: 'Summary', amount: formatPhpPdf(totalRevenueCollected - totalExp) },
        { line_item: 'Net Operating Income (Accrual / Billed Basis)', category: 'Summary', amount: formatPhpPdf(totalBilled - totalExp) },
      ];
      return {
        title: 'Profit and Loss Summary',
        subtitle: 'Revenue vs. Construction & Overhead Expenses',
        filename: 'BuildTrack-Profit-and-Loss',
        columns: [
          { key: 'line_item', label: 'Line Item' },
          { key: 'category', label: 'Classification' },
          { key: 'amount', label: 'Amount (PHP)', align: 'right' },
        ],
        rows,
        summaryPairs: [
          { label: 'Collected Revenue', value: formatPhpPdf(totalRevenueCollected) },
          { label: 'Total Expenses', value: formatPhpPdf(totalExp) },
          { label: 'Cash Net Profit', value: formatPhpPdf(totalRevenueCollected - totalExp) },
        ],
      };
    }

    default:
      return null;
  }
}

reportsRouter.get('/reports/:type', requireAuth, requirePermission('reports.view'), (req: AuthedRequest, res) => {
  const report = buildReport(req.auth!.companyId!, String(req.params.type));
  if (!report) return res.status(404).json({ error: 'Unknown report type' });
  res.json(report);
});

reportsRouter.get('/reports/:type/pdf', requireAuth, requirePermission('reports.view'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const report = buildReport(cid, String(req.params.type));
  if (!report) return res.status(404).json({ error: 'Unknown report type' });
  const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(cid) as any;
  streamTableReportPdf(res, { company, ...report });
});

reportsRouter.get('/reports/:type/xlsx', requireAuth, requirePermission('reports.view'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const report = buildReport(cid, String(req.params.type));
  if (!report) return res.status(404).json({ error: 'Unknown report type' });

  const sheetData = [
    report.columns.map((c) => c.label),
    ...report.rows.map((r) => report.columns.map((c) => r[c.key] ?? '')),
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(sheetData);
  XLSX.utils.book_append_sheet(wb, ws, 'Report');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${report.filename}.xlsx"`);
  res.send(buf);
});
