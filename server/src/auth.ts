import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { Request, Response, NextFunction } from 'express';
import { config } from './config.js';
import { db } from './db.js';

export interface AuthPayload {
  userId: string;
  email: string;
  role: 'merchant' | 'admin';
  tokenVersion: number;
}

export interface AuthedRequest extends Request {
  user?: AuthPayload;
}

// Precomputed dummy bcrypt hash used for constant-time rejection when email is not found
const DUMMY_PASSWORD_HASH = bcrypt.hashSync('ledgerflow-dummy-constant-time-check', 12);

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function dummyPasswordVerify(password: string): Promise<void> {
  await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
}

export function signToken(payload: AuthPayload): string {
  const expiresIn = payload.role === 'admin' ? '12h' : '24h';
  return jwt.sign(
    {
      sub: payload.userId,
      email: payload.email,
      role: payload.role,
      tv: payload.tokenVersion,
    },
    config.jwtSecret,
    {
      algorithm: 'HS256',
      issuer: config.jwtIssuer,
      audience: config.jwtAudience,
      expiresIn,
    }
  );
}

export function setSessionCookie(res: Response, token: string, role: 'merchant' | 'admin'): void {
  const maxAge = role === 'admin' ? 12 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
  res.cookie(config.cookieName, token, {
    httpOnly: true,
    sameSite: config.cookieSameSite,
    secure: config.cookieSameSite === 'none' ? true : config.cookieSecure,
    path: '/',
    maxAge,
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(config.cookieName, {
    httpOnly: true,
    sameSite: config.cookieSameSite,
    secure: config.cookieSameSite === 'none' ? true : config.cookieSecure,
    path: '/',
  });
}

function extractToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const bearer = header.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookieToken = req.cookies?.[config.cookieName];
  if (typeof cookieToken === 'string' && cookieToken.length > 0) {
    return cookieToken;
  }
  return null;
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  try {
    const decoded = jwt.verify(token, config.jwtSecret, {
      algorithms: ['HS256'],
      issuer: config.jwtIssuer,
      audience: config.jwtAudience,
    }) as { sub?: string; email?: string; tv?: number };

    if (!decoded.sub || typeof decoded.tv !== 'number') {
      res.status(401).json({ error: 'Invalid session token' });
      return;
    }

    // Re-verify live user record, role, and token_version so revocation & role changes take effect immediately
    const liveUser = db
      .prepare('SELECT id, email, role, token_version FROM users WHERE id = ?')
      .get(decoded.sub) as
      | { id: string; email: string; role: 'merchant' | 'admin'; token_version: number }
      | undefined;

    if (!liveUser || liveUser.token_version !== decoded.tv) {
      clearSessionCookie(res);
      res.status(401).json({ error: 'Session expired or revoked. Please sign in again.' });
      return;
    }

    req.user = {
      userId: liveUser.id,
      email: liveUser.email,
      role: liveUser.role,
      tokenVersion: liveUser.token_version,
    };
    next();
  } catch {
    clearSessionCookie(res);
    res.status(401).json({ error: 'Invalid or expired session token' });
  }
}

export function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user || req.user.role !== 'admin') {
    res.status(403).json({ error: 'Platform administrator access required' });
    return;
  }
  next();
}
