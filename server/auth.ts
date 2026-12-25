import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { pool } from './db.js';

export type UserRole = 'admin' | 'user';

export interface AuthenticatedUser {
  id: string;
  identifier: string;
  email: string | null;
  username: string | null;
  displayName: string;
  role: UserRole;
  owntracksToken: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      sessionToken?: string;
    }
  }
}

export const SESSION_COOKIE_NAME = 'lorgatrip_session';
const SESSION_TTL_MS = 90 * 24 * 60 * 60 * 1000; // 90 jours

export function normalizeIdentifier(raw: string): string {
  return raw.trim().toLowerCase();
}

export function generateToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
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

  try {
    const expected = Buffer.from(keyHex, 'hex');
    const actual = crypto.scryptSync(password, salt, expected.length);
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function isSecureCookie(): boolean {
  return process.env.NODE_ENV === 'production';
}

export function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureCookie(),
    maxAge: SESSION_TTL_MS,
    path: '/',
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureCookie(),
    path: '/',
  });
}

export async function createSession(userId: string): Promise<string> {
  const token = generateToken(32);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await pool.query(
    'INSERT INTO sessions (token, user_id, expires_at) VALUES ($1, $2, $3)',
    [token, userId, expiresAt]
  );
  return token;
}

export async function deleteSession(token: string): Promise<void> {
  await pool.query('DELETE FROM sessions WHERE token = $1', [token]);
}

export async function deleteExpiredSessions(): Promise<void> {
  await pool.query('DELETE FROM sessions WHERE expires_at <= NOW()');
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof token !== 'string' || !token) {
    res.status(401).json({ error: 'Connexion requise.' });
    return;
  }

  try {
    const result = await pool.query<{
      id: string;
      identifier: string;
      email: string | null;
      username: string | null;
      display_name: string;
      role: string;
      owntracks_token: string;
    }>(
      `SELECT u.id, u.identifier, u.email, u.username, u.display_name, u.role, u.owntracks_token
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = $1 AND s.expires_at > NOW()`,
      [token]
    );

    const row = result.rows[0];
    if (!row) {
      clearSessionCookie(res);
      res.status(401).json({ error: 'Session expirée, veuillez vous reconnecter.' });
      return;
    }

    req.sessionToken = token;
    req.user = {
      id: row.id,
      identifier: row.identifier,
      email: row.email,
      username: row.username,
      displayName: row.display_name,
      role: row.role === 'admin' ? 'admin' : 'user',
      owntracksToken: row.owntracks_token,
    };
    next();
  } catch (err) {
    next(err);
  }
}

export function requireAdmin(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    res.status(401).json({ error: 'Connexion requise.' });
    return;
  }
  if (req.user.role !== 'admin') {
    res.status(403).json({ error: 'Accès réservé à l’administrateur.' });
    return;
  }
  next();
}
