import { Router } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { db, UPLOAD_ROOT } from './db.ts';
import {
  requireAuth,
  requirePermission,
  logAudit,
  getCompanySubscriptionStatus,
  type AuthedRequest,
} from './middleware.ts';
import {
  streamQuotationPdf,
  streamInvoicePdf,
  streamPaymentReceiptPdf,
  streamAccomplishmentPdf,
} from './pdf-generator.ts';

export const businessRouter = Router();

const ALLOWED_EXTS = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.doc', '.docx', '.xls', '.xlsx', '.csv']);
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_ROOT),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = ALLOWED_EXTS.has(ext) ? ext : '.bin';
    cb(null, `${crypto.randomUUID()}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTS.has(ext)) {
      return cb(new Error('Unsupported file type. Allowed: PDF, PNG, JPG, WEBP, DOC, DOCX, XLS, XLSX, CSV.'));
    }
    cb(null, true);
  },
});

function getManilaToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date());
}

function syncOverdueInvoices(companyId: number): void {
  const today = getManilaToday();
  db.prepare(`
    UPDATE invoices
    SET status = 'Overdue', updated_at = datetime('now')
    WHERE company_id = ?
      AND status IN ('Unpaid', 'Partially Paid')
      AND due_date < ?
      AND amount_paid < total_amount
  `).run(companyId, today);
}

function generateNextCode(table: string, column: string, prefix: string, companyId: number): string {
  const year = getManilaToday().slice(0, 4);
  const rows = db.prepare(`SELECT ${column} as code FROM ${table} WHERE company_id = ?`).all(companyId) as { code: string }[];
  let maxSeq = 0;
  for (const r of rows) {
    const match = r.code.match(/(\d+)$/);
    if (match) maxSeq = Math.max(maxSeq, Number(match[1]));
  }
  return `${prefix}-${year}-${String(maxSeq + 1).padStart(3, '0')}`;
}

// =========================
// DASHBOARD
// =========================
businessRouter.get('/dashboard', requireAuth, requirePermission('dashboard.view'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  syncOverdueInvoices(cid);

  const projects = db.prepare(`
    SELECT p.*, c.name as client_name
    FROM projects p
    LEFT JOIN clients c ON c.id = p.client_id
    WHERE p.company_id = ?
  `).all(cid) as any[];

  const invoices = db.prepare('SELECT * FROM invoices WHERE company_id = ?').all(cid) as any[];
  const payments = db.prepare(`
    SELECT pay.*, c.name as client_name, p.title as project_title
    FROM payments pay
    LEFT JOIN clients c ON c.id = pay.client_id
    LEFT JOIN projects p ON p.id = pay.project_id
    WHERE pay.company_id = ?
    ORDER BY pay.payment_date DESC, pay.id DESC
  `).all(cid) as any[];
  const expenses = db.prepare(`
    SELECT e.*, p.title as project_title
    FROM expenses e
    LEFT JOIN projects p ON p.id = e.project_id
    WHERE e.company_id = ?
    ORDER BY e.expense_date DESC, e.id DESC
  `).all(cid) as any[];

  const activeProjects = projects.filter((p) => ['Planning', 'Ongoing', 'On Hold'].includes(p.status));
  const completedProjects = projects.filter((p) => p.status === 'Completed');
  const totalContractValue = projects
    .filter((p) => p.status !== 'Cancelled')
    .reduce((s, p) => s + Number(p.contract_amount || 0), 0);

  const totalCollected = payments.reduce((s, p) => s + Number(p.amount || 0), 0);
  const totalBilled = invoices.reduce((s, i) => s + Number(i.total_amount || 0), 0);
  const outstandingReceivables = invoices.reduce(
    (s, i) => s + Math.max(0, Number(i.total_amount || 0) - Number(i.amount_paid || 0)),
    0
  );
  const totalExpenses = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
  const estimatedProfit = totalContractValue - totalExpenses;

  // Monthly collections vs expenses (grouped by YYYY-MM)
  const monthlyMap = new Map<string, { month: string; collections: number; expenses: number; billed: number }>();
  for (const p of payments) {
    const m = String(p.payment_date || '').slice(0, 7);
    if (!m) continue;
    const cur = monthlyMap.get(m) || { month: m, collections: 0, expenses: 0, billed: 0 };
    cur.collections += Number(p.amount || 0);
    monthlyMap.set(m, cur);
  }
  for (const e of expenses) {
    const m = String(e.expense_date || '').slice(0, 7);
    if (!m) continue;
    const cur = monthlyMap.get(m) || { month: m, collections: 0, expenses: 0, billed: 0 };
    cur.expenses += Number(e.amount || 0);
    monthlyMap.set(m, cur);
  }
  for (const i of invoices) {
    const m = String(i.issue_date || '').slice(0, 7);
    if (!m) continue;
    const cur = monthlyMap.get(m) || { month: m, collections: 0, expenses: 0, billed: 0 };
    cur.billed += Number(i.total_amount || 0);
    monthlyMap.set(m, cur);
  }
  const monthlyChart = Array.from(monthlyMap.values()).sort((a, b) => a.month.localeCompare(b.month));

  // Project performance chart
  const projectPerformance = projects.map((p) => {
    const pExp = expenses.filter((e) => e.project_id === p.id).reduce((s, e) => s + Number(e.amount || 0), 0);
    const pPaid = payments.filter((pay) => pay.project_id === p.id).reduce((s, pay) => s + Number(pay.amount || 0), 0);
    return {
      id: p.id,
      ref: p.project_ref,
      title: p.title,
      status: p.status,
      completionPct: Number(p.completion_pct || 0),
      contractAmount: Number(p.contract_amount || 0),
      collected: pPaid,
      expenses: pExp,
    };
  });

  // Recent transactions (combined payments + expenses)
  const recentTransactions = [
    ...payments.slice(0, 6).map((p) => ({
      id: `pay-${p.id}`,
      type: 'Payment Received',
      ref: p.payment_no,
      party: p.client_name || '-',
      project: p.project_title || '-',
      date: p.payment_date,
      amount: Number(p.amount),
      direction: 'in',
    })),
    ...expenses.slice(0, 6).map((e) => ({
      id: `exp-${e.id}`,
      type: e.category_name,
      ref: e.expense_ref,
      party: e.vendor_name || e.description,
      project: e.project_title || '-',
      date: e.expense_date,
      amount: Number(e.amount),
      direction: 'out',
    })),
  ]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 8);

  // Upcoming deadlines (milestones + invoices + project target dates)
  const upcomingDeadlines = [
    ...activeProjects.map((p) => ({
      id: `proj-${p.id}`,
      kind: 'Project Target',
      title: p.title,
      ref: p.project_ref,
      dueDate: p.target_completion_date,
      status: p.status,
    })),
    ...invoices
      .filter((i) => i.status !== 'Fully Paid')
      .map((i) => ({
        id: `inv-${i.id}`,
        kind: 'Invoice Due',
        title: `${i.billing_type} (${i.invoice_no})`,
        ref: i.invoice_no,
        dueDate: i.due_date,
        status: i.status,
      })),
  ]
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 8);

  const rawAuditRows = db.prepare(`
    SELECT a.id, a.action, a.entity_type, a.entity_id, a.details, a.user_email, a.created_at,
           COALESCE(NULLIF(u.full_name, ''), NULLIF(a.user_email, ''), 'System') as actor_name
    FROM audit_logs a
    LEFT JOIN users u ON u.id = a.user_id
    WHERE a.company_id = ?
      AND a.action NOT IN ('LOGIN', 'GOOGLE_FIREBASE_LOGIN')
    ORDER BY a.id DESC
    LIMIT 20
  `).all(cid) as any[];

  const recentActivities = rawAuditRows.map((row) => {
    const meta = mapAuditActivityMeta(row.action, row.entity_type);
    return {
      id: row.id,
      action: row.action,
      entityType: row.entity_type,
      entityId: row.entity_id,
      category: meta.category,
      title: meta.title,
      entityLabel: meta.entityLabel,
      details: row.details || '',
      actorName: row.actor_name,
      actorEmail: row.user_email || '',
      section: meta.section,
      createdAt: row.created_at,
    };
  });

  const subscription = getCompanySubscriptionStatus(cid);

  res.json({
    kpis: {
      activeProjectsCount: activeProjects.length,
      completedProjectsCount: completedProjects.length,
      totalContractValue,
      totalBilled,
      totalCollected,
      outstandingReceivables,
      totalExpenses,
      estimatedProfit,
    },
    monthlyChart,
    projectPerformance,
    recentTransactions,
    upcomingDeadlines,
    recentActivities,
    subscription,
  });
});

function mapAuditActivityMeta(action: string, entityType: string): {
  title: string;
  entityLabel: string;
  category: 'projects' | 'billing' | 'expenses' | 'team';
  section: string;
} {
  switch (action) {
    case 'CREATE_PROJECT':
      return { title: 'Created project', entityLabel: 'Project', category: 'projects', section: 'projects' };
    case 'UPDATE_PROJECT':
      return { title: 'Updated project', entityLabel: 'Project', category: 'projects', section: 'projects' };
    case 'CREATE_MILESTONE':
      return { title: 'Added project milestone', entityLabel: 'Milestone', category: 'projects', section: 'progress' };
    case 'UPDATE_MILESTONE':
      return { title: 'Updated milestone status', entityLabel: 'Milestone', category: 'projects', section: 'progress' };
    case 'LOG_PROGRESS':
      return { title: 'Logged progress report', entityLabel: 'Progress', category: 'projects', section: 'progress' };
    case 'LOG_ACTIVITY':
      return { title: 'Recorded site activity', entityLabel: 'Site Log', category: 'projects', section: 'progress' };
    case 'UPLOAD_DOCUMENT':
      return { title: 'Uploaded document', entityLabel: 'Document', category: 'projects', section: 'documents' };
    case 'CREATE_CLIENT':
      return { title: 'Registered client', entityLabel: 'Client', category: 'projects', section: 'clients' };
    case 'CREATE_QUOTATION':
      return { title: 'Created quotation', entityLabel: 'Quotation', category: 'billing', section: 'quotations' };
    case 'UPDATE_QUOTATION':
      return { title: 'Updated quotation', entityLabel: 'Quotation', category: 'billing', section: 'quotations' };
    case 'CREATE_INVOICE':
      return { title: 'Generated invoice', entityLabel: 'Invoice', category: 'billing', section: 'invoices' };
    case 'RECORD_PAYMENT':
      return { title: 'Recorded payment', entityLabel: 'Payment', category: 'billing', section: 'payments' };
    case 'CREATE_EXPENSE':
      return { title: 'Logged expense', entityLabel: 'Expense', category: 'expenses', section: 'expenses' };
    case 'UPDATE_EXPENSE':
      return { title: 'Updated expense', entityLabel: 'Expense', category: 'expenses', section: 'expenses' };
    case 'ADD_TEAM_MEMBER':
      return { title: 'Added team member', entityLabel: 'Team', category: 'team', section: 'settings' };
    case 'UPDATE_COMPANY':
      return { title: 'Updated company settings', entityLabel: 'Settings', category: 'team', section: 'settings' };
    case 'CHANGE_SUBSCRIPTION':
      return { title: 'Updated subscription plan', entityLabel: 'Subscription', category: 'team', section: 'subscription' };
    case 'REGISTER_COMPANY':
      return { title: 'Created company workspace', entityLabel: 'Workspace', category: 'team', section: 'settings' };
    case 'SEED_DEMO':
      return { title: 'Initialized workspace', entityLabel: 'Workspace', category: 'team', section: 'dashboard' };
    default:
      return {
        title: action.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase()),
        entityLabel: entityType ? entityType.charAt(0).toUpperCase() + entityType.slice(1) : 'System',
        category: 'team',
        section: 'dashboard',
      };
  }
}

// =========================
// CLIENTS
// =========================
businessRouter.get('/clients', requireAuth, requirePermission('clients.view'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const clients = db.prepare(`
    SELECT c.*,
      (SELECT COUNT(*) FROM projects p WHERE p.client_id = c.id AND p.company_id = c.company_id) as project_count,
      (SELECT COALESCE(SUM(i.total_amount - i.amount_paid), 0) FROM invoices i WHERE i.client_id = c.id AND i.company_id = c.company_id AND i.total_amount > i.amount_paid) as outstanding_balance
    FROM clients c
    WHERE c.company_id = ?
    ORDER BY c.id DESC
  `).all(cid);
  res.json(clients);
});

businessRouter.get('/clients/:id/history', requireAuth, requirePermission('clients.view'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const clientId = Number(req.params.id);
  const client = db.prepare('SELECT * FROM clients WHERE id = ? AND company_id = ?').get(clientId, cid);
  if (!client) return res.status(404).json({ error: 'Client not found' });
  const projects = db.prepare('SELECT * FROM projects WHERE client_id = ? AND company_id = ? ORDER BY id DESC').all(clientId, cid);
  const invoices = db.prepare('SELECT * FROM invoices WHERE client_id = ? AND company_id = ? ORDER BY id DESC').all(clientId, cid);
  const payments = db.prepare('SELECT * FROM payments WHERE client_id = ? AND company_id = ? ORDER BY id DESC').all(clientId, cid);
  res.json({ client, projects, invoices, payments });
});

businessRouter.post('/clients', requireAuth, requirePermission('clients.manage'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const b = req.body || {};
  if (!b.name) return res.status(400).json({ error: 'Client name is required.' });
  const r = db.prepare(`
    INSERT INTO clients (company_id, name, company_name, contact_person, email, phone, address, tin, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    cid, String(b.name).trim(), String(b.company_name || ''), String(b.contact_person || ''),
    String(b.email || ''), String(b.phone || ''), String(b.address || ''), String(b.tin || ''), String(b.notes || '')
  );
  const created = db.prepare('SELECT * FROM clients WHERE id = ?').get(Number(r.lastInsertRowid));
  logAudit({ companyId: cid, userId: req.auth!.userId, userEmail: req.auth!.email, action: 'CREATE_CLIENT', entityType: 'client', entityId: Number(r.lastInsertRowid), details: b.name });
  res.status(201).json(created);
});

