import { Router } from 'express';
import crypto from 'node:crypto';
import { db, createDatabaseBackup } from './db.ts';
import { hashPassword, verifyPassword, signToken } from './auth-utils.ts';
import {
  authRateLimit,
  requireAuth,
  requirePermission,
  requireSuperAdmin,
  logAudit,
  getCompanySubscriptionStatus,
  type AuthedRequest,
} from './middleware.ts';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

export const authAdminRouter = Router();

const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
let cachedCerts: { certs: Record<string, string>; expiresAt: number; fetchedAt: number } | null = null;

async function getFirebasePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && now < cachedCerts.expiresAt) {
    return cachedCerts.certs;
  }
  const res = await fetch(FIREBASE_CERTS_URL);
  if (!res.ok) {
    throw new Error(`Unable to fetch Google public certificates (${res.status})`);
  }
  const certs = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600_000;
  cachedCerts = {
    certs,
    expiresAt: now + Math.max(60_000, maxAgeMs),
    fetchedAt: now,
  };
  return certs;
}

function decodeBase64UrlJson(segment: string): any {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  return JSON.parse(Buffer.from(padded, 'base64').toString('utf8'));
}

async function verifyFirebaseIdToken(idToken: string): Promise<{
  sub: string;
  email: string;
  email_verified: boolean;
  name?: string;
}> {
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed Firebase ID token.');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlJson(headerB64);
  const payload = decodeBase64UrlJson(payloadB64);

  if (header?.alg !== 'RS256' || typeof header?.kid !== 'string') {
    throw new Error('Unsupported Firebase token header.');
  }

  let certs = await getFirebasePublicCerts(false);
  let certPem = certs[header.kid];
  if (!certPem && (!cachedCerts || Date.now() - cachedCerts.fetchedAt > 60_000)) {
    certs = await getFirebasePublicCerts(true);
    certPem = certs[header.kid];
  }
  if (!certPem) {
    throw new Error('Invalid Firebase signing key.');
  }

  const sigNorm = sigB64.replace(/-/g, '+').replace(/_/g, '/');
  const sigPadded = sigNorm + '='.repeat((4 - (sigNorm.length % 4)) % 4);
  const signature = Buffer.from(sigPadded, 'base64');

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  if (!verifier.verify(certPem, signature)) {
    throw new Error('Invalid Firebase token signature.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const projectId = firebaseConfig.projectId;
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;

  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Firebase token has expired.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Invalid Firebase token issued-at timestamp.');
  }
  if (typeof payload.auth_time !== 'number' || payload.auth_time > nowSec + 300) {
    throw new Error('Invalid Firebase authentication time.');
  }
  if (payload.aud !== projectId || payload.iss !== expectedIssuer) {
    throw new Error('Firebase token audience or issuer mismatch.');
  }
  if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) {
    throw new Error('Invalid Firebase subject.');
  }
  if (typeof payload.email !== 'string' || !payload.email_verified) {
    throw new Error('A verified Google email address is required.');
  }

  return {
    sub: payload.sub,
    email: payload.email,
    email_verified: Boolean(payload.email_verified),
    name: typeof payload.name === 'string' ? payload.name : undefined,
  };
}

function getManilaToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date());
}

function buildAuthResponse(userId: number, activeCompanyId?: number | null) {
  const user = db.prepare(
    'SELECT id, email, full_name, phone, email_verified, is_super_admin, created_at FROM users WHERE id = ?'
  ).get(userId) as any;

  const memberships = db.prepare(`
    SELECT cu.company_id, cu.job_title, cu.status, c.name as company_name, c.is_demo, c.status as company_status,
           r.slug as role_slug, r.name as role_name
    FROM company_users cu
    JOIN companies c ON c.id = cu.company_id
    JOIN roles r ON r.id = cu.role_id
    WHERE cu.user_id = ? AND cu.status = 'active'
  `).all(userId) as any[];

  let companyId = activeCompanyId ?? (memberships[0]?.company_id ?? null);
  let company: any = null;
  let subscription: any = null;
  let permissions: string[] = [];
  let roleSlug = user.is_super_admin ? 'super_admin' : 'staff';
  let roleName = user.is_super_admin ? 'Super Admin' : 'Staff';

  if (companyId) {
    company = db.prepare('SELECT * FROM companies WHERE id = ?').get(companyId);
    const activeMembership = memberships.find((m) => m.company_id === companyId);
    if (activeMembership) {
      roleSlug = activeMembership.role_slug;
      roleName = activeMembership.role_name;
      const permRows = db.prepare(`
        SELECT p.slug FROM role_permissions rp
        JOIN permissions p ON p.id = rp.permission_id
        JOIN roles r ON r.id = rp.role_id
        WHERE r.slug = ?
      `).all(roleSlug) as { slug: string }[];
      permissions = permRows.map((p) => p.slug);
    }
    subscription = getCompanySubscriptionStatus(companyId);
  }

  const token = signToken({
    userId: user.id,
    email: user.email,
    companyId,
    isSuperAdmin: Boolean(user.is_super_admin),
  });

  return {
    token,
    user: {
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      phone: user.phone,
      emailVerified: Boolean(user.email_verified),
      isSuperAdmin: Boolean(user.is_super_admin),
      roleSlug,
      roleName,
      permissions,
    },
    company,
    memberships,
    subscription,
  };
}

