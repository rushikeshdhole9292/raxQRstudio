import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db.ts';
import type { AdminRole } from '../src/types.ts';

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  return process.env.SESSION_SECRET?.trim() || EPHEMERAL_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function signSessionToken(sessionId: string, adminId: number): string {
  const payload = `${sessionId}.${adminId}`;
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

export function verifySignedSessionToken(token: string): { sessionId: string; adminId: number } | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [sessionId, adminIdStr, sig] = parts;
  const adminId = Number.parseInt(adminIdStr, 10);
  if (!sessionId || !Number.isFinite(adminId) || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`${sessionId}.${adminId}`)
    .digest('hex');

  const sigBuf = Buffer.from(sig, 'hex');
  const expBuf = Buffer.from(expectedSig, 'hex');
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  return { sessionId, adminId };
}

export interface AuthenticatedAdmin {
  id: number;
  email: string;
  name: string;
  role: AdminRole;
  sessionId: string;
}

export interface AuthRequest extends Request {
  admin?: AuthenticatedAdmin;
}

export const SESSION_COOKIE_NAME = 'raxqr_session';

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    if (key) out[key] = val;
  }
  return out;
}

export function setSessionCookie(req: Request, res: Response, token: string, maxAgeMs = 7 * 86400_000) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${Math.floor(maxAgeMs / 1000)}`,
  ];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [`${SESSION_COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function verifyCsrfIfCookieAuth(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (req.headers.authorization?.startsWith('Bearer ')) return true;
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') return true;
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
  if (origin && host) {
    try {
      const originUrl = new URL(origin);
      return originUrl.host === host;
    } catch {
      return false;
    }
  }
  return false;
}

export function requireAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  const bearer = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7).trim()
    : '';
  const cookies = parseCookieHeader(req.headers.cookie);
  const rawToken = bearer || cookies[SESSION_COOKIE_NAME] || '';

  if (!rawToken) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  if (!bearer && !verifyCsrfIfCookieAuth(req)) {
    return res.status(403).json({ error: 'CSRF check failed' });
  }

  const verified = verifySignedSessionToken(rawToken);
  if (!verified) {
    return res.status(401).json({ error: 'Invalid or expired session' });
  }

  const sessionRow = db
    .prepare(
      `SELECT s.id AS session_id, s.expires_at, s.revoked_at, u.id, u.email, u.name, u.role, u.is_active
       FROM admin_sessions s
       JOIN admin_users u ON u.id = s.admin_user_id
       WHERE s.id = ? AND s.admin_user_id = ?`
    )
    .get(verified.sessionId, verified.adminId) as
    | {
        session_id: string;
        expires_at: string;
        revoked_at: string | null;
        id: number;
        email: string;
        name: string;
        role: AdminRole;
        is_active: number;
      }
    | undefined;

  if (!sessionRow || sessionRow.revoked_at || !sessionRow.is_active) {
    return res.status(401).json({ error: 'Session revoked or user inactive' });
  }

  if (new Date(sessionRow.expires_at).getTime() < Date.now()) {
    return res.status(401).json({ error: 'Session expired' });
  }

  req.admin = {
    id: sessionRow.id,
    email: sessionRow.email,
    name: sessionRow.name,
    role: sessionRow.role,
    sessionId: sessionRow.session_id,
  };
  next();
}

export function requireRole(allowedRoles: AdminRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.admin) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!allowedRoles.includes(req.admin.role)) {
      return res.status(403).json({ error: 'Insufficient role permissions for this action' });
    }
    next();
  };
}

// ======================================================
// ISOLATED CARD / BUSINESS OWNER AUTHENTICATION
// Strictly separated from admin_users & admin tokens.
// Owner tokens use "own." prefix & "owner:" HMAC domain.
// ======================================================

export const OWNER_COOKIE_NAME = 'raxqr_owner_session';

export interface AuthenticatedOwner {
  id: number;
  email: string;
  name: string;
  business_name: string;
  sessionId: string;
}

export interface OwnerAuthRequest extends Request {
  owner?: AuthenticatedOwner;
}

export function signOwnerToken(sessionId: string, ownerId: number): string {
  const payload = `own.${sessionId}.${ownerId}`;
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(`owner:${sessionId}.${ownerId}`).digest('hex');
  return `${payload}.${sig}`;
}

export function verifySignedOwnerToken(token: string): { sessionId: string; ownerId: number } | null {
  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== 'own') return null;
  const [, sessionId, ownerIdStr, sig] = parts;
  const ownerId = Number.parseInt(ownerIdStr, 10);
  if (!sessionId || !Number.isFinite(ownerId) || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`owner:${sessionId}.${ownerId}`)
    .digest('hex');

  const sigBuf = Buffer.from(sig, 'hex');
  const expBuf = Buffer.from(expectedSig, 'hex');
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  return { sessionId, ownerId };
}

export function setOwnerSessionCookie(req: Request, res: Response, token: string, maxAgeMs = 7 * 86400_000) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    `${OWNER_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${Math.floor(maxAgeMs / 1000)}`,
  ];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearOwnerSessionCookie(req: Request, res: Response) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [`${OWNER_COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function resolveAuthenticatedOwner(req: Request): AuthenticatedOwner | null {
  const bearer = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7).trim()
    : '';
  const cookies = parseCookieHeader(req.headers.cookie);
  const rawToken = (bearer.startsWith('own.') ? bearer : '') || cookies[OWNER_COOKIE_NAME] || '';
  if (!rawToken) return null;

  if (!bearer.startsWith('own.') && !verifyCsrfIfCookieAuth(req)) {
    return null;
  }

  const verified = verifySignedOwnerToken(rawToken);
  if (!verified) return null;

  const row = db
    .prepare(
      `SELECT s.id AS session_id, s.expires_at, s.revoked_at,
              o.id, o.email, o.name, o.business_name, o.is_active
       FROM owner_sessions s
       JOIN card_owners o ON o.id = s.owner_id
       WHERE s.id = ? AND s.owner_id = ?`
    )
    .get(verified.sessionId, verified.ownerId) as
    | {
        session_id: string;
        expires_at: string;
        revoked_at: string | null;
        id: number;
        email: string;
        name: string;
        business_name: string;
        is_active: number;
      }
    | undefined;

  if (!row || row.revoked_at || !row.is_active) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) return null;

  return {
    id: row.id,
    email: row.email,
    name: row.name,
    business_name: row.business_name,
    sessionId: row.session_id,
  };
}

export function requireOwner(req: OwnerAuthRequest, res: Response, next: NextFunction) {
  const owner = resolveAuthenticatedOwner(req);
  if (!owner) {
    return res.status(401).json({ error: 'Card owner authentication required.' });
  }
  req.owner = owner;
  next();
}