businessRouter.put('/clients/:id', requireAuth, requirePermission('clients.manage'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM clients WHERE id = ? AND company_id = ?').get(id, cid) as any;
  if (!existing) return res.status(404).json({ error: 'Client not found' });
  const b = req.body || {};
  db.prepare(`
    UPDATE clients SET name = ?, company_name = ?, contact_person = ?, email = ?, phone = ?, address = ?, tin = ?, notes = ?, updated_at = datetime('now')
    WHERE id = ? AND company_id = ?
  `).run(
    String(b.name || existing.name), String(b.company_name ?? existing.company_name),
    String(b.contact_person ?? existing.contact_person), String(b.email ?? existing.email),
    String(b.phone ?? existing.phone), String(b.address ?? existing.address),
    String(b.tin ?? existing.tin), String(b.notes ?? existing.notes), id, cid
  );
  res.json(db.prepare('SELECT * FROM clients WHERE id = ?').get(id));
});

businessRouter.delete('/clients/:id', requireAuth, requirePermission('clients.manage'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const id = Number(req.params.id);
  const linked = (db.prepare('SELECT COUNT(*) as c FROM projects WHERE client_id = ? AND company_id = ?').get(id, cid) as { c: number }).c;
  if (linked > 0) {
    return res.status(400).json({ error: 'Cannot delete client with existing projects. Archive or remove projects first.' });
  }
  const resDel = db.prepare('DELETE FROM clients WHERE id = ? AND company_id = ?').run(id, cid);
  if (resDel.changes === 0) return res.status(404).json({ error: 'Client not found' });
  res.json({ ok: true });
});