// Public plans listing
authAdminRouter.get('/plans', (_req, res) => {
  const plans = db.prepare('SELECT * FROM subscription_plans WHERE is_active = 1 ORDER BY price_php ASC').all() as any[];
  res.json(
    plans.map((p) => ({
      ...p,
      features: JSON.parse(p.features_json || '[]'),
    }))
  );
});

// Register new user + company with 7-day free trial
authAdminRouter.post('/auth/register', authRateLimit(20, 60_000), (req, res) => {
  const {
    fullName,
    email,
    password,
    phone,
    companyName,
    tin,
    address,
    city,
    province,
    planSlug = 'starter',
  } = req.body || {};

  if (!fullName || !email || !password || !companyName) {
    return res.status(400).json({ error: 'Full name, email, password, and company name are required.' });
  }
  const normalizedEmail = String(email).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  if (String(password).length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const plan = db.prepare('SELECT * FROM subscription_plans WHERE slug = ?').get(String(planSlug)) as any
    || db.prepare('SELECT * FROM subscription_plans ORDER BY price_php ASC LIMIT 1').get() as any;
  const ownerRole = db.prepare('SELECT id FROM roles WHERE slug = ?').get('owner_admin') as { id: number };
  const verificationToken = crypto.randomBytes(20).toString('hex');

  try {
    db.exec('BEGIN');
    const userRes = db.prepare(`
      INSERT INTO users (email, password_hash, full_name, phone, email_verified, verification_token, is_super_admin)
      VALUES (?, ?, ?, ?, 0, ?, 0)
    `).run(normalizedEmail, hashPassword(String(password)), String(fullName).trim(), String(phone || ''), verificationToken);
    const userId = Number(userRes.lastInsertRowid);

    const compRes = db.prepare(`
      INSERT INTO companies (
        name, tin, address, city, province, phone, email, vat_registered, vat_rate,
        default_currency, timezone, date_format, document_language, status, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 12.0, 'PHP', 'Asia/Manila', 'DD/MM/YYYY', 'en', 'active', 0)
    `).run(
      String(companyName).trim(),
      String(tin || ''),
      String(address || ''),
      String(city || ''),
      String(province || ''),
      String(phone || ''),
      normalizedEmail
    );
    const companyId = Number(compRes.lastInsertRowid);

    db.prepare(`
      INSERT INTO company_users (company_id, user_id, role_id, job_title, status, joined_at)
      VALUES (?, ?, ?, 'Owner / Managing Director', 'active', datetime('now'))
    `).run(companyId, userId, ownerRole.id);

    const now = new Date();
    const trialEnd = new Date(now.getTime() + 7 * 86400000);
    db.prepare(`
      INSERT INTO subscriptions (company_id, plan_id, status, trial_ends_at, current_period_start, current_period_end, auto_renew)
      VALUES (?, ?, 'trialing', ?, ?, ?, 1)
    `).run(companyId, plan.id, trialEnd.toISOString(), now.toISOString(), trialEnd.toISOString());

    db.prepare(`
      INSERT INTO notifications (company_id, user_id, title, message, type)
      VALUES (?, ?, '7-Day Free Trial Started', ?, 'info')
    `).run(companyId, userId, `Welcome to BuildTrack PH! Your 7-day free trial on the ${plan.name} plan is active.`);

    db.exec('COMMIT');

    logAudit({
      companyId,
      userId,
      userEmail: normalizedEmail,
      action: 'REGISTER_COMPANY',
      entityType: 'company',
      entityId: companyId,
      details: `Registered ${companyName} on ${plan.name} 7-day trial`,
      ip: req.ip,
    });

    const payload = buildAuthResponse(userId, companyId);
    res.status(201).json({ ...payload, verificationToken });
  } catch (err: any) {
    try { db.exec('ROLLBACK'); } catch {}
    console.error('Registration failed:', err);
    res.status(500).json({ error: 'Unable to complete registration.' });
  }
});

// Login
authAdminRouter.post('/auth/login', authRateLimit(25, 60_000), (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }
  const normalizedEmail = String(email).trim().toLowerCase();
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(normalizedEmail) as any;
  if (!user || !verifyPassword(String(password), user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const membership = db.prepare(`
    SELECT cu.company_id, c.status as company_status
    FROM company_users cu
    JOIN companies c ON c.id = cu.company_id
    WHERE cu.user_id = ? AND cu.status = 'active'
    LIMIT 1
  `).get(user.id) as { company_id: number; company_status: string } | undefined;

  if (membership && membership.company_status === 'suspended' && !user.is_super_admin) {
    return res.status(403).json({ error: 'This company account has been suspended by platform administration.' });
  }

  logAudit({
    companyId: membership?.company_id ?? null,
    userId: user.id,
    userEmail: user.email,
    action: 'LOGIN',
    entityType: 'user',
    entityId: user.id,
    ip: req.ip,
  });

  res.json(buildAuthResponse(user.id, membership?.company_id ?? null));
});

// Google Sign-In via verified Firebase ID token
authAdminRouter.post('/auth/firebase', authRateLimit(25, 60_000), async (req, res) => {
  const { idToken, planSlug = 'starter' } = req.body || {};
  if (!idToken || typeof idToken !== 'string') {
    return res.status(400).json({ error: 'Firebase ID token is required.' });
  }

  let claims: { sub: string; email: string; email_verified: boolean; name?: string };
  try {
    claims = await verifyFirebaseIdToken(idToken);
  } catch (err: any) {
    return res.status(401).json({ error: err?.message || 'Unable to verify Google authentication.' });
  }

  const normalizedEmail = claims.email.trim().toLowerCase();
  const displayName = (claims.name && claims.name.trim()) ? claims.name.trim().slice(0, 150) : normalizedEmail.split('@')[0];
  const isDefaultSuperAdmin = normalizedEmail === 'markalfonjavierto@gmail.com';

  try {
    let user = db.prepare('SELECT * FROM users WHERE email = ?').get(normalizedEmail) as any;

    if (!user) {
      db.exec('BEGIN');
      const userRes = db.prepare(`
        INSERT INTO users (email, password_hash, full_name, phone, email_verified, verification_token, is_super_admin)
        VALUES (?, ?, ?, '', 1, NULL, ?)
      `).run(
        normalizedEmail,
        hashPassword(crypto.randomBytes(24).toString('hex')),
        displayName,
        isDefaultSuperAdmin ? 1 : 0
      );
      const createdUserId = Number(userRes.lastInsertRowid);
      db.exec('COMMIT');
      user = db.prepare('SELECT * FROM users WHERE id = ?').get(createdUserId) as any;
    } else if (!user.email_verified || (isDefaultSuperAdmin && !user.is_super_admin)) {
      db.prepare(`
        UPDATE users
        SET email_verified = 1,
            verification_token = NULL,
            is_super_admin = CASE WHEN ? = 1 THEN 1 ELSE is_super_admin END,
            updated_at = datetime('now')
        WHERE id = ?
      `).run(isDefaultSuperAdmin ? 1 : 0, user.id);
      user = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as any;
    }

    let membership = db.prepare(`
      SELECT cu.company_id, c.status as company_status
      FROM company_users cu
      JOIN companies c ON c.id = cu.company_id
      WHERE cu.user_id = ? AND cu.status = 'active'
      LIMIT 1
    `).get(user.id) as { company_id: number; company_status: string } | undefined;

    if (membership && membership.company_status === 'suspended' && !user.is_super_admin) {
      return res.status(403).json({ error: 'This company account has been suspended by platform administration.' });
    }

    if (!membership) {
      const plan = (db.prepare('SELECT * FROM subscription_plans WHERE slug = ?').get(String(planSlug)) as any)
        || (db.prepare('SELECT * FROM subscription_plans ORDER BY price_php ASC LIMIT 1').get() as any);
      const ownerRole = db.prepare('SELECT id FROM roles WHERE slug = ?').get('owner_admin') as { id: number };
      const workspaceName = `${displayName}'s Builders`;

      db.exec('BEGIN');
      const compRes = db.prepare(`
        INSERT INTO companies (
          name, tin, address, city, province, phone, email, vat_registered, vat_rate,
          default_currency, timezone, date_format, document_language, status, is_demo
        ) VALUES (?, '', '', '', '', '', ?, 1, 12.0, 'PHP', 'Asia/Manila', 'DD/MM/YYYY', 'en', 'active', 0)
      `).run(workspaceName, normalizedEmail);
      const companyId = Number(compRes.lastInsertRowid);

      db.prepare(`
        INSERT INTO company_users (company_id, user_id, role_id, job_title, status, joined_at)
        VALUES (?, ?, ?, 'Owner / Managing Director', 'active', datetime('now'))
      `).run(companyId, user.id, ownerRole.id);

      const now = new Date();
      const trialEnd = new Date(now.getTime() + 7 * 86400000);
      db.prepare(`
        INSERT INTO subscriptions (company_id, plan_id, status, trial_ends_at, current_period_start, current_period_end, auto_renew)
        VALUES (?, ?, 'trialing', ?, ?, ?, 1)
      `).run(companyId, plan.id, trialEnd.toISOString(), now.toISOString(), trialEnd.toISOString());

      db.prepare(`
        INSERT INTO notifications (company_id, user_id, title, message, type)
        VALUES (?, ?, '7-Day Free Trial Started', ?, 'info')
      `).run(companyId, user.id, `Welcome to BuildTrack PH! Your 7-day free trial on the ${plan.name} plan is active.`);

      db.exec('COMMIT');
      membership = { company_id: companyId, company_status: 'active' };
    }

    logAudit({
      companyId: membership.company_id,
      userId: user.id,
      userEmail: user.email,
      action: 'GOOGLE_FIREBASE_LOGIN',
      entityType: 'user',
      entityId: user.id,
      details: `Authenticated via Google Sign-In (UID: ${claims.sub})`,
      ip: req.ip,
    });

    const payload = buildAuthResponse(user.id, membership.company_id);
    return res.json({ ...payload, firebaseUid: claims.sub });
  } catch (err: any) {
    try { db.exec('ROLLBACK'); } catch {}
    console.error('Firebase auth error:', err);
    return res.status(500).json({ error: 'Unable to complete Google sign-in.' });
  }
});

// Get current session profile
authAdminRouter.get('/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json(buildAuthResponse(req.auth!.userId, req.auth!.companyId));
});

// Verify email
authAdminRouter.post('/auth/verify-email', requireAuth, (req: AuthedRequest, res) => {
  const { token } = req.body || {};
  const user = db.prepare('SELECT id, verification_token, email_verified FROM users WHERE id = ?').get(req.auth!.userId) as any;
  if (!user) return res.status(404).json({ error: 'User not found' });
  if (user.email_verified) return res.json({ verified: true });
  if (token && user.verification_token && token !== user.verification_token) {
    return res.status(400).json({ error: 'Invalid verification code' });
  }
  db.prepare('UPDATE users SET email_verified = 1, verification_token = NULL, updated_at = datetime(\'now\') WHERE id = ?')
    .run(req.auth!.userId);
  res.json({ verified: true });
});

// Forgot password (generates timed recovery code)
authAdminRouter.post('/auth/forgot-password', authRateLimit(10, 60_000), (req, res) => {
  const { email } = req.body || {};
  if (!email) return res.status(400).json({ error: 'Email is required.' });
  const normalized = String(email).trim().toLowerCase();
  const user = db.prepare('SELECT id FROM users WHERE email = ?').get(normalized) as { id: number } | undefined;
  if (!user) {
    return res.json({ message: 'If an account exists for that email, a recovery code has been generated.' });
  }
  const resetToken = crypto.randomInt(100000, 999999).toString();
  const expiresAt = new Date(Date.now() + 30 * 60_000).toISOString();
  db.prepare('UPDATE users SET reset_token = ?, reset_expires_at = ? WHERE id = ?').run(resetToken, expiresAt, user.id);
  res.json({
    message: 'Password recovery code issued (valid for 30 minutes).',
    previewCode: resetToken,
  });
});

// Reset password
authAdminRouter.post('/auth/reset-password', authRateLimit(15, 60_000), (req, res) => {
  const { email, code, newPassword } = req.body || {};
  if (!email || !code || !newPassword) {
    return res.status(400).json({ error: 'Email, recovery code, and new password are required.' });
  }
  if (String(newPassword).length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters.' });
  }
  const user = db.prepare('SELECT id, reset_token, reset_expires_at FROM users WHERE email = ?')
    .get(String(email).trim().toLowerCase()) as any;
  if (!user || !user.reset_token || user.reset_token !== String(code).trim()) {
    return res.status(400).json({ error: 'Invalid recovery code.' });
  }
  if (new Date(user.reset_expires_at).getTime() < Date.now()) {
    return res.status(400).json({ error: 'Recovery code has expired.' });
  }
  db.prepare('UPDATE users SET password_hash = ?, reset_token = NULL, reset_expires_at = NULL, updated_at = datetime(\'now\') WHERE id = ?')
    .run(hashPassword(String(newPassword)), user.id);
  res.json({ message: 'Password updated successfully. You can now sign in.' });
});

// Update current user profile
authAdminRouter.put('/auth/profile', requireAuth, (req: AuthedRequest, res) => {
  const { fullName, phone, currentPassword, newPassword } = req.body || {};
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.auth!.userId) as any;
  if (!user) return res.status(404).json({ error: 'User not found' });

  if (newPassword) {
    if (!currentPassword || !verifyPassword(String(currentPassword), user.password_hash)) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }
    if (String(newPassword).length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters.' });
    }
    db.prepare('UPDATE users SET password_hash = ?, updated_at = datetime(\'now\') WHERE id = ?')
      .run(hashPassword(String(newPassword)), user.id);
  }

  db.prepare('UPDATE users SET full_name = ?, phone = ?, updated_at = datetime(\'now\') WHERE id = ?')
    .run(String(fullName || user.full_name).trim(), String(phone ?? user.phone), user.id);

  res.json(buildAuthResponse(user.id, req.auth!.companyId));
});

