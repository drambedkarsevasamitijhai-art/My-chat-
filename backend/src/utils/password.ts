import argon2 from 'argon2';
import crypto from 'crypto';

const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19456, // 19 MiB (OWASP recommended baseline)
  timeCost: 2,
  parallelism: 1,
} as const;

export async function hashPassword(plain: string): Promise<string> {
  try {
    return await argon2.hash(plain, ARGON2_OPTIONS);
  } catch {
    // Fallback to Node built-in scrypt if native argon2 binary is unavailable
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
    return `scrypt$${salt}$${derived}`;
  }
}

export async function verifyPassword(hash: string, plain: string): Promise<boolean> {
  if (!hash || !plain) return false;
  if (hash.startsWith('scrypt$')) {
    const [, salt, keyHex] = hash.split('$');
    if (!salt || !keyHex) return false;
    const derived = crypto.scryptSync(plain, salt, 64);
    const stored = Buffer.from(keyHex, 'hex');
    if (derived.length !== stored.length) return false;
    return crypto.timingSafeEqual(derived, stored);
  }

  try {
    return await argon2.verify(hash, plain);
  } catch {
    return false;
  }
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function generateOpaqueToken(bytes = 48): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function generateRecoveryCode(): string {
  const bytes = crypto.randomBytes(10).toString('hex').toUpperCase();
  return `VC-${bytes.slice(0, 4)}-${bytes.slice(4, 8)}-${bytes.slice(8, 12)}-${bytes.slice(12, 16)}`;
}