// =========================
// PROJECTS & MILESTONES
// =========================
businessRouter.get('/projects', requireAuth, requirePermission('projects.view'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const projects = db.prepare(`
    SELECT p.*, c.name as client_name,
      (SELECT COALESCE(SUM(e.amount), 0) FROM expenses e WHERE e.project_id = p.id) as total_expenses,
      (SELECT COALESCE(SUM(pay.amount), 0) FROM payments pay WHERE pay.project_id = p.id) as total_collected,
      (SELECT COALESCE(SUM(inv.total_amount), 0) FROM invoices inv WHERE inv.project_id = p.id) as total_billed
    FROM projects p
    LEFT JOIN clients c ON c.id = p.client_id
    WHERE p.company_id = ?
    ORDER BY p.id DESC
  `).all(cid) as any[];

  const allMilestones = db.prepare(`
    SELECT * FROM project_milestones
    WHERE company_id = ?
    ORDER BY COALESCE(NULLIF(start_date, ''), due_date) ASC, due_date ASC, id ASC
  `).all(cid) as any[];
  const msByProject = new Map<number, any[]>();
  for (const ms of allMilestones) {
    const arr = msByProject.get(ms.project_id) || [];
    arr.push(ms);
    msByProject.set(ms.project_id, arr);
  }

  res.json(
    projects.map((p) => ({
      ...p,
      milestones: msByProject.get(p.id) || [],
    }))
  );
});

businessRouter.get('/projects/:id', requireAuth, requirePermission('projects.view'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const id = Number(req.params.id);
  const project = db.prepare(`
    SELECT p.*, c.name as client_name
    FROM projects p LEFT JOIN clients c ON c.id = p.client_id
    WHERE p.id = ? AND p.company_id = ?
  `).get(id, cid);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  const milestones = db.prepare(`
    SELECT * FROM project_milestones
    WHERE project_id = ? AND company_id = ?
    ORDER BY COALESCE(NULLIF(start_date, ''), due_date) ASC, due_date ASC, id ASC
  `).all(id, cid);
  const documents = db.prepare('SELECT * FROM documents WHERE project_id = ? AND company_id = ? ORDER BY id DESC').all(id, cid);
  const expenses = db.prepare('SELECT * FROM expenses WHERE project_id = ? AND company_id = ? ORDER BY expense_date DESC').all(id, cid);
  const invoices = db.prepare('SELECT * FROM invoices WHERE project_id = ? AND company_id = ? ORDER BY issue_date DESC').all(id, cid);
  res.json({ project, milestones, documents, expenses, invoices });
});