// Company Settings & Profile
authAdminRouter.get('/company', requireAuth, (req: AuthedRequest, res) => {
  if (!req.auth!.companyId) return res.status(404).json({ error: 'No active company' });
  const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(req.auth!.companyId);
  res.json(company);
});

authAdminRouter.put('/company', requireAuth, requirePermission('settings.manage'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const existing = db.prepare('SELECT * FROM companies WHERE id = ?').get(cid) as any;
  const b = req.body || {};
  db.prepare(`
    UPDATE companies SET
      name = ?, tin = ?, address = ?, city = ?, province = ?, region = ?, postal_code = ?,
      phone = ?, email = ?, website = ?, logo_data_url = ?, vat_registered = ?, vat_rate = ?,
      withholding_tax_rate = ?, date_format = ?, document_language = ?, quotation_prefix = ?,
      invoice_prefix = ?, default_terms = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    String(b.name || existing.name),
    String(b.tin ?? existing.tin),
    String(b.address ?? existing.address),
    String(b.city ?? existing.city),
    String(b.province ?? existing.province),
    String(b.region ?? existing.region),
    String(b.postal_code ?? existing.postal_code),
    String(b.phone ?? existing.phone),
    String(b.email ?? existing.email),
    String(b.website ?? existing.website),
    String(b.logo_data_url ?? existing.logo_data_url),
    b.vat_registered !== undefined ? (b.vat_registered ? 1 : 0) : existing.vat_registered,
    b.vat_rate !== undefined ? Number(b.vat_rate) : existing.vat_rate,
    b.withholding_tax_rate !== undefined ? Number(b.withholding_tax_rate) : existing.withholding_tax_rate,
    String(b.date_format || existing.date_format),
    String(b.document_language || existing.document_language),
    String(b.quotation_prefix || existing.quotation_prefix),
    String(b.invoice_prefix || existing.invoice_prefix),
    String(b.default_terms ?? existing.default_terms),
    cid
  );
  logAudit({ companyId: cid, userId: req.auth!.userId, userEmail: req.auth!.email, action: 'UPDATE_COMPANY', entityType: 'company', entityId: cid });
  res.json(db.prepare('SELECT * FROM companies WHERE id = ?').get(cid));
});

// Team / Employee Management (RBAC)
authAdminRouter.get('/team', requireAuth, requirePermission('settings.manage'), (req: AuthedRequest, res) => {
  const members = db.prepare(`
    SELECT cu.id, cu.user_id, cu.job_title, cu.status, cu.joined_at,
           u.email, u.full_name, u.phone, r.id as role_id, r.slug as role_slug, r.name as role_name
    FROM company_users cu
    JOIN users u ON u.id = cu.user_id
    JOIN roles r ON r.id = cu.role_id
    WHERE cu.company_id = ?
    ORDER BY cu.id ASC
  `).all(req.auth!.companyId!);
  const roles = db.prepare('SELECT * FROM roles ORDER BY id ASC').all();
  res.json({ members, roles });
});

authAdminRouter.post('/team', requireAuth, requirePermission('settings.manage'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const sub = getCompanySubscriptionStatus(cid);
  const currentCount = (db.prepare("SELECT COUNT(*) as c FROM company_users WHERE company_id = ? AND status = 'active'").get(cid) as { c: number }).c;
  if (sub?.max_users && currentCount >= sub.max_users) {
    return res.status(403).json({
      error: `Your ${sub.plan_name} plan supports up to ${sub.max_users} team members. Upgrade to add more employees.`,
    });
  }

  const { fullName, email, password, phone, roleSlug, jobTitle } = req.body || {};
  if (!fullName || !email || !password || !roleSlug) {
    return res.status(400).json({ error: 'Full name, email, password, and role are required.' });
  }
  const role = db.prepare('SELECT id FROM roles WHERE slug = ?').get(String(roleSlug)) as { id: number } | undefined;
  if (!role) return res.status(400).json({ error: 'Invalid role selected.' });

  const normalized = String(email).trim().toLowerCase();
  let user = db.prepare('SELECT id FROM users WHERE email = ?').get(normalized) as { id: number } | undefined;

  try {
    db.exec('BEGIN');
    if (!user) {
      const uRes = db.prepare(
        'INSERT INTO users (email, password_hash, full_name, phone, email_verified) VALUES (?, ?, ?, ?, 1)'
      ).run(normalized, hashPassword(String(password)), String(fullName).trim(), String(phone || ''));
      user = { id: Number(uRes.lastInsertRowid) };
    }
    const existingMember = db.prepare('SELECT id FROM company_users WHERE company_id = ? AND user_id = ?').get(cid, user.id);
    if (existingMember) {
      db.exec('ROLLBACK');
      return res.status(409).json({ error: 'User is already a member of this company.' });
    }
    db.prepare(`
      INSERT INTO company_users (company_id, user_id, role_id, job_title, status, joined_at)
      VALUES (?, ?, ?, ?, 'active', datetime('now'))
    `).run(cid, user.id, role.id, String(jobTitle || ''));
    db.exec('COMMIT');

    logAudit({ companyId: cid, userId: req.auth!.userId, userEmail: req.auth!.email, action: 'ADD_TEAM_MEMBER', entityType: 'user', entityId: user.id, details: `${normalized} (${roleSlug})` });
    res.status(201).json({ ok: true });
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch {}
    res.status(500).json({ error: 'Failed to add team member' });
  }
});

authAdminRouter.put('/team/:memberId', requireAuth, requirePermission('settings.manage'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const memberId = Number(req.params.memberId);
  const { roleSlug, status, jobTitle } = req.body || {};
  const member = db.prepare('SELECT * FROM company_users WHERE id = ? AND company_id = ?').get(memberId, cid) as any;
  if (!member) return res.status(404).json({ error: 'Team member not found' });

  let roleId = member.role_id;
  if (roleSlug) {
    const r = db.prepare('SELECT id FROM roles WHERE slug = ?').get(String(roleSlug)) as { id: number } | undefined;
    if (r) roleId = r.id;
  }
  db.prepare('UPDATE company_users SET role_id = ?, status = ?, job_title = ? WHERE id = ? AND company_id = ?')
    .run(roleId, String(status || member.status), String(jobTitle ?? member.job_title), memberId, cid);
  res.json({ ok: true });
});

authAdminRouter.delete('/team/:memberId', requireAuth, requirePermission('settings.manage'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const memberId = Number(req.params.memberId);
  const member = db.prepare('SELECT * FROM company_users WHERE id = ? AND company_id = ?').get(memberId, cid) as any;
  if (!member) return res.status(404).json({ error: 'Team member not found' });
  if (member.user_id === req.auth!.userId) {
    return res.status(400).json({ error: 'You cannot remove your own account.' });
  }
  db.prepare('DELETE FROM company_users WHERE id = ? AND company_id = ?').run(memberId, cid);
  res.json({ ok: true });
});

// Audit Logs & Automated Backup
authAdminRouter.get('/audit-logs', requireAuth, requirePermission('settings.manage'), (req: AuthedRequest, res) => {
  const logs = db.prepare('SELECT * FROM audit_logs WHERE company_id = ? ORDER BY id DESC LIMIT 100').all(req.auth!.companyId!);
  res.json(logs);
});

authAdminRouter.post('/company/backup', requireAuth, requirePermission('settings.manage'), (req: AuthedRequest, res) => {
  const filePath = createDatabaseBackup('manual');
  logAudit({ companyId: req.auth!.companyId!, userId: req.auth!.userId, userEmail: req.auth!.email, action: 'MANUAL_BACKUP', entityType: 'system', details: filePath });
  res.json({ message: 'Database snapshot saved on server.', createdAt: new Date().toISOString() });
});

// Subscription & Support
authAdminRouter.get('/subscription', requireAuth, (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const current = getCompanySubscriptionStatus(cid);
  const plans = db.prepare('SELECT * FROM subscription_plans WHERE is_active = 1 ORDER BY price_php ASC').all() as any[];
  const payments = db.prepare(`
    SELECT sp.*, pl.name as plan_name
    FROM subscription_payments sp
    JOIN subscription_plans pl ON pl.id = sp.plan_id
    WHERE sp.company_id = ?
    ORDER BY sp.id DESC
  `).all(cid);
  const activeProjects = (db.prepare("SELECT COUNT(*) as c FROM projects WHERE company_id = ? AND status IN ('Planning', 'Ongoing', 'On Hold')").get(cid) as { c: number }).c;
  const activeUsers = (db.prepare("SELECT COUNT(*) as c FROM company_users WHERE company_id = ? AND status = 'active'").get(cid) as { c: number }).c;

  res.json({
    current,
    plans: plans.map((p) => ({ ...p, features: JSON.parse(p.features_json || '[]') })),
    payments,
    usage: { activeProjects, activeUsers },
  });
});

authAdminRouter.post('/subscription/change', requireAuth, requirePermission('subscription.manage'), (req: AuthedRequest, res) => {
  const cid = req.auth!.companyId!;
  const { planSlug, paymentMethod = 'GCash/Maya', referenceNo } = req.body || {};
  const plan = db.prepare('SELECT * FROM subscription_plans WHERE slug = ? AND is_active = 1').get(String(planSlug)) as any;
  if (!plan) return res.status(404).json({ error: 'Subscription plan not found.' });

  const now = new Date();
  const nextMonth = new Date(now.getTime() + 30 * 86400000);
  const currentSub = db.prepare('SELECT * FROM subscriptions WHERE company_id = ? ORDER BY id DESC LIMIT 1').get(cid) as any;

  db.exec('BEGIN');
  try {
    let subId: number;
    if (currentSub) {
      db.prepare(`
        UPDATE subscriptions SET plan_id = ?, status = 'active', current_period_start = ?, current_period_end = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(plan.id, now.toISOString(), nextMonth.toISOString(), currentSub.id);
      subId = currentSub.id;
    } else {
      const r = db.prepare(`
        INSERT INTO subscriptions (company_id, plan_id, status, current_period_start, current_period_end, auto_renew)
        VALUES (?, ?, 'active', ?, ?, 1)
      `).run(cid, plan.id, now.toISOString(), nextMonth.toISOString());
      subId = Number(r.lastInsertRowid);
    }

    const ref = referenceNo || `SUB-${getManilaToday().replace(/-/g, '')}-${crypto.randomInt(1000, 9999)}`;
    db.prepare(`
      INSERT INTO subscription_payments (company_id, subscription_id, plan_id, amount_php, payment_method, reference_no, status)
      VALUES (?, ?, ?, ?, ?, ?, 'paid')
    `).run(cid, subId, plan.id, plan.price_php, String(paymentMethod), ref);

    db.prepare(`
      INSERT INTO notifications (company_id, title, message, type)
      VALUES (?, 'Subscription Updated', ?, 'info')
    `).run(cid, `Your subscription is now active on the ${plan.name} plan (₱${plan.price_php}/month).`);

    db.exec('COMMIT');
    logAudit({ companyId: cid, userId: req.auth!.userId, userEmail: req.auth!.email, action: 'CHANGE_SUBSCRIPTION', entityType: 'subscription', entityId: subId, details: `${plan.name} via ${paymentMethod}` });
    res.json({ current: getCompanySubscriptionStatus(cid) });
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch {}
    res.status(500).json({ error: 'Unable to update subscription' });
  }
});

