import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { Server } from 'node:http';

// Use isolated test DB path before importing server
const testDbFile = path.resolve(process.cwd(), './data/test-buildtrack.db');
if (fs.existsSync(testDbFile)) fs.unlinkSync(testDbFile);
process.env.DB_PATH = './data/test-buildtrack.db';
process.env.NODE_ENV = 'test';

const { createApp } = await import('../server.ts');

let server: Server;
let baseUrl = '';

before(async () => {
  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  if (fs.existsSync(testDbFile)) {
    try { fs.unlinkSync(testDbFile); } catch {}
  }
});

async function api(pathStr: string, opts: { method?: string; token?: string; body?: any } = {}) {
  const headers: Record<string, string> = {};
  if (opts.token) headers['Authorization'] = `Bearer ${opts.token}`;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${pathStr}`, {
    method: opts.method || 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  return res;
}

describe('BuildTrack PH API & Isolation Tests', () => {
  it('returns healthy status with Asia/Manila timezone and PHP currency', async () => {
    const res = await api('/api/health');
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.status, 'ok');
    assert.equal(data.currency, 'PHP');
    assert.equal(data.timezone, 'Asia/Manila');
  });

  it('registers isolated company on 7-day trial and runs complete financial workflow', async () => {
    const regRes = await api('/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Engr. Test Owner',
        email: 'owner@testbuilders.ph',
        password: 'Password123!',
        companyName: 'Test Builders Corp.',
        planSlug: 'starter',
      },
    });
    assert.equal(regRes.status, 201);
    const regData = await regRes.json();
    assert.ok(regData.token);
    assert.equal(regData.subscription.status, 'trialing');
    const token = regData.token;

    // 1. Create Client
    const clientRes = await api('/api/clients', {
      method: 'POST',
      token,
      body: { name: 'Makati Realty Corp', email: 'ap@makatirealty.ph' },
    });
    assert.equal(clientRes.status, 201);
    const client = await clientRes.json();

    // 2. Create Project
    const projRes = await api('/api/projects', {
      method: 'POST',
      token,
      body: {
        client_id: client.id,
        title: 'BGC Fit-Out Works',
        location: 'Taguig City',
        contract_amount: 1000000,
        start_date: '2026-12-01',
        target_completion_date: '2027-02-01',
        status: 'Ongoing',
      },
    });
    assert.equal(projRes.status, 201);
    const project = await projRes.json();

    // 3. Create Quotation + reject duplicate quotation number
    const qtRes = await api('/api/quotations', {
      method: 'POST',
      token,
      body: {
        quotation_no: 'QT-TEST-001',
        client_id: client.id,
        project_id: project.id,
        title: 'Interior Fit-Out Proposal',
        tax_rate: 12,
        items: [{ item_type: 'Material', description: 'Gypsum Board & Framing', unit: 'lot', quantity: 1, unit_price: 100000 }],
      },
    });
    assert.equal(qtRes.status, 201);
    const qt = await qtRes.json();
    assert.equal(qt.total_amount, 112000);

    const dupQtRes = await api('/api/quotations', {
      method: 'POST',
      token,
      body: {
        quotation_no: 'QT-TEST-001',
        client_id: client.id,
        title: 'Duplicate Quote',
        items: [{ item_type: 'Material', description: 'X', unit: 'lot', quantity: 1, unit_price: 1000 }],
      },
    });
    assert.equal(dupQtRes.status, 409);

    // 4. Verify Quotation PDF download starts with %PDF-
    const pdfRes = await api(`/api/quotations/${qt.id}/pdf`, { token });
    assert.equal(pdfRes.status, 200);
    const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
    assert.equal(pdfBuf.subarray(0, 5).toString('utf8'), '%PDF-');

    // 5. Create Invoice with 10% retention and record partial payment
    const invRes = await api('/api/invoices', {
      method: 'POST',
      token,
      body: {
        invoice_no: 'INV-TEST-001',
        client_id: client.id,
        project_id: project.id,
        billing_type: 'Progress Billing',
        progress_pct: 50,
        tax_rate: 12,
        retention_rate: 10,
        due_date: '2027-01-15',
        items: [{ description: '50% Progress Accomplishment', unit: 'lot', quantity: 1, unit_price: 100000 }],
      },
    });
    assert.equal(invRes.status, 201);
    const inv = await invRes.json();
    // 100,000 + 12% VAT = 112,000; less 10% retention (11,200) = 100,800 net payable
    assert.equal(inv.total_amount, 100800);

    const payRes = await api('/api/payments', {
      method: 'POST',
      token,
      body: {
        invoice_id: inv.id,
        payment_date: '2026-12-06',
        amount: 50000,
        payment_method: 'Bank Transfer',
        reference_no: 'BPI-1001',
      },
    });
    assert.equal(payRes.status, 201);

    const invListRes = await api('/api/invoices', { token });
    const invList = await invListRes.json();
    const updatedInv = invList.find((x: any) => x.id === inv.id);
    assert.equal(updatedInv.amount_paid, 50000);
    assert.equal(updatedInv.status, 'Partially Paid');

    // 5b. Log Expense & verify Dashboard Recent Activities accountability feed
    const expRes = await api('/api/expenses', {
      method: 'POST',
      token,
      body: {
        project_id: project.id,
        category_name: 'Construction Materials',
        description: 'Steel framing & cement',
        amount: 25000,
        expense_date: '2026-12-06',
      },
    });
    assert.equal(expRes.status, 201);

    const dashRes = await api('/api/dashboard', { token });
    assert.equal(dashRes.status, 200);
    const dashData = await dashRes.json();
    assert.ok(Array.isArray(dashData.recentActivities));
    const actions = dashData.recentActivities.map((a: any) => a.action);
    assert.ok(actions.includes('CREATE_PROJECT'));
    assert.ok(actions.includes('CREATE_QUOTATION'));
    assert.ok(actions.includes('CREATE_INVOICE'));
    assert.ok(actions.includes('RECORD_PAYMENT'));
    assert.ok(actions.includes('CREATE_EXPENSE'));
    const expAct = dashData.recentActivities.find((a: any) => a.action === 'CREATE_EXPENSE');
    assert.equal(expAct.actorName, 'Engr. Test Owner');
    assert.equal(expAct.category, 'expenses');
    assert.equal(expAct.section, 'expenses');

    // 5c. Create sequential project milestones with dependencies and verify GET /api/projects includes them
    const ms1Res = await api(`/api/projects/${project.id}/milestones`, {
      method: 'POST',
      token,
      body: {
        title: 'Framing & Partitions',
        start_date: '2026-12-01',
        due_date: '2026-12-20',
        weight_pct: 50,
        status: 'In Progress',
      },
    });
    assert.equal(ms1Res.status, 201);
    const ms1 = await ms1Res.json();

    const ms2Res = await api(`/api/projects/${project.id}/milestones`, {
      method: 'POST',
      token,
      body: {
        title: 'Ceiling & Final Paint',
        start_date: '2026-12-21',
        due_date: '2027-01-20',
        weight_pct: 50,
        depends_on_milestone_id: ms1.id,
      },
    });
    assert.equal(ms2Res.status, 201);
    const ms2 = await ms2Res.json();
    assert.equal(ms2.depends_on_milestone_id, ms1.id);

    const projListRes = await api('/api/projects', { token });
    assert.equal(projListRes.status, 200);
    const projList = await projListRes.json();
    const ganttProj = projList.find((x: any) => x.id === project.id);
    assert.equal(ganttProj.milestones.length, 2);
    assert.equal(ganttProj.milestones[1].depends_on_milestone_id, ms1.id);

    // 6. Verify demo account cannot see Test Builders Corp's client/project/activities (Company Isolation)
    const demoLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { email: 'demo@buildtrack.ph', password: 'Demo@2026!' },
    });
    assert.equal(demoLogin.status, 200);
    const demoAuth = await demoLogin.json();

    const demoClientsRes = await api('/api/clients', { token: demoAuth.token });
    const demoClients = await demoClientsRes.json();
    assert.equal(demoClients.some((c: any) => c.name === 'Makati Realty Corp'), false);

    const demoDashRes = await api('/api/dashboard', { token: demoAuth.token });
    assert.equal(demoDashRes.status, 200);
    const demoDash = await demoDashRes.json();
    assert.ok(demoDash.recentActivities.length >= 5);
    assert.equal(demoDash.recentActivities.some((a: any) => String(a.details).includes('BGC Fit-Out Works')), false);

    // 7. Non-super-admin cannot access /api/admin/overview
    const forbiddenAdmin = await api('/api/admin/overview', { token });
    assert.equal(forbiddenAdmin.status, 403);
  });

  it('allows super admin access to platform console', async () => {
    const adminLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@buildtrack.ph', password: 'Admin@2026!' },
    });
    assert.equal(adminLogin.status, 200);
    const adminAuth = await adminLogin.json();
    const overviewRes = await api('/api/admin/overview', { token: adminAuth.token });
    assert.equal(overviewRes.status, 200);
    const overview = await overviewRes.json();
    assert.ok(overview.metrics.totalCompanies >= 1);
  });
});