businessRouter.post('/projects', requireAuth, requirePermission('projects.manage'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const sub = getCompanySubscriptionStatus(cid);
  if (sub?.effectiveStatus === 'expired') {
    return res.status(403).json({ error: 'Your subscription or 7-day trial has expired. Please renew to create projects.' });
  }

  const b = req.body || {};
  const status = String(b.status || 'Planning');
  const activeStatuses = ['Planning', 'Ongoing', 'On Hold'];
  if (sub?.max_active_projects && activeStatuses.includes(status)) {
    const activeCount = (db.prepare(
      "SELECT COUNT(*) as c FROM projects WHERE company_id = ? AND status IN ('Planning', 'Ongoing', 'On Hold')"
    ).get(cid) as { c: number }).c;
    if (activeCount >= sub.max_active_projects) {
      return res.status(403).json({
        error: `Plan limit reached: your ${sub.plan_name} plan allows up to ${sub.max_active_projects} active projects. Upgrade your plan to add more.`,
      });
    }
  }

  if (!b.title || !b.client_id || !b.start_date || !b.target_completion_date) {
    return res.status(400).json({ error: 'Title, client, start date, and target completion date are required.' });
  }
  const client = db.prepare('SELECT id FROM clients WHERE id = ? AND company_id = ?').get(Number(b.client_id), cid);
  if (!client) return res.status(400).json({ error: 'Invalid client selected.' });

  let dependsOnProjectId: number | null = null;
  if (b.depends_on_project_id) {
    const depProj = db.prepare('SELECT id FROM projects WHERE id = ? AND company_id = ?').get(Number(b.depends_on_project_id), cid) as { id: number } | undefined;
    if (!depProj) return res.status(400).json({ error: 'Invalid predecessor project selected.' });
    dependsOnProjectId = depProj.id;
  }

  const ref = b.project_ref ? String(b.project_ref).trim() : generateNextCode('projects', 'project_ref', 'PRJ', cid);
  const dup = db.prepare('SELECT id FROM projects WHERE company_id = ? AND project_ref = ?').get(cid, ref);
  if (dup) return res.status(409).json({ error: `Project reference ${ref} already exists.` });

  const r = db.prepare(`
    INSERT INTO projects (
      company_id, client_id, project_ref, title, location, description, contract_amount,
      start_date, target_completion_date, project_manager_name, status, completion_pct, depends_on_project_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    cid, Number(b.client_id), ref, String(b.title).trim(), String(b.location || ''),
    String(b.description || ''), Number(b.contract_amount || 0),
    String(b.start_date), String(b.target_completion_date),
    String(b.project_manager_name || req.auth!.fullName),
    status, Number(b.completion_pct || 0), dependsOnProjectId
  );
  const created = db.prepare('SELECT * FROM projects WHERE id = ?').get(Number(r.lastInsertRowid)) as any;
  logAudit({
    companyId: cid,
    userId: req.auth!.userId,
    userEmail: req.auth!.email,
    action: 'CREATE_PROJECT',
    entityType: 'project',
    entityId: Number(r.lastInsertRowid),
    details: `${ref} · ${created.title}`,
  });
  res.status(201).json(created);
});

businessRouter.put('/projects/:id', requireAuth, requirePermission('projects.manage'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM projects WHERE id = ? AND company_id = ?').get(id, cid) as any;
  if (!existing) return res.status(404).json({ error: 'Project not found' });

  const b = req.body || {};
  let dependsOnProjectId: number | null = existing.depends_on_project_id ?? null;
  if (b.depends_on_project_id !== undefined) {
    if (!b.depends_on_project_id) {
      dependsOnProjectId = null;
    } else {
      const depId = Number(b.depends_on_project_id);
      if (depId === id) return res.status(400).json({ error: 'A project cannot depend on itself.' });
      const depProj = db.prepare('SELECT id FROM projects WHERE id = ? AND company_id = ?').get(depId, cid) as { id: number } | undefined;
      if (!depProj) return res.status(400).json({ error: 'Invalid predecessor project selected.' });
      dependsOnProjectId = depProj.id;
    }
  }

  db.prepare(`
    UPDATE projects SET
      client_id = ?, title = ?, location = ?, description = ?, contract_amount = ?,
      start_date = ?, target_completion_date = ?, project_manager_name = ?,
      status = ?, completion_pct = ?, depends_on_project_id = ?, updated_at = datetime('now')
    WHERE id = ? AND company_id = ?
  `).run(
    b.client_id ? Number(b.client_id) : existing.client_id,
    String(b.title || existing.title),
    String(b.location ?? existing.location),
    String(b.description ?? existing.description),
    b.contract_amount !== undefined ? Number(b.contract_amount) : existing.contract_amount,
    String(b.start_date || existing.start_date),
    String(b.target_completion_date || existing.target_completion_date),
    String(b.project_manager_name ?? existing.project_manager_name),
    String(b.status || existing.status),
    b.completion_pct !== undefined ? Number(b.completion_pct) : existing.completion_pct,
    dependsOnProjectId,
    id, cid
  );
  const updatedProject = db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as any;
  logAudit({
    companyId: cid,
    userId: req.auth!.userId,
    userEmail: req.auth!.email,
    action: 'UPDATE_PROJECT',
    entityType: 'project',
    entityId: id,
    details: `${updatedProject.project_ref} · ${updatedProject.status} (${updatedProject.completion_pct}%)`,
  });
  res.json(updatedProject);
});

businessRouter.delete('/projects/:id', requireAuth, requirePermission('projects.manage'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const id = Number(req.params.id);
  const r = db.prepare('DELETE FROM projects WHERE id = ? AND company_id = ?').run(id, cid);
  if (r.changes === 0) return res.status(404).json({ error: 'Project not found' });
  res.json({ ok: true });
});

businessRouter.post('/projects/:id/milestones', requireAuth, requirePermission('progress.manage'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const projectId = Number(req.params.id);
  const proj = db.prepare('SELECT id, start_date FROM projects WHERE id = ? AND company_id = ?').get(projectId, cid) as { id: number; start_date: string } | undefined;
  if (!proj) return res.status(404).json({ error: 'Project not found' });

  const b = req.body || {};
  if (!b.title || !b.due_date) return res.status(400).json({ error: 'Milestone title and due date are required.' });

  let dependsOnId: number | null = null;
  let inferredStart = String(b.start_date || '');
  if (b.depends_on_milestone_id) {
    const depMs = db.prepare('SELECT id, due_date FROM project_milestones WHERE id = ? AND project_id = ? AND company_id = ?')
      .get(Number(b.depends_on_milestone_id), projectId, cid) as { id: number; due_date: string } | undefined;
    if (!depMs) return res.status(400).json({ error: 'Invalid predecessor milestone selected.' });
    dependsOnId = depMs.id;
    if (!inferredStart) inferredStart = depMs.due_date;
  }
  if (!inferredStart) inferredStart = proj.start_date || String(b.due_date);

  const r = db.prepare(`
    INSERT INTO project_milestones (company_id, project_id, title, description, start_date, due_date, weight_pct, status, depends_on_milestone_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    cid, projectId, String(b.title), String(b.description || ''), inferredStart,
    String(b.due_date), Number(b.weight_pct || 0), String(b.status || 'Pending'), dependsOnId
  );
  logAudit({
    companyId: cid,
    userId: req.auth!.userId,
    userEmail: req.auth!.email,
    action: 'CREATE_MILESTONE',
    entityType: 'milestone',
    entityId: Number(r.lastInsertRowid),
    details: String(b.title),
  });
  res.status(201).json(db.prepare('SELECT * FROM project_milestones WHERE id = ?').get(Number(r.lastInsertRowid)));
});

businessRouter.put('/milestones/:id', requireAuth, requirePermission('progress.manage'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const id = Number(req.params.id);
  const ms = db.prepare('SELECT * FROM project_milestones WHERE id = ? AND company_id = ?').get(id, cid) as any;
  if (!ms) return res.status(404).json({ error: 'Milestone not found' });

  const b = req.body || {};
  const status = String(b.status || ms.status);
  const completedAt = status === 'Completed' ? (ms.completed_at || getManilaToday()) : null;
  let dependsOnId: number | null = ms.depends_on_milestone_id ?? null;
  if (b.depends_on_milestone_id !== undefined) {
    if (!b.depends_on_milestone_id) {
      dependsOnId = null;
    } else {
      const depId = Number(b.depends_on_milestone_id);
      if (depId === id) return res.status(400).json({ error: 'A milestone cannot depend on itself.' });
      const depMs = db.prepare('SELECT id FROM project_milestones WHERE id = ? AND project_id = ? AND company_id = ?')
        .get(depId, ms.project_id, cid) as { id: number } | undefined;
      if (!depMs) return res.status(400).json({ error: 'Invalid predecessor milestone selected.' });
      dependsOnId = depMs.id;
    }
  }

  db.prepare(`
    UPDATE project_milestones
    SET title = ?, description = ?, start_date = ?, due_date = ?, weight_pct = ?, status = ?, depends_on_milestone_id = ?, completed_at = ?
    WHERE id = ? AND company_id = ?
  `).run(
    String(b.title || ms.title),
    String(b.description ?? ms.description),
    String(b.start_date !== undefined ? b.start_date : (ms.start_date || '')),
    String(b.due_date || ms.due_date),
    b.weight_pct !== undefined ? Number(b.weight_pct) : ms.weight_pct,
    status,
    dependsOnId,
    completedAt,
    id,
    cid
  );
  logAudit({
    companyId: cid,
    userId: req.auth!.userId,
    userEmail: req.auth!.email,
    action: 'UPDATE_MILESTONE',
    entityType: 'milestone',
    entityId: id,
    details: `${String(b.title || ms.title)} → ${status}`,
  });
  res.json(db.prepare('SELECT * FROM project_milestones WHERE id = ?').get(id));
});

businessRouter.delete('/milestones/:id', requireAuth, requirePermission('progress.manage'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const id = Number(req.params.id);
  const r = db.prepare('DELETE FROM project_milestones WHERE id = ? AND company_id = ?').run(id, cid);
  if (r.changes === 0) return res.status(404).json({ error: 'Milestone not found' });
  res.json({ ok: true });
});

// =========================
// QUOTATIONS
// =========================
businessRouter.get('/quotations', requireAuth, requirePermission('quotations.view'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const quotations = db.prepare(`
    SELECT q.*, c.name as client_name, p.title as project_title, p.project_ref
    FROM quotations q
    LEFT JOIN clients c ON c.id = q.client_id
    LEFT JOIN projects p ON p.id = q.project_id
    WHERE q.company_id = ?
    ORDER BY q.id DESC
  `).all(cid) as any[];

  const getItems = db.prepare('SELECT * FROM quotation_items WHERE quotation_id = ? ORDER BY sort_order ASC, id ASC');
  res.json(quotations.map((q) => ({ ...q, items: getItems.all(q.id) })));
});

businessRouter.post('/quotations', requireAuth, requirePermission('quotations.manage'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const company = db.prepare('SELECT quotation_prefix, vat_rate, vat_registered FROM companies WHERE id = ?').get(cid) as any;
  const b = req.body || {};
  if (!b.client_id || !b.title || !Array.isArray(b.items) || b.items.length === 0) {
    return res.status(400).json({ error: 'Client, quotation title, and at least one line item are required.' });
  }
  const client = db.prepare('SELECT id FROM clients WHERE id = ? AND company_id = ?').get(Number(b.client_id), cid);
  if (!client) return res.status(400).json({ error: 'Invalid client selected.' });

  const qNo = b.quotation_no
    ? String(b.quotation_no).trim()
    : generateNextCode('quotations', 'quotation_no', company.quotation_prefix || 'QT', cid);

  const dup = db.prepare('SELECT id FROM quotations WHERE company_id = ? AND quotation_no = ?').get(cid, qNo);
  if (dup) return res.status(409).json({ error: `Quotation number ${qNo} already exists in your company.` });

  const items = b.items.map((it: any, idx: number) => {
    const qty = Number(it.quantity || 1);
    const price = Number(it.unit_price || 0);
    return {
      item_type: String(it.item_type || 'Material'),
      description: String(it.description || 'Item'),
      unit: String(it.unit || 'lot'),
      quantity: qty,
      unit_price: price,
      line_total: Number((qty * price).toFixed(2)),
      sort_order: idx + 1,
    };
  });

  const subtotal = items.reduce((s: number, it: any) => s + it.line_total, 0);
  const discountType = b.discount_type === 'percent' ? 'percent' : 'fixed';
  const discountValue = Number(b.discount_value || 0);
  const discountAmount = discountType === 'percent'
    ? Number(((subtotal * discountValue) / 100).toFixed(2))
    : Number(discountValue.toFixed(2));
  const taxable = Math.max(0, subtotal - discountAmount);
  const taxRate = b.tax_rate !== undefined ? Number(b.tax_rate) : (company.vat_registered ? Number(company.vat_rate) : 0);
  const taxAmount = Number(((taxable * taxRate) / 100).toFixed(2));
  const totalAmount = Number((taxable + taxAmount).toFixed(2));

  const issueDate = String(b.issue_date || getManilaToday());
  const validUntil = String(b.valid_until || issueDate);

  db.exec('BEGIN');
  try {
    const r = db.prepare(`
      INSERT INTO quotations (
        company_id, client_id, project_id, quotation_no, issue_date, valid_until, title, description, language,
        subtotal, discount_type, discount_value, discount_amount, tax_rate, tax_amount, total_amount,
        terms, prepared_by, approved_by, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      cid, Number(b.client_id), b.project_id ? Number(b.project_id) : null, qNo, issueDate, validUntil,
      String(b.title), String(b.description || ''), String(b.language || 'en'),
      subtotal, discountType, discountValue, discountAmount, taxRate, taxAmount, totalAmount,
      String(b.terms || ''), String(b.prepared_by || req.auth!.fullName), String(b.approved_by || ''), String(b.status || 'Draft')
    );
    const qId = Number(r.lastInsertRowid);
    const insertItem = db.prepare(`
      INSERT INTO quotation_items (quotation_id, item_type, description, unit, quantity, unit_price, line_total, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const it of items) {
      insertItem.run(qId, it.item_type, it.description, it.unit, it.quantity, it.unit_price, it.line_total, it.sort_order);
    }
    db.exec('COMMIT');
    logAudit({ companyId: cid, userId: req.auth!.userId, userEmail: req.auth!.email, action: 'CREATE_QUOTATION', entityType: 'quotation', entityId: qId, details: `${qNo} · ${String(b.title)}` });
    res.status(201).json({ ...db.prepare('SELECT * FROM quotations WHERE id = ?').get(qId), items });
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch {}
    res.status(500).json({ error: 'Failed to save quotation' });
  }
});

businessRouter.put('/quotations/:id', requireAuth, requirePermission('quotations.manage'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM quotations WHERE id = ? AND company_id = ?').get(id, cid) as any;
  if (!existing) return res.status(404).json({ error: 'Quotation not found' });

  const b = req.body || {};
  if (b.status && !b.items) {
    db.prepare('UPDATE quotations SET status = ?, updated_at = datetime(\'now\') WHERE id = ? AND company_id = ?')
      .run(String(b.status), id, cid);
    logAudit({ companyId: cid, userId: req.auth!.userId, userEmail: req.auth!.email, action: 'UPDATE_QUOTATION', entityType: 'quotation', entityId: id, details: `${existing.quotation_no} → ${String(b.status)}` });
    return res.json(db.prepare('SELECT * FROM quotations WHERE id = ?').get(id));
  }

  const items = Array.isArray(b.items) && b.items.length > 0 ? b.items : [];
  const computedItems = items.map((it: any, idx: number) => {
    const qty = Number(it.quantity || 1);
    const price = Number(it.unit_price || 0);
    return {
      item_type: String(it.item_type || 'Material'),
      description: String(it.description || 'Item'),
      unit: String(it.unit || 'lot'),
      quantity: qty,
      unit_price: price,
      line_total: Number((qty * price).toFixed(2)),
      sort_order: idx + 1,
    };
  });
  const subtotal = computedItems.reduce((s: number, it: any) => s + it.line_total, 0);
  const discountType = b.discount_type === 'percent' ? 'percent' : 'fixed';
  const discountValue = Number(b.discount_value || 0);
  const discountAmount = discountType === 'percent'
    ? Number(((subtotal * discountValue) / 100).toFixed(2))
    : Number(discountValue.toFixed(2));
  const taxable = Math.max(0, subtotal - discountAmount);
  const taxRate = b.tax_rate !== undefined ? Number(b.tax_rate) : existing.tax_rate;
  const taxAmount = Number(((taxable * taxRate) / 100).toFixed(2));
  const totalAmount = Number((taxable + taxAmount).toFixed(2));

  db.exec('BEGIN');
  try {
    db.prepare(`
      UPDATE quotations SET
        client_id = ?, project_id = ?, issue_date = ?, valid_until = ?, title = ?, description = ?, language = ?,
        subtotal = ?, discount_type = ?, discount_value = ?, discount_amount = ?, tax_rate = ?, tax_amount = ?, total_amount = ?,
        terms = ?, prepared_by = ?, approved_by = ?, status = ?, updated_at = datetime('now')
      WHERE id = ? AND company_id = ?
    `).run(
      Number(b.client_id || existing.client_id), b.project_id ? Number(b.project_id) : existing.project_id,
      String(b.issue_date || existing.issue_date), String(b.valid_until || existing.valid_until),
      String(b.title || existing.title), String(b.description ?? existing.description), String(b.language || existing.language),
      subtotal, discountType, discountValue, discountAmount, taxRate, taxAmount, totalAmount,
      String(b.terms ?? existing.terms), String(b.prepared_by ?? existing.prepared_by),
      String(b.approved_by ?? existing.approved_by), String(b.status || existing.status), id, cid
    );
    if (computedItems.length > 0) {
      db.prepare('DELETE FROM quotation_items WHERE quotation_id = ?').run(id);
      const insertItem = db.prepare(`
        INSERT INTO quotation_items (quotation_id, item_type, description, unit, quantity, unit_price, line_total, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const it of computedItems) {
        insertItem.run(id, it.item_type, it.description, it.unit, it.quantity, it.unit_price, it.line_total, it.sort_order);
      }
    }
    db.exec('COMMIT');
    res.json({ ...db.prepare('SELECT * FROM quotations WHERE id = ?').get(id), items: computedItems });
  } catch {
    try { db.exec('ROLLBACK'); } catch {}
    res.status(500).json({ error: 'Failed to update quotation' });
  }
});

businessRouter.delete('/quotations/:id', requireAuth, requirePermission('quotations.manage'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const r = db.prepare('DELETE FROM quotations WHERE id = ? AND company_id = ?').run(Number(req.params.id), cid);
  if (r.changes === 0) return res.status(404).json({ error: 'Quotation not found' });
  res.json({ ok: true });
});

businessRouter.get('/quotations/:id/pdf', requireAuth, requirePermission('quotations.view'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const q = db.prepare('SELECT * FROM quotations WHERE id = ? AND company_id = ?').get(Number(req.params.id), cid) as any;
  if (!q) return res.status(404).json({ error: 'Quotation not found' });
  const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(cid) as any;
  const client = db.prepare('SELECT * FROM clients WHERE id = ?').get(q.client_id) as any;
  const project = q.project_id ? db.prepare('SELECT * FROM projects WHERE id = ?').get(q.project_id) : null;
  const items = db.prepare('SELECT * FROM quotation_items WHERE quotation_id = ? ORDER BY sort_order ASC').all(q.id);
  streamQuotationPdf(res, { company, quotation: q, client, project, items });
});

// =========================
// BILLING & INVOICES
// =========================
businessRouter.get('/invoices', requireAuth, requirePermission('invoices.view'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  syncOverdueInvoices(cid);
  const invoices = db.prepare(`
    SELECT i.*, c.name as client_name, p.title as project_title, p.project_ref
    FROM invoices i
    LEFT JOIN clients c ON c.id = i.client_id
    LEFT JOIN projects p ON p.id = i.project_id
    WHERE i.company_id = ?
    ORDER BY i.id DESC
  `).all(cid) as any[];
  const getItems = db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY sort_order ASC');
  res.json(invoices.map((inv) => ({ ...inv, items: getItems.all(inv.id) })));
});

businessRouter.post('/invoices', requireAuth, requirePermission('invoices.manage'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const company = db.prepare('SELECT invoice_prefix, vat_rate, vat_registered FROM companies WHERE id = ?').get(cid) as any;
  const b = req.body || {};
  if (!b.client_id || !Array.isArray(b.items) || b.items.length === 0) {
    return res.status(400).json({ error: 'Client and at least one billing item are required.' });
  }
  const client = db.prepare('SELECT id FROM clients WHERE id = ? AND company_id = ?').get(Number(b.client_id), cid);
  if (!client) return res.status(400).json({ error: 'Invalid client selected.' });

  const invNo = b.invoice_no
    ? String(b.invoice_no).trim()
    : generateNextCode('invoices', 'invoice_no', company.invoice_prefix || 'INV', cid);

  const dup = db.prepare('SELECT id FROM invoices WHERE company_id = ? AND invoice_no = ?').get(cid, invNo);
  if (dup) return res.status(409).json({ error: `Invoice number ${invNo} already exists in your company.` });

  const items = b.items.map((it: any, idx: number) => {
    const qty = Number(it.quantity || 1);
    const price = Number(it.unit_price || 0);
    return {
      description: String(it.description || 'Progress Billing Line Item'),
      unit: String(it.unit || 'lot'),
      quantity: qty,
      unit_price: price,
      line_total: Number((qty * price).toFixed(2)),
      sort_order: idx + 1,
    };
  });

  const subtotal = items.reduce((s: number, it: any) => s + it.line_total, 0);
  const additionalCharges = Number(b.additional_charges || 0);
  const discountAmount = Number(b.discount_amount || 0);
  const taxable = Math.max(0, subtotal + additionalCharges - discountAmount);
  const taxRate = b.tax_rate !== undefined ? Number(b.tax_rate) : (company.vat_registered ? Number(company.vat_rate) : 0);
  const taxAmount = Number(((taxable * taxRate) / 100).toFixed(2));
  const gross = Number((taxable + taxAmount).toFixed(2));
  const retentionRate = Number(b.retention_rate || 0);
  const retentionAmount = Number(((gross * retentionRate) / 100).toFixed(2));
  const totalAmount = Number(Math.max(0, gross - retentionAmount).toFixed(2));

  const issueDate = String(b.issue_date || getManilaToday());
  const dueDate = String(b.due_date || issueDate);
  const initialStatus = dueDate < getManilaToday() ? 'Overdue' : 'Unpaid';

  db.exec('BEGIN');
  try {
    const r = db.prepare(`
      INSERT INTO invoices (
        company_id, client_id, project_id, quotation_id, invoice_no, billing_type, progress_pct,
        issue_date, due_date, payment_terms, subtotal, additional_charges, discount_amount,
        tax_rate, tax_amount, retention_rate, retention_amount, total_amount, amount_paid, status, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `).run(
      cid, Number(b.client_id), b.project_id ? Number(b.project_id) : null, b.quotation_id ? Number(b.quotation_id) : null,
      invNo, String(b.billing_type || 'Progress Billing'), Number(b.progress_pct || 0),
      issueDate, dueDate, String(b.payment_terms || 'Net 15 Days'),
      subtotal, additionalCharges, discountAmount, taxRate, taxAmount, retentionRate, retentionAmount, totalAmount,
      initialStatus, String(b.notes || '')
    );
    const invId = Number(r.lastInsertRowid);

    const insertItem = db.prepare(`
      INSERT INTO invoice_items (invoice_id, description, unit, quantity, unit_price, line_total, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const it of items) {
      insertItem.run(invId, it.description, it.unit, it.quantity, it.unit_price, it.line_total, it.sort_order);
    }

    if (b.project_id) {
      const billNo = generateNextCode('billings', 'billing_no', 'BILL', cid);
      db.prepare(`
        INSERT INTO billings (company_id, project_id, invoice_id, billing_no, billing_type, percentage_billed, gross_amount, retention_amount, net_payable, billing_date, remarks)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(cid, Number(b.project_id), invId, billNo, String(b.billing_type || 'Progress Billing'), Number(b.progress_pct || 0), gross, retentionAmount, totalAmount, issueDate, String(b.notes || ''));
    }

    if (b.quotation_id) {
      db.prepare("UPDATE quotations SET status = 'Converted' WHERE id = ? AND company_id = ?").run(Number(b.quotation_id), cid);
    }

    db.exec('COMMIT');
    logAudit({
      companyId: cid,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'CREATE_INVOICE',
      entityType: 'invoice',
      entityId: invId,
      details: `${invNo} · ${String(b.billing_type || 'Progress Billing')} (₱${totalAmount.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`,
    });
    res.status(201).json({ ...db.prepare('SELECT * FROM invoices WHERE id = ?').get(invId), items });
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch {}
    res.status(500).json({ error: 'Failed to create invoice' });
  }
});

businessRouter.delete('/invoices/:id', requireAuth, requirePermission('invoices.manage'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const id = Number(req.params.id);
  const inv = db.prepare('SELECT amount_paid FROM invoices WHERE id = ? AND company_id = ?').get(id, cid) as any;
  if (!inv) return res.status(404).json({ error: 'Invoice not found' });
  if (Number(inv.amount_paid) > 0) {
    return res.status(400).json({ error: 'Cannot delete an invoice with recorded payments. Delete payments first.' });
  }
  db.prepare('DELETE FROM invoices WHERE id = ? AND company_id = ?').run(id, cid);
  res.json({ ok: true });
});

businessRouter.get('/invoices/:id/pdf', requireAuth, requirePermission('invoices.view'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ? AND company_id = ?').get(Number(req.params.id), cid) as any;
  if (!inv) return res.status(404).json({ error: 'Invoice not found' });
  const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(cid) as any;
  const client = db.prepare('SELECT * FROM clients WHERE id = ?').get(inv.client_id) as any;
  const project = inv.project_id ? db.prepare('SELECT * FROM projects WHERE id = ?').get(inv.project_id) : null;
  const items = db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY sort_order ASC').all(inv.id);
  streamInvoicePdf(res, { company, invoice: inv, client, project, items });
});

// =========================
// EXPENSES
// =========================
businessRouter.get('/expenses', requireAuth, requirePermission('expenses.view'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const expenses = db.prepare(`
    SELECT e.*, p.title as project_title, p.project_ref
    FROM expenses e
    LEFT JOIN projects p ON p.id = e.project_id
    WHERE e.company_id = ?
    ORDER BY e.expense_date DESC, e.id DESC
  `).all(cid);
  const categories = db.prepare('SELECT * FROM expense_categories WHERE company_id IS NULL OR company_id = ? ORDER BY id ASC').all(cid);
  res.json({ expenses, categories });
});

businessRouter.post('/expenses', requireAuth, requirePermission('expenses.manage'), upload.single('receipt'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const b = req.body || {};
  if (!b.project_id || !b.category_name || !b.description || !b.amount || !b.expense_date) {
    return res.status(400).json({ error: 'Project, category, description, amount, and date are required.' });
  }
  const project = db.prepare('SELECT id FROM projects WHERE id = ? AND company_id = ?').get(Number(b.project_id), cid);
  if (!project) return res.status(400).json({ error: 'Invalid project selected.' });

  const ref = b.expense_ref ? String(b.expense_ref).trim() : generateNextCode('expenses', 'expense_ref', 'EXP', cid);
  const dup = db.prepare('SELECT id FROM expenses WHERE company_id = ? AND expense_ref = ?').get(cid, ref);
  if (dup) return res.status(409).json({ error: `Expense reference ${ref} already exists.` });

  let receiptDocId: number | null = null;
  let receiptFilename = '';
  if (req.file) {
    const docRes = db.prepare(`
      INSERT INTO documents (company_id, project_id, category, title, original_filename, stored_filename, mime_type, file_size, uploaded_by)
      VALUES (?, ?, 'Receipt', ?, ?, ?, ?, ?, ?)
    `).run(
      cid, Number(b.project_id), `Receipt: ${b.description}`,
      req.file.originalname, req.file.filename, req.file.mimetype, req.file.size, req.auth!.fullName
    );
    receiptDocId = Number(docRes.lastInsertRowid);
    receiptFilename = req.file.originalname;
  }

  const r = db.prepare(`
    INSERT INTO expenses (
      company_id, project_id, category_name, expense_ref, description, vendor_name, amount, expense_date,
      receipt_doc_id, receipt_filename, recorded_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    cid, Number(b.project_id), String(b.category_name), ref, String(b.description),
    String(b.vendor_name || ''), Number(b.amount), String(b.expense_date),
    receiptDocId, receiptFilename, req.auth!.fullName
  );
  logAudit({
    companyId: cid,
    userId: req.auth!.userId,
    userEmail: req.auth!.email,
    action: 'CREATE_EXPENSE',
    entityType: 'expense',
    entityId: Number(r.lastInsertRowid),
    details: `${ref} · ${String(b.category_name)} (₱${Number(b.amount).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`,
  });
  res.status(201).json(db.prepare('SELECT * FROM expenses WHERE id = ?').get(Number(r.lastInsertRowid)));
});

businessRouter.put('/expenses/:id', requireAuth, requirePermission('expenses.manage'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM expenses WHERE id = ? AND company_id = ?').get(id, cid) as any;
  if (!existing) return res.status(404).json({ error: 'Expense not found' });
  const b = req.body || {};
  db.prepare(`
    UPDATE expenses SET project_id = ?, category_name = ?, description = ?, vendor_name = ?, amount = ?, expense_date = ?, updated_at = datetime('now')
    WHERE id = ? AND company_id = ?
  `).run(
    b.project_id ? Number(b.project_id) : existing.project_id,
    String(b.category_name || existing.category_name),
    String(b.description || existing.description),
    String(b.vendor_name ?? existing.vendor_name),
    b.amount !== undefined ? Number(b.amount) : existing.amount,
    String(b.expense_date || existing.expense_date),
    id, cid
  );
  logAudit({
    companyId: cid,
    userId: req.auth!.userId,
    userEmail: req.auth!.email,
    action: 'UPDATE_EXPENSE',
    entityType: 'expense',
    entityId: id,
    details: `${existing.expense_ref} · ${String(b.category_name || existing.category_name)}`,
  });
  res.json(db.prepare('SELECT * FROM expenses WHERE id = ?').get(id));
});

businessRouter.delete('/expenses/:id', requireAuth, requirePermission('expenses.manage'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const r = db.prepare('DELETE FROM expenses WHERE id = ? AND company_id = ?').run(Number(req.params.id), cid);
  if (r.changes === 0) return res.status(404).json({ error: 'Expense not found' });
  res.json({ ok: true });
});

// =========================
// PAYMENTS
// =========================
function recalculateInvoiceStatus(invoiceId: number, companyId: number) {
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ? AND company_id = ?').get(invoiceId, companyId) as any;
  if (!inv) return;
  const totalPaidRow = db.prepare('SELECT COALESCE(SUM(amount), 0) as paid FROM payments WHERE invoice_id = ? AND company_id = ?')
    .get(invoiceId, companyId) as { paid: number };
  const paid = Number(totalPaidRow.paid.toFixed(2));
  const total = Number(inv.total_amount);
  const today = getManilaToday();
  let status = 'Unpaid';
  if (paid >= total && total > 0) status = 'Fully Paid';
  else if (paid > 0) status = inv.due_date < today ? 'Overdue' : 'Partially Paid';
  else status = inv.due_date < today ? 'Overdue' : 'Unpaid';

  db.prepare('UPDATE invoices SET amount_paid = ?, status = ?, updated_at = datetime(\'now\') WHERE id = ? AND company_id = ?')
    .run(paid, status, invoiceId, companyId);
}

businessRouter.get('/payments', requireAuth, requirePermission('payments.view'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const payments = db.prepare(`
    SELECT pay.*, i.invoice_no, i.total_amount as invoice_total, i.amount_paid as invoice_paid, i.status as invoice_status,
           c.name as client_name, p.title as project_title, p.project_ref
    FROM payments pay
    LEFT JOIN invoices i ON i.id = pay.invoice_id
    LEFT JOIN clients c ON c.id = pay.client_id
    LEFT JOIN projects p ON p.id = pay.project_id
    WHERE pay.company_id = ?
    ORDER BY pay.payment_date DESC, pay.id DESC
  `).all(cid);
  res.json(payments);
});

businessRouter.post('/payments', requireAuth, requirePermission('payments.manage'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const b = req.body || {};
  if (!b.invoice_id || !b.amount || !b.payment_date || !b.payment_method) {
    return res.status(400).json({ error: 'Invoice, payment amount, date, and method are required.' });
  }
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ? AND company_id = ?').get(Number(b.invoice_id), cid) as any;
  if (!inv) return res.status(404).json({ error: 'Invoice not found' });

  const amount = Number(b.amount);
  if (amount <= 0) return res.status(400).json({ error: 'Payment amount must be greater than zero.' });

  const remaining = Math.max(0, Number(inv.total_amount) - Number(inv.amount_paid));
  if (amount > remaining + 0.01) {
    return res.status(400).json({ error: `Payment exceeds remaining invoice balance of ₱${remaining.toLocaleString('en-PH', { minimumFractionDigits: 2 })}.` });
  }

  const payNo = b.payment_no ? String(b.payment_no).trim() : generateNextCode('payments', 'payment_no', 'PAY', cid);
  const dup = db.prepare('SELECT id FROM payments WHERE company_id = ? AND payment_no = ?').get(cid, payNo);
  if (dup) return res.status(409).json({ error: `Payment number ${payNo} already exists.` });

  db.exec('BEGIN');
  try {
    const r = db.prepare(`
      INSERT INTO payments (company_id, invoice_id, client_id, project_id, payment_no, payment_date, amount, payment_method, reference_no, received_by, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      cid, inv.id, inv.client_id, inv.project_id, payNo, String(b.payment_date), amount,
      String(b.payment_method), String(b.reference_no || ''), String(b.received_by || req.auth!.fullName), String(b.notes || '')
    );
    recalculateInvoiceStatus(inv.id, cid);
    db.exec('COMMIT');

    logAudit({ companyId: cid, userId: req.auth!.userId, userEmail: req.auth!.email, action: 'RECORD_PAYMENT', entityType: 'payment', entityId: Number(r.lastInsertRowid), details: `${payNo} ₱${amount}` });
    res.status(201).json(db.prepare('SELECT * FROM payments WHERE id = ?').get(Number(r.lastInsertRowid)));
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch {}
    res.status(500).json({ error: 'Failed to record payment' });
  }
});

businessRouter.delete('/payments/:id', requireAuth, requirePermission('payments.manage'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const id = Number(req.params.id);
  const pay = db.prepare('SELECT * FROM payments WHERE id = ? AND company_id = ?').get(id, cid) as any;
  if (!pay) return res.status(404).json({ error: 'Payment record not found' });

  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM payments WHERE id = ? AND company_id = ?').run(id, cid);
    recalculateInvoiceStatus(pay.invoice_id, cid);
    db.exec('COMMIT');
    res.json({ ok: true });
  } catch {
    try { db.exec('ROLLBACK'); } catch {}
    res.status(500).json({ error: 'Failed to delete payment' });
  }
});

businessRouter.get('/payments/:id/pdf', requireAuth, requirePermission('payments.view'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const pay = db.prepare('SELECT * FROM payments WHERE id = ? AND company_id = ?').get(Number(req.params.id), cid) as any;
  if (!pay) return res.status(404).json({ error: 'Payment not found' });
  const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(cid) as any;
  const invoice = db.prepare('SELECT * FROM invoices WHERE id = ?').get(pay.invoice_id) as any;
  const client = db.prepare('SELECT * FROM clients WHERE id = ?').get(pay.client_id) as any;
  const project = pay.project_id ? db.prepare('SELECT * FROM projects WHERE id = ?').get(pay.project_id) : null;
  streamPaymentReceiptPdf(res, { company, payment: pay, invoice, client, project });
});

// =========================
// PROGRESS MONITORING & ACTIVITIES
// =========================
businessRouter.get('/progress', requireAuth, requirePermission('progress.view'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const projectId = req.query.projectId ? Number(req.query.projectId) : null;

  const reports = projectId
    ? db.prepare(`
        SELECT pp.*, p.title as project_title, p.project_ref
        FROM project_progress pp JOIN projects p ON p.id = pp.project_id
        WHERE pp.company_id = ? AND pp.project_id = ? ORDER BY pp.report_date DESC, pp.id DESC
      `).all(cid, projectId)
    : db.prepare(`
        SELECT pp.*, p.title as project_title, p.project_ref
        FROM project_progress pp JOIN projects p ON p.id = pp.project_id
        WHERE pp.company_id = ? ORDER BY pp.report_date DESC, pp.id DESC
      `).all(cid);

  const activities = projectId
    ? db.prepare(`
        SELECT pa.*, p.title as project_title, p.project_ref, d.original_filename as photo_filename
        FROM project_activities pa
        JOIN projects p ON p.id = pa.project_id
        LEFT JOIN documents d ON d.id = pa.photo_doc_id
        WHERE pa.company_id = ? AND pa.project_id = ? ORDER BY pa.activity_date DESC, pa.id DESC
      `).all(cid, projectId)
    : db.prepare(`
        SELECT pa.*, p.title as project_title, p.project_ref, d.original_filename as photo_filename
        FROM project_activities pa
        JOIN projects p ON p.id = pa.project_id
        LEFT JOIN documents d ON d.id = pa.photo_doc_id
        WHERE pa.company_id = ? ORDER BY pa.activity_date DESC, pa.id DESC
      `).all(cid);

  const milestones = projectId
    ? db.prepare(`
        SELECT pm.*, p.title as project_title, p.project_ref
        FROM project_milestones pm JOIN projects p ON p.id = pm.project_id
        WHERE pm.company_id = ? AND pm.project_id = ? ORDER BY pm.due_date ASC
      `).all(cid, projectId)
    : db.prepare(`
        SELECT pm.*, p.title as project_title, p.project_ref
        FROM project_milestones pm JOIN projects p ON p.id = pm.project_id
        WHERE pm.company_id = ? ORDER BY pm.due_date ASC
      `).all(cid);

  res.json({ reports, activities, milestones });
});

businessRouter.post('/progress', requireAuth, requirePermission('progress.manage'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const b = req.body || {};
  if (!b.project_id || !b.summary || b.overall_pct === undefined) {
    return res.status(400).json({ error: 'Project, overall percentage, and accomplishment summary are required.' });
  }
  const project = db.prepare('SELECT id FROM projects WHERE id = ? AND company_id = ?').get(Number(b.project_id), cid);
  if (!project) return res.status(404).json({ error: 'Project not found' });

  const reportNo = generateNextCode('project_progress', 'report_no', 'PR', cid);
  const pct = Math.min(100, Math.max(0, Number(b.overall_pct)));

  db.exec('BEGIN');
  try {
    const r = db.prepare(`
      INSERT INTO project_progress (company_id, project_id, report_no, report_date, overall_pct, summary, weather_condition, workers_count, issues_delays, reported_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      cid, Number(b.project_id), reportNo, String(b.report_date || getManilaToday()), pct,
      String(b.summary), String(b.weather_condition || 'Fair'), Number(b.workers_count || 0),
      String(b.issues_delays || ''), String(b.reported_by || req.auth!.fullName)
    );

    db.prepare(`
      UPDATE projects SET completion_pct = ?, status = CASE WHEN ? >= 100 THEN 'Completed' ELSE status END, updated_at = datetime('now')
      WHERE id = ? AND company_id = ?
    `).run(pct, pct, Number(b.project_id), cid);
    db.exec('COMMIT');

    logAudit({
      companyId: cid,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'LOG_PROGRESS',
      entityType: 'progress',
      entityId: Number(r.lastInsertRowid),
      details: `${reportNo} · ${pct}% completion`,
    });
    res.status(201).json(db.prepare('SELECT * FROM project_progress WHERE id = ?').get(Number(r.lastInsertRowid)));
  } catch {
    try { db.exec('ROLLBACK'); } catch {}
    res.status(500).json({ error: 'Failed to log progress report' });
  }
});

businessRouter.post('/activities', requireAuth, requirePermission('progress.manage'), upload.single('photo'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const b = req.body || {};
  if (!b.project_id || !b.title) {
    return res.status(400).json({ error: 'Project and activity title are required.' });
  }
  const project = db.prepare('SELECT id FROM projects WHERE id = ? AND company_id = ?').get(Number(b.project_id), cid);
  if (!project) return res.status(404).json({ error: 'Project not found' });

  let photoDocId: number | null = null;
  if (req.file) {
    const docRes = db.prepare(`
      INSERT INTO documents (company_id, project_id, category, title, original_filename, stored_filename, mime_type, file_size, uploaded_by)
      VALUES (?, ?, 'Progress Photo', ?, ?, ?, ?, ?, ?)
    `).run(
      cid, Number(b.project_id), `Site Photo: ${b.title}`,
      req.file.originalname, req.file.filename, req.file.mimetype, req.file.size, req.auth!.fullName
    );
    photoDocId = Number(docRes.lastInsertRowid);
  }

  const r = db.prepare(`
    INSERT INTO project_activities (company_id, project_id, activity_date, title, description, status, delay_reason, photo_doc_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    cid, Number(b.project_id), String(b.activity_date || getManilaToday()),
    String(b.title), String(b.description || ''), String(b.status || 'On Track'),
    String(b.delay_reason || ''), photoDocId
  );
  logAudit({
    companyId: cid,
    userId: req.auth!.userId,
    userEmail: req.auth!.email,
    action: 'LOG_ACTIVITY',
    entityType: 'activity',
    entityId: Number(r.lastInsertRowid),
    details: `${String(b.title)} (${String(b.status || 'On Track')})`,
  });
  res.status(201).json(db.prepare('SELECT * FROM project_activities WHERE id = ?').get(Number(r.lastInsertRowid)));
});

businessRouter.delete('/activities/:id', requireAuth, requirePermission('progress.manage'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const r = db.prepare('DELETE FROM project_activities WHERE id = ? AND company_id = ?').run(Number(req.params.id), cid);
  if (r.changes === 0) return res.status(404).json({ error: 'Activity not found' });
  res.json({ ok: true });
});

businessRouter.get('/progress/:projectId/pdf', requireAuth, requirePermission('progress.view'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const projectId = Number(req.params.projectId);
  const project = db.prepare('SELECT * FROM projects WHERE id = ? AND company_id = ?').get(projectId, cid) as any;
  if (!project) return res.status(404).json({ error: 'Project not found' });
  const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(cid) as any;
  const client = db.prepare('SELECT * FROM clients WHERE id = ?').get(project.client_id) as any;
  const milestones = db.prepare('SELECT * FROM project_milestones WHERE project_id = ? AND company_id = ? ORDER BY due_date ASC').all(projectId, cid);
  const progressReports = db.prepare('SELECT * FROM project_progress WHERE project_id = ? AND company_id = ? ORDER BY report_date DESC').all(projectId, cid);
  const activities = db.prepare('SELECT * FROM project_activities WHERE project_id = ? AND company_id = ? ORDER BY activity_date DESC').all(projectId, cid);
  streamAccomplishmentPdf(res, { company, project, client, milestones, progressReports, activities });
});

// =========================
// DOCUMENTS
// =========================
businessRouter.get('/documents', requireAuth, requirePermission('documents.view'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const docs = db.prepare(`
    SELECT d.*, p.title as project_title, p.project_ref
    FROM documents d
    LEFT JOIN projects p ON p.id = d.project_id
    WHERE d.company_id = ?
    ORDER BY d.id DESC
  `).all(cid);
  res.json(docs);
});

businessRouter.post('/documents', requireAuth, requirePermission('documents.manage'), upload.single('file'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  if (!req.file) return res.status(400).json({ error: 'Please select a file to upload.' });
  const b = req.body || {};
  const projectId = b.project_id ? Number(b.project_id) : null;
  if (projectId) {
    const p = db.prepare('SELECT id FROM projects WHERE id = ? AND company_id = ?').get(projectId, cid);
    if (!p) return res.status(400).json({ error: 'Invalid project selected.' });
  }
  const r = db.prepare(`
    INSERT INTO documents (company_id, project_id, category, title, original_filename, stored_filename, mime_type, file_size, uploaded_by, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    cid, projectId, String(b.category || 'Other'), String(b.title || req.file.originalname),
    req.file.originalname, req.file.filename, req.file.mimetype, req.file.size,
    req.auth!.fullName, String(b.notes || '')
  );
  logAudit({ companyId: cid, userId: req.auth!.userId, userEmail: req.auth!.email, action: 'UPLOAD_DOCUMENT', entityType: 'document', entityId: Number(r.lastInsertRowid), details: req.file.originalname });
  res.status(201).json(db.prepare('SELECT * FROM documents WHERE id = ?').get(Number(r.lastInsertRowid)));
});

businessRouter.get('/documents/:id/download', requireAuth, requirePermission('documents.view'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const docRecord = db.prepare('SELECT * FROM documents WHERE id = ? AND company_id = ?').get(Number(req.params.id), cid) as any;
  if (!docRecord) return res.status(404).json({ error: 'Document not found' });

  const resolvedPath = path.resolve(UPLOAD_ROOT, path.basename(docRecord.stored_filename));
  if (!resolvedPath.startsWith(UPLOAD_ROOT + path.sep)) {
    return res.status(403).json({ error: 'Invalid file path' });
  }
  if (!fs.existsSync(resolvedPath)) {
    return res.status(404).json({ error: 'Uploaded file is missing on server' });
  }
  res.download(resolvedPath, docRecord.original_filename);
});

businessRouter.delete('/documents/:id', requireAuth, requirePermission('documents.manage'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const docRecord = db.prepare('SELECT * FROM documents WHERE id = ? AND company_id = ?').get(Number(req.params.id), cid) as any;
  if (!docRecord) return res.status(404).json({ error: 'Document not found' });

  const resolvedPath = path.resolve(UPLOAD_ROOT, path.basename(docRecord.stored_filename));
  if (resolvedPath.startsWith(UPLOAD_ROOT + path.sep) && fs.existsSync(resolvedPath)) {
    try { fs.unlinkSync(resolvedPath); } catch {}
  }
  db.prepare('DELETE FROM documents WHERE id = ? AND company_id = ?').run(docRecord.id, cid);
  res.json({ ok: true });
});