authAdminRouter.get('/support', requireAuth, (req: AuthedRequest, res) => {
  const rows = db.prepare('SELECT * FROM support_requests WHERE company_id = ? ORDER BY id DESC').all(req.auth!.companyId!);
  res.json(rows);
});

authAdminRouter.post('/support', requireAuth, (req: AuthedRequest, res) => {
  const { subject, message, priority = 'Normal' } = req.body || {};
  if (!subject || !message) return res.status(400).json({ error: 'Subject and message are required.' });
  const r = db.prepare(`
    INSERT INTO support_requests (company_id, user_id, subject, message, priority, status)
    VALUES (?, ?, ?, ?, ?, 'Open')
  `).run(req.auth!.companyId!, req.auth!.userId, String(subject), String(message), String(priority));
  res.status(201).json(db.prepare('SELECT * FROM support_requests WHERE id = ?').get(Number(r.lastInsertRowid)));
});

// ========================
// SUPER ADMIN CONSOLE APIs
// ========================
authAdminRouter.get('/admin/overview', requireAuth, requireSuperAdmin, (_req, res) => {
  const companies = db.prepare(`
    SELECT c.*,
           s.status as sub_status, s.trial_ends_at, s.current_period_end,
           sp.name as plan_name, sp.price_php, sp.slug as plan_slug,
           (SELECT COUNT(*) FROM projects p WHERE p.company_id = c.id) as project_count,
           (SELECT COUNT(*) FROM invoices i WHERE i.company_id = c.id) as invoice_count,
           (SELECT COUNT(*) FROM company_users cu WHERE cu.company_id = c.id) as user_count
    FROM companies c
    LEFT JOIN subscriptions s ON s.id = (SELECT id FROM subscriptions s2 WHERE s2.company_id = c.id ORDER BY id DESC LIMIT 1)
    LEFT JOIN subscription_plans sp ON sp.id = s.plan_id
    ORDER BY c.id DESC
  `).all() as any[];

  const plans = db.prepare('SELECT * FROM subscription_plans ORDER BY price_php ASC').all() as any[];
  const subPayments = db.prepare(`
    SELECT sp.*, c.name as company_name, pl.name as plan_name
    FROM subscription_payments sp
    JOIN companies c ON c.id = sp.company_id
    JOIN subscription_plans pl ON pl.id = sp.plan_id
    ORDER BY sp.id DESC LIMIT 100
  `).all();
  const supportRequests = db.prepare(`
    SELECT sr.*, c.name as company_name, u.email as user_email
    FROM support_requests sr
    JOIN companies c ON c.id = sr.company_id
    JOIN users u ON u.id = sr.user_id
    ORDER BY sr.id DESC
  `).all();

  const activeSubs = companies.filter((c) => c.status === 'active' && c.sub_status === 'active');
  const trialingSubs = companies.filter((c) => c.sub_status === 'trialing');
  const mrr = activeSubs.reduce((sum, c) => sum + Number(c.price_php || 0), 0);

  res.json({
    metrics: {
      totalCompanies: companies.length,
      activeSubscriptions: activeSubs.length,
      trialingSubscriptions: trialingSubs.length,
      suspendedCompanies: companies.filter((c) => c.status === 'suspended').length,
      mrrPhp: mrr,
      totalProjects: companies.reduce((s, c) => s + Number(c.project_count || 0), 0),
      totalInvoices: companies.reduce((s, c) => s + Number(c.invoice_count || 0), 0),
    },
    companies,
    plans: plans.map((p) => ({ ...p, features: JSON.parse(p.features_json || '[]') })),
    subPayments,
    supportRequests,
  });
});

