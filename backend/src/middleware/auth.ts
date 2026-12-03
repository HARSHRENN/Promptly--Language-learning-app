import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { getDb } from '../db/database.js';
import { demoEnabled, isProduction } from '../config.js';

export interface AuthPayload {
  userId: number;
  email: string;
  sessionId: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthPayload;
    }
  }
}

export function getJwtSecret(): string {
  if (isProduction() && (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)) {
    throw new Error('Production JWT_SECRET is missing or too short');
  }
  return process.env.JWT_SECRET || 'promptly-super-secret-dev-key-change-in-prod';
}

export function signToken(payload: Pick<AuthPayload, 'userId' | 'email'>): string {
  const secret = getJwtSecret();
  const id = randomUUID();
  const db = getDb();
  db.prepare('DELETE FROM auth_sessions WHERE expires_at <= ?').run(Date.now());
  db.prepare('INSERT INTO auth_sessions (id, user_id, expires_at) VALUES (?, ?, ?)')
    .run(id, payload.userId, Date.now() + 7 * 86400000);
  return jwt.sign(payload, secret, { expiresIn: '7d', algorithm: 'HS256', issuer: 'promptly-api', audience: 'promptly-app', jwtid: id });
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  let decoded: { userId: number; email: string; jti: string };
  try {
    const claims = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'], issuer: 'promptly-api', audience: 'promptly-app' });
    if (typeof claims === 'string' || !Number.isSafeInteger(claims.userId) || typeof claims.email !== 'string' || typeof claims.jti !== 'string') {
      throw new Error('Invalid token claims');
    }
    decoded = { userId: claims.userId, email: claims.email, jti: claims.jti };
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
    return;
  }
  try {
    const session = getDb().prepare(`SELECT s.id FROM auth_sessions s JOIN users u ON u.id = s.user_id
      WHERE s.id = ? AND s.user_id = ? AND s.expires_at > ? AND u.email = ?`)
      .get(decoded.jti, decoded.userId, Date.now(), decoded.email);
    if (!session || (!demoEnabled() && decoded.email === 'alex@promptly.app')) {
      res.status(401).json({ error: 'Invalid or expired token' });
      return;
    }
  } catch {
    // A hosted database outage must not be mistaken for revoked credentials.
    res.status(503).json({ error: 'Account service is temporarily unavailable. Please try again.' });
    return;
  }
  req.user = { userId: decoded.userId, email: decoded.email, sessionId: decoded.jti };
  next();
}
