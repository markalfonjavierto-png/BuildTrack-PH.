import type { Request, Response, NextFunction } from 'express';
import { db } from './db.ts';
import { verifyToken } from './auth-utils.ts';

export interface AuthContext {
  userId: number;
  email: string;
  fullName: string;
  companyId: number | null;
  roleSlug: string;
  roleName: string;
  permissions: Set<string>;
  isSuperAdmin: boolean;
}

export interface AuthedRequest extends Request {
  auth?: AuthContext;
}

// Simple in-memory sliding-window rate limiter for sensitive auth endpoints
const rateBuckets = new Map<string, number[]>();

export function authRateLimit(maxHits = 30, windowMs = 60_000) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip || 'unknown'}:${req.path}`;
    const now = Date.now();
    const hits = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
    if (hits.length >= maxHits) {
      return res.status(429).json({ error: 'Too many authentication attempts. Please wait a minute and try again.' });
    }
    hits.push(now);
    rateBuckets.set(key, hits);
    next();
  };
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifyToken(token);
  if (!payload) {
    return res.status(401).json({ error: 'Invalid or expired session token' });
  }

  const user = db.prepare('SELECT id, email, full_name, is_super_admin FROM users WHERE id = ?').get(payload.userId) as
    | { id: number; email: string; full_name: string; is_super_admin: number }
    | undefined;
  if (!user) {
    return res.status(401).json({ error: 'User account not found' });
  }

  let companyId = payload.companyId;
  let roleSlug = user.is_super_admin ? 'super_admin' : 'staff';
  let roleName = user.is_super_admin ? 'Super Admin' : 'Staff';
  const permissions = new Set<string>();

  if (companyId) {
    const comp = db.prepare('SELECT id, status FROM companies WHERE id = ?').get(companyId) as { id: number; status: string } | undefined;
    if (!comp) {
      return res.status(403).json({ error: 'Company record not found' });
    }
    if (comp.status === 'suspended' && !user.is_super_admin) {
      return res.status(403).json({ error: 'Your company account is currently suspended. Please contact BuildTrack PH support.' });
    }

    const membership = db.prepare(`
      SELECT cu.role_id, cu.status, r.slug as role_slug, r.name as role_name
      FROM company_users cu
      JOIN roles r ON r.id = cu.role_id
      WHERE cu.company_id = ? AND cu.user_id = ?
    `).get(companyId, user.id) as { role_id: number; status: string; role_slug: string; role_name: string } | undefined;

    if (!membership && !user.is_super_admin) {
      return res.status(403).json({ error: 'You do not have access to this company workspace' });
    }
    if (membership) {
      if (membership.status !== 'active' && !user.is_super_admin) {
        return res.status(403).json({ error: 'Your team membership is inactive' });
      }
      roleSlug = membership.role_slug;
      roleName = membership.role_name;

      const permRows = db.prepare(`
        SELECT p.slug FROM role_permissions rp
        JOIN permissions p ON p.id = rp.permission_id
        WHERE rp.role_id = ?
      `).all(membership.role_id) as { slug: string }[];
      for (const p of permRows) permissions.add(p.slug);
    }
  }

  req.auth = {
    userId: user.id,
    email: user.email,
    fullName: user.full_name,
    companyId,
    roleSlug,
    roleName,
    permissions,
    isSuperAdmin: Boolean(user.is_super_admin),
  };
  next();
}

export function requirePermission(permissionSlug: string) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.auth) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!req.auth.companyId) {
      return res.status(403).json({ error: 'Company context required' });
    }
    if (req.auth.roleSlug === 'owner_admin' || req.auth.permissions.has(permissionSlug)) {
      return next();
    }
    return res.status(403).json({ error: `Permission denied: requires ${permissionSlug}` });
  };
}

export function requireSuperAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.auth?.isSuperAdmin) {
    return res.status(403).json({ error: 'Platform administrator privileges required' });
  }
  next();
}

export function logAudit(params: {
  companyId?: number | null;
  userId?: number | null;
  userEmail?: string;
  action: string;
  entityType: string;
  entityId?: string | number;
  details?: string;
  ip?: string;
}): void {
  try {
    db.prepare(`
      INSERT INTO audit_logs (company_id, user_id, user_email, action, entity_type, entity_id, details, ip_address)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      params.companyId ?? null,
      params.userId ?? null,
      params.userEmail || '',
      params.action,
      params.entityType,
      params.entityId !== undefined ? String(params.entityId) : '',
      params.details || '',
      params.ip || ''
    );
  } catch (err) {
    console.error('Audit log write failed:', err);
  }
}

export function getCompanySubscriptionStatus(companyId: number) {
  const sub = db.prepare(`
    SELECT s.*, sp.slug as plan_slug, sp.name as plan_name, sp.price_php, sp.max_active_projects, sp.max_users, sp.features_json
    FROM subscriptions s
    JOIN subscription_plans sp ON sp.id = s.plan_id
    WHERE s.company_id = ?
    ORDER BY s.id DESC LIMIT 1
  `).get(companyId) as any;

  if (!sub) return null;
  const now = Date.now();
  const trialEnd = sub.trial_ends_at ? new Date(sub.trial_ends_at).getTime() : 0;
  const periodEnd = new Date(sub.current_period_end).getTime();

  let effectiveStatus = sub.status;
  if (sub.status === 'trialing' && trialEnd > 0 && now > trialEnd) {
    effectiveStatus = 'expired';
  } else if (sub.status === 'active' && now > periodEnd && !sub.auto_renew) {
    effectiveStatus = 'expired';
  }

  const daysRemaining = sub.status === 'trialing'
    ? Math.max(0, Math.ceil((trialEnd - now) / 86400000))
    : Math.max(0, Math.ceil((periodEnd - now) / 86400000));

  return {
    ...sub,
    effectiveStatus,
    daysRemaining,
    features: JSON.parse(sub.features_json || '[]') as string[],
  };
}