authAdminRouter.put('/admin/companies/:id/status', requireAuth, requireSuperAdmin, (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const { status } = req.body || {};
  if (!['active', 'suspended'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status' });
  }
  db.prepare('UPDATE companies SET status = ?, updated_at = datetime(\'now\') WHERE id = ?').run(status, id);
  logAudit({ companyId: id, userId: req.auth!.userId, userEmail: req.auth!.email, action: `ADMIN_${status.toUpperCase()}`, entityType: 'company', entityId: id });
  res.json({ ok: true });
});

authAdminRouter.put('/admin/plans/:id', requireAuth, requireSuperAdmin, (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const { price_php, max_active_projects, max_users, is_active } = req.body || {};
  db.prepare(`
    UPDATE subscription_plans
    SET price_php = ?, max_active_projects = ?, max_users = ?, is_active = ?
    WHERE id = ?
  `).run(
    Number(price_php),
    max_active_projects === null || max_active_projects === '' ? null : Number(max_active_projects),
    max_users === null || max_users === '' ? null : Number(max_users),
    is_active ? 1 : 0,
    id
  );
  res.json({ ok: true });
});

authAdminRouter.put('/admin/support/:id', requireAuth, requireSuperAdmin, (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const { status, adminReply } = req.body || {};
  db.prepare('UPDATE support_requests SET status = ?, admin_reply = ?, updated_at = datetime(\'now\') WHERE id = ?')
    .run(String(status || 'Resolved'), String(adminReply || ''), id);
  res.json({ ok: true });
});
