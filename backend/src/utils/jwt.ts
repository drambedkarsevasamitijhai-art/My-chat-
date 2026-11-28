import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../config/env.ts';
import type { AccessTokenPayload } from '../types/index.ts';

export function signAccessToken(payload: Omit<AccessTokenPayload, 'type'>): string {
  const options: SignOptions = {
    expiresIn: env.jwtAccessExpiresIn as SignOptions['expiresIn'],
    issuer: 'vervechat-api',
    audience: 'vervechat-client',
  };
  return jwt.sign({ ...payload, type: 'access' }, env.jwtAccessSecret, options);
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const decoded = jwt.verify(token, env.jwtAccessSecret, {
    issuer: 'vervechat-api',
    audience: 'vervechat-client',
  }) as AccessTokenPayload;

  if (!decoded || decoded.type !== 'access' || !decoded.sub || !decoded.sessionId) {
    throw new Error('Invalid access token payload');
  }
  return decoded;
}

export function buildRefreshCookieHeader(token: string, maxAgeSeconds: number): string {
  const parts = [
    `vc_refresh=${encodeURIComponent(token)}`,
    'Path=/api/auth',
    `Max-Age=${maxAgeSeconds}`,
    'HttpOnly',
    'SameSite=None',
    'Secure',
    'Partitioned',
  ];
  return parts.join('; ');
}

export function buildClearRefreshCookieHeader(): string {
  return [
    'vc_refresh=',
    'Path=/api/auth',
    'Max-Age=0',
    'HttpOnly',
    'SameSite=None',
    'Secure',
    'Partitioned',
  ].join('; ');
}
