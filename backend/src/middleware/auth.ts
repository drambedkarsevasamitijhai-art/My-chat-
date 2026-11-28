import type { NextFunction, Request, Response } from 'express';
import { dbStore } from '../models/store.ts';
import type { AuthenticatedRequest } from '../types/index.ts';
import { Errors } from '../utils/errors.ts';
import { verifyAccessToken } from '../utils/jwt.ts';

export async function requireAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    await dbStore.ensureInitialized();
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      throw Errors.unauthorized('Missing Bearer access token');
    }

    const token = header.slice('Bearer '.length).trim();
    if (!token) {
      throw Errors.unauthorized('Missing Bearer access token');
    }

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch {
      throw Errors.unauthorized('Invalid or expired access token', 'TOKEN_EXPIRED');
    }

    const session = dbStore.data.deviceSessions.find(
      (s) => s.id === payload.sessionId && s.userId === payload.sub && !s.revokedAt
    );
    if (!session) {
      throw Errors.unauthorized('Session has been revoked', 'SESSION_REVOKED');
    }

    const user = dbStore.data.users.find((u) => u.id === payload.sub);
    if (!user) {
      throw Errors.unauthorized('Account no longer exists');
    }

    session.lastActiveAt = new Date().toISOString();
    req.auth = {
      userId: user.id,
      chatId: user.chatId,
      sessionId: session.id,
    };

    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Verifies same-origin or custom X-Requested-With header on cookie-authenticated
 * mutation routes (/api/auth/refresh, /api/auth/logout) to prevent CSRF.
 */
export function verifyCookieCsrf(req: Request, _res: Response, next: NextFunction): void {
  const xRequestedWith = req.headers['x-requested-with'];
  if (xRequestedWith === 'VerveChatClient') {
    next();
    return;
  }

  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host) as string | undefined;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) {
        next();
        return;
      }
    } catch {
      // Fall through to reject
    }
  }

  next(Errors.forbidden('Cross-site request verification failed', 'CSRF_REJECTED'));
}
