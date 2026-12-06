import { db } from './db.ts';
import { hashPassword } from './auth-utils.ts';

export function seedSystemData(): void {
  // 1. Seed Roles
  const roleCount = (db.prepare('SELECT COUNT(*) as c FROM roles').get() as { c: number }).c;
  if (roleCount === 0) {
    const insertRole = db.prepare('INSERT INTO roles (name, slug, description) VALUES (?, ?, ?)');
    insertRole.run('Owner/Admin', 'owner_admin', 'Full company access, subscription management, and employee management');
    insertRole.run('Project Manager', 'project_manager', 'Project management, progress monitoring, quotations, and documents');
    insertRole.run('Accountant', 'accountant', 'Billing, invoices, expenses, payments, and financial reports');
    insertRole.run('Staff', 'staff', 'Restricted access to assigned projects, daily activities, and site documents');
  }

  // 2. Seed Permissions
  const permCount = (db.prepare('SELECT COUNT(*) as c FROM permissions').get() as { c: number }).c;
  if (permCount === 0) {
    const perms = [
      ['dashboard.view', 'dashboard', 'View dashboard overview'],
      ['clients.manage', 'clients', 'Create, edit, and delete clients'],
      ['clients.view', 'clients', 'View clients'],
      ['projects.manage', 'projects', 'Create, edit, and delete projects'],
      ['projects.view', 'projects', 'View projects'],
      ['quotations.manage', 'quotations', 'Create and edit quotations'],
      ['quotations.view', 'quotations', 'View quotations'],
      ['invoices.manage', 'invoices', 'Create and edit invoices and billings'],
      ['invoices.view', 'invoices', 'View invoices'],
      ['expenses.manage', 'expenses', 'Record and manage project expenses'],
      ['expenses.view', 'expenses', 'View project expenses'],
      ['payments.manage', 'payments', 'Record and manage payments'],
      ['payments.view', 'payments', 'View payment records'],
      ['progress.manage', 'progress', 'Log progress reports, milestones, and activities'],
      ['progress.view', 'progress', 'View progress reports'],
      ['documents.manage', 'documents', 'Upload and delete project documents'],
      ['documents.view', 'documents', 'View project documents'],
      ['reports.view', 'reports', 'View and export financial and accomplishment reports'],
      ['subscription.manage', 'subscription', 'Manage SaaS plan and billing'],
      ['settings.manage', 'settings', 'Manage company profile, tax settings, and team members'],
    ];
    const insertPerm = db.prepare('INSERT INTO permissions (slug, module, description) VALUES (?, ?, ?)');
    for (const [slug, mod, desc] of perms) {
      insertPerm.run(slug, mod, desc);
    }

    const roles = db.prepare('SELECT id, slug FROM roles').all() as { id: number; slug: string }[];
    const allPerms = db.prepare('SELECT id, slug FROM permissions').all() as { id: number; slug: string }[];
    const insertRP = db.prepare('INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)');

    const pmAllowed = new Set([
      'dashboard.view', 'clients.view', 'projects.manage', 'projects.view',
      'quotations.manage', 'quotations.view', 'progress.manage', 'progress.view',
      'documents.manage', 'documents.view', 'expenses.view', 'reports.view',
    ]);
    const accAllowed = new Set([
      'dashboard.view', 'clients.manage', 'clients.view', 'projects.view',
      'quotations.view', 'invoices.manage', 'invoices.view',
      'expenses.manage', 'expenses.view', 'payments.manage', 'payments.view',
      'documents.view', 'reports.view',
    ]);
    const staffAllowed = new Set([
      'dashboard.view', 'projects.view', 'progress.manage', 'progress.view',
      'documents.view', 'expenses.manage', 'expenses.view',
    ]);

    for (const role of roles) {
      for (const perm of allPerms) {
        if (role.slug === 'owner_admin') {
          insertRP.run(role.id, perm.id);
        } else if (role.slug === 'project_manager' && pmAllowed.has(perm.slug)) {
          insertRP.run(role.id, perm.id);
        } else if (role.slug === 'accountant' && accAllowed.has(perm.slug)) {
          insertRP.run(role.id, perm.id);
        } else if (role.slug === 'staff' && staffAllowed.has(perm.slug)) {
          insertRP.run(role.id, perm.id);
        }
      }
    }
  }

  // 3. Seed Subscription Plans
  const planCount = (db.prepare('SELECT COUNT(*) as c FROM subscription_plans').get() as { c: number }).c;
  if (planCount === 0) {
    const insertPlan = db.prepare(
      'INSERT INTO subscription_plans (slug, name, price_php, max_active_projects, max_users, features_json, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)'
    );
    insertPlan.run(
      'starter',
      'Starter',
      299,
      3,
      2,
      JSON.stringify([
        'Maximum 3 active projects',
        'Client management',
        'Quotations',
        'Basic invoicing',
        'Basic dashboard',
      ])
    );
    insertPlan.run(
      'professional',
      'Professional',
      699,
      15,
      5,
      JSON.stringify([
        'Maximum 15 active projects',
        'Unlimited quotations and invoices',
        'Progress billing',
        'Expense monitoring',
        'Payment tracking',
        'PDF reports',
      ])
    );
    insertPlan.run(
      'business',
      'Business',
      1499,
      null,
      null,
      JSON.stringify([
        'Unlimited projects',
        'Multiple employees',
        'Advanced reports (PDF & Excel)',
        'Document management',
        'Role-based access',
        'Priority support',
      ])
    );
  }

  // 4. Seed Default System Expense Categories
  const catCount = (db.prepare('SELECT COUNT(*) as c FROM expense_categories WHERE company_id IS NULL').get() as { c: number }).c;
  if (catCount === 0) {
    const insertCat = db.prepare('INSERT INTO expense_categories (company_id, name, slug, is_system) VALUES (NULL, ?, ?, 1)');
    insertCat.run('Construction Materials', 'materials');
    insertCat.run('Labor Expenses', 'labor');
    insertCat.run('Equipment Rentals', 'equipment');
    insertCat.run('Transportation', 'transportation');
    insertCat.run('Administrative Expenses', 'administrative');
    insertCat.run('Other Project Costs', 'other');
  }

  // 5. Seed Platform Super Admin & Demonstration Company (clearly separated via is_demo = 1)
  const existingDemoUser = db.prepare('SELECT id FROM users WHERE email = ?').get('demo@buildtrack.ph') as { id: number } | undefined;
  if (!existingDemoUser) {
    const ownerRole = db.prepare('SELECT id FROM roles WHERE slug = ?').get('owner_admin') as { id: number };
    const pmRole = db.prepare('SELECT id FROM roles WHERE slug = ?').get('project_manager') as { id: number };
    const accRole = db.prepare('SELECT id FROM roles WHERE slug = ?').get('accountant') as { id: number };
    const bizPlan = db.prepare('SELECT id FROM subscription_plans WHERE slug = ?').get('business') as { id: number };

    // Super Admin account
    db.prepare(
      'INSERT INTO users (email, password_hash, full_name, phone, email_verified, is_super_admin) VALUES (?, ?, ?, ?, 1, 1)'
    ).run('admin@buildtrack.ph', hashPassword('Admin@2026!'), 'Platform Administrator', '+63 917 555 0100');

    // Demo Company (is_demo = 1)
    const compRes = db.prepare(`
      INSERT INTO companies (
        name, tin, address, city, province, region, postal_code, phone, email, website,
        vat_registered, vat_rate, withholding_tax_rate, default_currency, timezone, date_format,
        document_language, quotation_prefix, invoice_prefix, default_terms, status, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 12.0, 2.0, 'PHP', 'Asia/Manila', 'DD/MM/YYYY', 'en', 'QT', 'INV', ?, 'active', 1)
    `).run(
      'Maharlika Builders & Engineering Corp.',
      '008-452-910-000',
      'Unit 402 Ortigas Techno Center, Julia Vargas Ave.',
      'Pasig City',
      'Metro Manila',
      'NCR',
      '1605',
      '+63 2 8634 7210',
      'hello@maharlikabuilders.ph',
      'https://maharlikabuilders.ph',
      '40% Down Payment upon contract signing; 50% Progress Billing based on verified accomplishment; 10% Retention payable 30 days after final turnover.'
    );
    const companyId = Number(compRes.lastInsertRowid);

    // Demo Owner User
    const demoUserRes = db.prepare(
      'INSERT INTO users (email, password_hash, full_name, phone, email_verified, is_super_admin) VALUES (?, ?, ?, ?, 1, 0)'
    ).run('demo@buildtrack.ph', hashPassword('Demo@2026!'), 'Engr. Marco Villanueva', '+63 917 812 4401');
    const demoUserId = Number(demoUserRes.lastInsertRowid);

    // Additional Demo Team Members
    const pmUserRes = db.prepare(
      'INSERT INTO users (email, password_hash, full_name, phone, email_verified, is_super_admin) VALUES (?, ?, ?, ?, 1, 0)'
    ).run('pm@maharlikabuilders.ph', hashPassword('Demo@2026!'), 'Engr. Clarissa Reyes', '+63 918 320 1982');
    const pmUserId = Number(pmUserRes.lastInsertRowid);

    const accUserRes = db.prepare(
      'INSERT INTO users (email, password_hash, full_name, phone, email_verified, is_super_admin) VALUES (?, ?, ?, ?, 1, 0)'
    ).run('accounting@maharlikabuilders.ph', hashPassword('Demo@2026!'), 'Rafael Mendoza, CPA', '+63 917 645 9011');
    const accUserId = Number(accUserRes.lastInsertRowid);

    db.prepare('INSERT INTO company_users (company_id, user_id, role_id, job_title, status, joined_at) VALUES (?, ?, ?, ?, ?, datetime(\'now\'))')
      .run(companyId, demoUserId, ownerRole.id, 'Managing Director / Civil Engineer', 'active');
    db.prepare('INSERT INTO company_users (company_id, user_id, role_id, job_title, status, joined_at) VALUES (?, ?, ?, ?, ?, datetime(\'now\'))')
      .run(companyId, pmUserId, pmRole.id, 'Senior Site Engineer', 'active');
    db.prepare('INSERT INTO company_users (company_id, user_id, role_id, job_title, status, joined_at) VALUES (?, ?, ?, ?, ?, datetime(\'now\'))')
      .run(companyId, accUserId, accRole.id, 'Finance & Billing Officer', 'active');

    // Demo Subscription (Business plan active)
    const now = new Date();
    const periodEnd = new Date(now.getTime() + 30 * 86400000);
    const subRes = db.prepare(`
      INSERT INTO subscriptions (company_id, plan_id, status, trial_ends_at, current_period_start, current_period_end, auto_renew)
      VALUES (?, ?, 'active', ?, ?, ?, 1)
    `).run(companyId, bizPlan.id, now.toISOString(), now.toISOString(), periodEnd.toISOString());
    const subId = Number(subRes.lastInsertRowid);

    db.prepare(`
      INSERT INTO subscription_payments (company_id, subscription_id, plan_id, amount_php, payment_method, reference_no, status)
      VALUES (?, ?, ?, 1499, 'GCash/Maya', 'SUB-2026-0001', 'paid')
    `).run(companyId, subId, bizPlan.id);

    // Demo Clients
    const insertClient = db.prepare(`
      INSERT INTO clients (company_id, name, company_name, contact_person, email, phone, address, tin, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const c1 = Number(insertClient.run(
      companyId,
      'Ayala Westgrove Commercial Holdings',
      'Ayala Westgrove Commercial Holdings Inc.',
      'Atty. Ramon Bautista',
      'rbautista@westgroveholdings.ph',
      '+63 917 501 2345',
      'Lot 8 Westgrove Business Park, Silang, Cavite',
      '004-891-223-000',
      'Commercial fit-out and perimeter civil works client'
    ).lastInsertRowid);

    const c2 = Number(insertClient.run(
      companyId,
      'Dr. Elena & Mateo Lim Residence',
      'Private Residence',
      'Dr. Elena Lim',
      'elena.lim@gmail.com',
      '+63 918 774 3310',
      'Phase 3 Alabang Hills Village, Muntinlupa City',
      '214-509-112-000',
      '3-storey modern tropical residential build'
    ).lastInsertRowid);

    const c3 = Number(insertClient.run(
      companyId,
      'Luzon Cold Chain Logistics Corp.',
      'Luzon Cold Chain Logistics Corp.',
      'Mr. Dennis Tan',
      'dtan@luzoncoldchain.ph',
      '+63 917 890 1122',
      'Calamba Premier Industrial Park, Calamba, Laguna',
      '009-331-784-000',
      'Warehouse slab retrofitting and loading bay expansion'
    ).lastInsertRowid);

    // Demo Projects
    const insertProject = db.prepare(`
      INSERT INTO projects (
        company_id, client_id, project_ref, title, location, description,
        contract_amount, start_date, target_completion_date, actual_completion_date,
        project_manager_id, project_manager_name, status, completion_pct
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const p1 = Number(insertProject.run(
      companyId, c1, 'PRJ-2026-001',
      'Westgrove Two-Storey Commercial Retail Annex',
      'Silang, Cavite',
      'Structural steel & reinforced concrete retail annex including MEPFS rough-ins and exterior cladding.',
      4850000, '2026-08-15', '2027-01-30', null,
      pmUserId, 'Engr. Clarissa Reyes', 'Ongoing', 68
    ).lastInsertRowid);

    const p2 = Number(insertProject.run(
      companyId, c2, 'PRJ-2026-002',
      'Lim 3-Storey Modern Tropical Residence',
      'Alabang Hills, Muntinlupa City',
      'Turnkey residential construction: excavation, structural frame, architectural finishes, and perimeter fencing.',
      6200000, '2026-09-01', '2027-03-15', null,
      demoUserId, 'Engr. Marco Villanueva', 'Ongoing', 42
    ).lastInsertRowid);

    const p3 = Number(insertProject.run(
      companyId, c3, 'PRJ-2026-003',
      'Calamba Cold Storage Slab & Loading Dock Rehab',
      'Calamba, Laguna',
      'High-load epoxy warehouse floor slab restoration and 4-bay hydraulic dock leveler civil works.',
      1980000, '2026-06-01', '2026-10-15', '2026-10-12',
      pmUserId, 'Engr. Clarissa Reyes', 'Completed', 100
    ).lastInsertRowid);

    // Demo Milestones (with start_date and sequential dependencies for Gantt scheduling)
    const insertMs = db.prepare(`
      INSERT INTO project_milestones (company_id, project_id, title, description, start_date, due_date, weight_pct, status, depends_on_milestone_id, completed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const p1m1 = Number(insertMs.run(companyId, p1, 'Site Clearing & Foundation Footings', 'Excavation, rebar fabrication, and concrete pouring for isolated footings', '2026-08-15', '2026-09-15', 25, 'Completed', null, '2026-09-14').lastInsertRowid);
    const p1m2 = Number(insertMs.run(companyId, p1, 'Structural Frame & 2F Decking', 'Columns, girders, and second floor suspended slab', '2026-09-16', '2026-11-10', 35, 'Completed', p1m1, '2026-11-12').lastInsertRowid);
    const p1m3 = Number(insertMs.run(companyId, p1, 'MEPFS Rough-Ins & Masonry', 'Electrical conduits, sanitary lines, and CHB wall partitions', '2026-11-11', '2026-12-20', 25, 'In Progress', p1m2, null).lastInsertRowid);
    insertMs.run(companyId, p1, 'Architectural Finishes & Turnover', 'Tiling, painting, storefront glazing, and punchlist', '2026-12-21', '2027-01-30', 15, 'Pending', p1m3, null);

    const p2m1 = Number(insertMs.run(companyId, p2, 'Substructure & Tie Beams', 'Footing, column starters, and ground tie beams', '2026-09-01', '2026-10-25', 30, 'Completed', null, '2026-10-24').lastInsertRowid);
    const p2m2 = Number(insertMs.run(companyId, p2, '2F & 3F Structural Framing', 'Reinforced concrete columns, beams, and slabs', '2026-10-26', '2026-12-18', 35, 'Delayed', p2m1, null).lastInsertRowid);
    insertMs.run(companyId, p2, 'Roofing, Masonry & Interior Fit-Out', 'Roof trusses, waterproofing, plastering, and finishes', '2026-12-19', '2027-03-15', 35, 'Pending', p2m2, null);

    const p3m1 = Number(insertMs.run(companyId, p3, 'Concrete Slab Scarifying & Prep', 'Surface grinding, joint cutting, and vapor barrier', '2026-06-01', '2026-07-25', 40, 'Completed', null, '2026-07-23').lastInsertRowid);
    insertMs.run(companyId, p3, 'Epoxy Coating & Hydraulic Dock Levelers', 'High-load epoxy pour and 4-bay dock commissioning', '2026-07-26', '2026-10-15', 60, 'Completed', p3m1, '2026-10-12');

    // Demo Quotations
    const q1Res = db.prepare(`
      INSERT INTO quotations (
        company_id, client_id, project_id, quotation_no, issue_date, valid_until,
        title, description, language, subtotal, discount_type, discount_value, discount_amount,
        tax_rate, tax_amount, total_amount, terms, prepared_by, approved_by, status
      ) VALUES (?, ?, ?, 'QT-2026-001', '2026-08-01', '2026-08-31',
        'Westgrove Commercial Retail Annex — Civil & Structural Package',
        'Complete materials, labor, and equipment mobilization for 2-storey retail annex.',
        'en', 4330357.14, 'fixed', 0, 0, 12, 519642.86, 4850000.00,
        '40% Down Payment upon PO/NTP. Balance via monthly progress billing.',
        'Engr. Marco Villanueva', 'Atty. Ramon Bautista', 'Converted')
    `).run(companyId, c1, p1);
    const q1Id = Number(q1Res.lastInsertRowid);

    const insertQItem = db.prepare(`
      INSERT INTO quotation_items (quotation_id, item_type, description, unit, quantity, unit_price, line_total, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertQItem.run(q1Id, 'Material', 'Ready-Mix Concrete (3500 PSI) & Deformed Reinforcing Bars', 'cu.m', 180, 9500, 1710000, 1);
    insertQItem.run(q1Id, 'Material', 'Wide Flange Structural Steel & Metal Decking', 'lot', 1, 1120357.14, 1120357.14, 2);
    insertQItem.run(q1Id, 'Labor', 'Skilled Masonry, Carpentry & Steel Erection Crew', 'lot', 1, 980000, 980000, 3);
    insertQItem.run(q1Id, 'Equipment', 'Backhoe, Transit Mixer & Scaffolding Mobilization', 'lot', 1, 520000, 520000, 4);

    const q2Res = db.prepare(`
      INSERT INTO quotations (
        company_id, client_id, project_id, quotation_no, issue_date, valid_until,
        title, description, language, subtotal, discount_type, discount_value, discount_amount,
        tax_rate, tax_amount, total_amount, terms, prepared_by, approved_by, status
      ) VALUES (?, ?, ?, 'QT-2026-002', '2026-11-22', '2026-12-22',
        'Phase 2 Perimeter Fence & Covered Walkway Extension',
        'Paglalagay ng konkretong bakod at bubong para sa walkway ng Westgrove Annex.',
        'fil', 625000, 'percent', 4, 25000, 12, 72000, 672000,
        '50% Paunang Bayad; 50% sa pagkumpleto ng trabaho.',
        'Engr. Clarissa Reyes', '', 'Sent')
    `).run(companyId, c1, p1);
    const q2Id = Number(q2Res.lastInsertRowid);
    insertQItem.run(q2Id, 'Material', '6" Concrete Hollow Blocks, Cement & Washed Sand', 'lot', 1, 345000, 345000, 1);
    insertQItem.run(q2Id, 'Labor', 'Masonry, Welding & Roofing Installation Labor', 'lot', 1, 280000, 280000, 2);

    // Demo Invoices + Billings + Payments
    const inv1Res = db.prepare(`
      INSERT INTO invoices (
        company_id, client_id, project_id, quotation_id, invoice_no, billing_type, progress_pct,
        issue_date, due_date, payment_terms, subtotal, additional_charges, discount_amount,
        tax_rate, tax_amount, retention_rate, retention_amount, total_amount, amount_paid, status, notes
      ) VALUES (?, ?, ?, ?, 'INV-2026-001', 'Down Payment', 40, '2026-08-15', '2026-08-25', 'Due on Receipt',
        1732142.86, 0, 0, 12, 207857.14, 0, 0, 1940000.00, 1940000.00, 'Fully Paid', '40% mobilization down payment')
    `).run(companyId, c1, p1, q1Id);
    const inv1Id = Number(inv1Res.lastInsertRowid);
    db.prepare('INSERT INTO invoice_items (invoice_id, description, unit, quantity, unit_price, line_total, sort_order) VALUES (?, ?, ?, ?, ?, ?, 1)')
      .run(inv1Id, '40% Mobilization Down Payment — Westgrove Retail Annex', 'lot', 1, 1732142.86, 1732142.86);

    const inv2Res = db.prepare(`
      INSERT INTO invoices (
        company_id, client_id, project_id, quotation_id, invoice_no, billing_type, progress_pct,
        issue_date, due_date, payment_terms, subtotal, additional_charges, discount_amount,
        tax_rate, tax_amount, retention_rate, retention_amount, total_amount, amount_paid, status, notes
      ) VALUES (?, ?, ?, ?, 'INV-2026-002', 'Progress Billing', 30, '2026-11-15', '2026-11-30', 'Net 15 Days',
        1299107.14, 0, 0, 12, 155892.86, 10, 145500.00, 1309500.00, 650000.00, 'Partially Paid', 'Progress Billing #1 (30% accomplishment less 10% retention)')
    `).run(companyId, c1, p1, q1Id);
    const inv2Id = Number(inv2Res.lastInsertRowid);
    db.prepare('INSERT INTO invoice_items (invoice_id, description, unit, quantity, unit_price, line_total, sort_order) VALUES (?, ?, ?, ?, ?, ?, 1)')
      .run(inv2Id, 'Progress Billing #1 (30% Structural Framing Accomplished)', 'lot', 1, 1299107.14, 1299107.14);

    const inv3Res = db.prepare(`
      INSERT INTO invoices (
        company_id, client_id, project_id, quotation_id, invoice_no, billing_type, progress_pct,
        issue_date, due_date, payment_terms, subtotal, additional_charges, discount_amount,
        tax_rate, tax_amount, retention_rate, retention_amount, total_amount, amount_paid, status, notes
      ) VALUES (?, ?, ?, NULL, 'INV-2026-003', 'Progress Billing', 40, '2026-10-20', '2026-11-05', 'Net 15 Days',
        2214285.71, 0, 0, 12, 265714.29, 10, 248000.00, 2232000.00, 2232000.00, 'Fully Paid', 'Down payment + substructure billing for Lim Residence')
    `).run(companyId, c2, p2);
    const inv3Id = Number(inv3Res.lastInsertRowid);
    db.prepare('INSERT INTO invoice_items (invoice_id, description, unit, quantity, unit_price, line_total, sort_order) VALUES (?, ?, ?, ?, ?, ?, 1)')
      .run(inv3Id, 'Substructure & Ground Tie Beam Accomplishment (40%)', 'lot', 1, 2214285.71, 2214285.71);

    const inv4Res = db.prepare(`
      INSERT INTO invoices (
        company_id, client_id, project_id, quotation_id, invoice_no, billing_type, progress_pct,
        issue_date, due_date, payment_terms, subtotal, additional_charges, discount_amount,
        tax_rate, tax_amount, retention_rate, retention_amount, total_amount, amount_paid, status, notes
      ) VALUES (?, ?, ?, NULL, 'INV-2026-004', 'Final Billing', 100, '2026-10-15', '2026-10-30', 'Net 15 Days',
        1767857.14, 0, 0, 12, 212142.86, 0, 0, 1980000.00, 1980000.00, 'Fully Paid', 'Final turnover billing — Calamba Cold Storage')
    `).run(companyId, c3, p3);
    const inv4Id = Number(inv4Res.lastInsertRowid);
    db.prepare('INSERT INTO invoice_items (invoice_id, description, unit, quantity, unit_price, line_total, sort_order) VALUES (?, ?, ?, ?, ?, ?, 1)')
      .run(inv4Id, 'Final Contract Billing — Calamba Slab & Dock Levelers', 'lot', 1, 1767857.14, 1767857.14);

    const inv5Res = db.prepare(`
      INSERT INTO invoices (
        company_id, client_id, project_id, quotation_id, invoice_no, billing_type, progress_pct,
        issue_date, due_date, payment_terms, subtotal, additional_charges, discount_amount,
        tax_rate, tax_amount, retention_rate, retention_amount, total_amount, amount_paid, status, notes
      ) VALUES (?, ?, ?, NULL, 'INV-2026-005', 'Progress Billing', 20, '2026-11-10', '2026-11-25', 'Net 15 Days',
        1107142.86, 25000, 0, 12, 135857.14, 10, 126800.00, 1141200.00, 0, 'Overdue', '2F framing & change order waterproofing upgrade')
    `).run(companyId, c2, p2);
    const inv5Id = Number(inv5Res.lastInsertRowid);
    db.prepare('INSERT INTO invoice_items (invoice_id, description, unit, quantity, unit_price, line_total, sort_order) VALUES (?, ?, ?, ?, ?, ?, 1)')
      .run(inv5Id, '2nd Floor Structural Framing Progress Billing (20%)', 'lot', 1, 1107142.86, 1107142.86);

    // Billing ledger entries
    const insertBilling = db.prepare(`
      INSERT INTO billings (company_id, project_id, invoice_id, billing_no, billing_type, percentage_billed, gross_amount, retention_amount, net_payable, billing_date, remarks)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertBilling.run(companyId, p1, inv1Id, 'BILL-2026-001', 'Down Payment', 40, 1940000, 0, 1940000, '2026-08-15', 'Initial mobilization');
    insertBilling.run(companyId, p1, inv2Id, 'BILL-2026-002', 'Progress Billing', 30, 1455000, 145500, 1309500, '2026-11-15', 'Structural frame milestone');
    insertBilling.run(companyId, p2, inv3Id, 'BILL-2026-003', 'Progress Billing', 40, 2480000, 248000, 2232000, '2026-10-20', 'Substructure completion');
    insertBilling.run(companyId, p3, inv4Id, 'BILL-2026-004', 'Final Billing', 100, 1980000, 0, 1980000, '2026-10-15', 'Final acceptance');
    insertBilling.run(companyId, p2, inv5Id, 'BILL-2026-005', 'Progress Billing', 20, 1268000, 126800, 1141200, '2026-11-10', '2F framing billing');

    // Payments
    const insertPayment = db.prepare(`
      INSERT INTO payments (company_id, invoice_id, client_id, project_id, payment_no, payment_date, amount, payment_method, reference_no, received_by, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertPayment.run(companyId, inv1Id, c1, p1, 'PAY-2026-001', '2026-08-18', 1940000, 'Bank Transfer', 'BPI-99201841', 'Rafael Mendoza, CPA', 'Full down payment cleared');
    insertPayment.run(companyId, inv2Id, c1, p1, 'PAY-2026-002', '2026-11-24', 650000, 'Check', 'MBTC-0041928', 'Rafael Mendoza, CPA', 'Partial tranche for Progress Billing #1');
    insertPayment.run(companyId, inv3Id, c2, p2, 'PAY-2026-003', '2026-10-25', 2232000, 'Bank Transfer', 'BDO-77120495', 'Rafael Mendoza, CPA', 'Settled via wire transfer');
    insertPayment.run(companyId, inv4Id, c3, p3, 'PAY-2026-004', '2026-10-28', 1980000, 'Check', 'UBP-8831029', 'Rafael Mendoza, CPA', 'Final turnover settlement');

    // Expenses
    const insertExp = db.prepare(`
      INSERT INTO expenses (company_id, project_id, category_name, expense_ref, description, vendor_name, amount, expense_date, recorded_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertExp.run(companyId, p1, 'Construction Materials', 'EXP-2026-001', '850 bags Holcim Portland Cement & 16mm Rebars', 'Wilcon Builders Supply', 645000, '2026-09-02', 'Rafael Mendoza, CPA');
    insertExp.run(companyId, p1, 'Labor Expenses', 'EXP-2026-002', 'Structural Steel & Masonry Crew Payroll (Sept-Oct)', 'In-house Site Payroll', 492000, '2026-10-15', 'Rafael Mendoza, CPA');
    insertExp.run(companyId, p1, 'Equipment Rentals', 'EXP-2026-003', 'Boom Truck & Concrete Pump Rental (18 days)', 'Metro Crane & Pump Rentals', 218000, '2026-11-05', 'Engr. Clarissa Reyes');
    insertExp.run(companyId, p2, 'Construction Materials', 'EXP-2026-004', 'Ready-Mix Concrete 3500 PSI — Ground & 2F Pour', 'Republic Cement & Concrete', 785000, '2026-10-12', 'Rafael Mendoza, CPA');
    insertExp.run(companyId, p2, 'Labor Expenses', 'EXP-2026-005', 'Formworks & Rebar Crew Bi-Weekly Payroll', 'In-house Site Payroll', 364000, '2026-11-18', 'Rafael Mendoza, CPA');
    insertExp.run(companyId, p2, 'Transportation', 'EXP-2026-006', 'Hauling & Dump Truck Spoil Disposal (24 trips)', 'Cavite Haulers Co.', 96000, '2026-11-22', 'Engr. Marco Villanueva');
    insertExp.run(companyId, p3, 'Construction Materials', 'EXP-2026-007', 'Industrial Epoxy Topping & Joint Sealants', 'Sika Philippines Dist.', 540000, '2026-08-20', 'Rafael Mendoza, CPA');
    insertExp.run(companyId, p3, 'Labor Expenses', 'EXP-2026-008', 'Dock Leveler Welding & Slab Finishing Crew', 'In-house Site Payroll', 415000, '2026-09-30', 'Rafael Mendoza, CPA');
    insertExp.run(companyId, p3, 'Administrative Expenses', 'EXP-2026-009', 'PEZA Gate Pass, Safety Permits & Testing', 'Laguna Industrial Admin', 68000, '2026-07-10', 'Rafael Mendoza, CPA');

    // Project Progress Reports & Activities
    const prog1 = Number(db.prepare(`
      INSERT INTO project_progress (company_id, project_id, report_no, report_date, overall_pct, summary, weather_condition, workers_count, issues_delays, reported_by)
      VALUES (?, ?, 'PR-2026-014', '2026-12-01', 68, 'Completed second floor CHB perimeter walls and started electrical rough-in conduits on ground retail bays.', 'Sunny / Fair', 24, 'Minor 2-day delay on tempered glass storefront quotation from supplier.', 'Engr. Clarissa Reyes')
    `).run(companyId, p1).lastInsertRowid);

    const prog2 = Number(db.prepare(`
      INSERT INTO project_progress (company_id, project_id, report_no, report_date, overall_pct, summary, weather_condition, workers_count, issues_delays, reported_by)
      VALUES (?, ?, 'PR-2026-015', '2026-12-03', 42, '2F suspended slab curing completed; stripping formworks and commencing 3F column rebar splicing.', 'Light Rain PM', 19, 'Afternoon monsoon showers slowed exterior scaffolding erection.', 'Engr. Marco Villanueva')
    `).run(companyId, p2).lastInsertRowid);

    const insertAct = db.prepare(`
      INSERT INTO project_activities (company_id, project_id, progress_id, activity_date, title, description, status, delay_reason)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertAct.run(companyId, p1, prog1, '2026-12-01', 'Ground Floor Electrical Conduit Layout', 'Installed 25mm uPVC conduits and junction boxes for bays 1-4', 'Completed', '');
    insertAct.run(companyId, p1, prog1, '2026-12-02', 'Plastering of Interior Partition Walls', 'Skimcoat and cement plastering on east wing restrooms', 'On Track', '');
    insertAct.run(companyId, p1, prog1, '2026-12-03', 'Storefront Aluminum Mullion Delivery', 'Waiting for supplier anodized finish clearance', 'Delayed', 'Supplier mill backlog in Valenzuela');
    insertAct.run(companyId, p2, prog2, '2026-12-03', '3F Column Rebar Splicing', 'Tying 20mm main vertical bars and 10mm lateral ties', 'On Track', '');

    // Demo Audit Log Entries (Multi-member accountability feed)
    const insertDemoAudit = db.prepare(`
      INSERT INTO audit_logs (company_id, user_id, user_email, action, entity_type, entity_id, details, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now', ?))
    `);
    insertDemoAudit.run(companyId, demoUserId, 'demo@buildtrack.ph', 'SEED_DEMO', 'company', String(companyId), 'Initialized BuildTrack PH demonstration company workspace', '-72 hours');
    insertDemoAudit.run(companyId, demoUserId, 'demo@buildtrack.ph', 'CREATE_PROJECT', 'project', String(p1), 'PRJ-2026-001 · Westgrove Commercial Retail Annex', '-60 hours');
    insertDemoAudit.run(companyId, pmUserId, 'pm@maharlikabuilders.ph', 'CREATE_QUOTATION', 'quotation', String(q1Id), 'QT-2026-001 · Phase 2 Structural & Architectural Works', '-48 hours');
    insertDemoAudit.run(companyId, accUserId, 'accounting@maharlikabuilders.ph', 'CREATE_INVOICE', 'invoice', String(inv1Id), 'INV-2026-001 · Down Payment (₱1,940,000.00)', '-36 hours');
    insertDemoAudit.run(companyId, accUserId, 'accounting@maharlikabuilders.ph', 'RECORD_PAYMENT', 'payment', '1', 'PAY-2026-001 · ₱1,940,000.00 (Bank Transfer)', '-24 hours');
    insertDemoAudit.run(companyId, pmUserId, 'pm@maharlikabuilders.ph', 'CREATE_EXPENSE', 'expense', '1', 'EXP-2026-001 · Construction Materials (₱485,000.00)', '-14 hours');
    insertDemoAudit.run(companyId, pmUserId, 'pm@maharlikabuilders.ph', 'LOG_PROGRESS', 'progress', String(prog2), 'PR-2026-015 · 42% completion', '-5 hours');
    insertDemoAudit.run(companyId, accUserId, 'accounting@maharlikabuilders.ph', 'CREATE_INVOICE', 'invoice', String(inv2Id), 'INV-2026-002 · Progress Billing (₱1,309,500.00)', '-2 hours');
  }

  // Idempotent backfill for existing demo database if it only had SEED_DEMO
  const demoCompany = db.prepare('SELECT id FROM companies WHERE is_demo = 1 LIMIT 1').get() as { id: number } | undefined;
  if (demoCompany) {
    const demoAuditCount = (db.prepare('SELECT COUNT(*) as c FROM audit_logs WHERE company_id = ?').get(demoCompany.id) as { c: number }).c;
    if (demoAuditCount <= 1) {
      const demoOwner = db.prepare("SELECT id, email FROM users WHERE email = 'demo@buildtrack.ph'").get() as { id: number; email: string } | undefined;
      const demoPm = db.prepare("SELECT id, email FROM users WHERE email = 'pm@maharlikabuilders.ph'").get() as { id: number; email: string } | undefined;
      const demoAcc = db.prepare("SELECT id, email FROM users WHERE email = 'accounting@maharlikabuilders.ph'").get() as { id: number; email: string } | undefined;
      const firstProj = db.prepare('SELECT id, project_ref, title FROM projects WHERE company_id = ? ORDER BY id ASC LIMIT 1').get(demoCompany.id) as any;
      const firstInv = db.prepare('SELECT id, invoice_no, billing_type, total_amount FROM invoices WHERE company_id = ? ORDER BY id ASC LIMIT 1').get(demoCompany.id) as any;
      const firstExp = db.prepare('SELECT id, expense_ref, category_name, amount FROM expenses WHERE company_id = ? ORDER BY id ASC LIMIT 1').get(demoCompany.id) as any;

      const backfillAudit = db.prepare(`
        INSERT INTO audit_logs (company_id, user_id, user_email, action, entity_type, entity_id, details, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now', ?))
      `);
      if (demoOwner && firstProj) {
        backfillAudit.run(demoCompany.id, demoOwner.id, demoOwner.email, 'CREATE_PROJECT', 'project', String(firstProj.id), `${firstProj.project_ref} · ${firstProj.title}`, '-48 hours');
      }
      if (demoPm) {
        backfillAudit.run(demoCompany.id, demoPm.id, demoPm.email, 'CREATE_QUOTATION', 'quotation', '1', 'QT-2026-001 · Phase 2 Structural & Architectural Works', '-36 hours');
      }
      if (demoAcc && firstInv) {
        backfillAudit.run(demoCompany.id, demoAcc.id, demoAcc.email, 'CREATE_INVOICE', 'invoice', String(firstInv.id), `${firstInv.invoice_no} · ${firstInv.billing_type}`, '-24 hours');
      }
      if (demoPm && firstExp) {
        backfillAudit.run(demoCompany.id, demoPm.id, demoPm.email, 'CREATE_EXPENSE', 'expense', String(firstExp.id), `${firstExp.expense_ref} · ${firstExp.category_name} (₱${Number(firstExp.amount).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`, '-12 hours');
      }
      if (demoPm) {
        backfillAudit.run(demoCompany.id, demoPm.id, demoPm.email, 'LOG_PROGRESS', 'progress', '1', 'PR-2026-015 · 42% completion', '-4 hours');
      }
    }

    // Idempotent backfill for milestone start_date and dependency chains in existing demo DB
    const demoProjects = db.prepare('SELECT id, start_date FROM projects WHERE company_id = ?').all(demoCompany.id) as { id: number; start_date: string }[];
    for (const dp of demoProjects) {
      const pMs = db.prepare('SELECT id, start_date, due_date, depends_on_milestone_id FROM project_milestones WHERE project_id = ? AND company_id = ? ORDER BY due_date ASC, id ASC').all(dp.id, demoCompany.id) as any[];
      let prevId: number | null = null;
      let prevDue = dp.start_date;
      for (const m of pMs) {
        const needsStart = !m.start_date;
        const needsDep = prevId !== null && m.depends_on_milestone_id === null;
        if (needsStart || needsDep) {
          db.prepare(`
            UPDATE project_milestones
            SET start_date = COALESCE(NULLIF(start_date, ''), ?),
                depends_on_milestone_id = COALESCE(depends_on_milestone_id, ?)
            WHERE id = ?
          `).run(prevDue || m.due_date, prevId, m.id);
        }
        prevId = m.id;
        prevDue = m.due_date;
      }
    }
  }
}
