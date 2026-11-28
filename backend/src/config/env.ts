import crypto from 'crypto';
import dotenv from 'dotenv';

dotenv.config();

// Ephemeral in-memory fallback secrets when env secrets are unset (never hardcoded)
const EPHEMERAL_ACCESS_SECRET = crypto.randomBytes(32).toString('hex');
const EPHEMERAL_REFRESH_SECRET = crypto.randomBytes(32).toString('hex');

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT || 3000),
  appUrl: process.env.APP_URL || 'http://localhost:3000',
  corsOrigins: (process.env.CORS_ORIGIN || process.env.APP_URL || 'http://localhost:3000')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),

  databaseUrl: process.env.DATABASE_URL?.trim() || '',
  redisUrl: process.env.REDIS_URL?.trim() || '',

  jwtAccessSecret: process.env.JWT_ACCESS_SECRET?.trim() || EPHEMERAL_ACCESS_SECRET,
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET?.trim() || EPHEMERAL_REFRESH_SECRET,
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
  jwtRefreshExpiresDays: Number(process.env.JWT_REFRESH_EXPIRES_DAYS || 30),

  s3: {
    endpoint: process.env.S3_ENDPOINT?.trim() || '',
    region: process.env.S3_REGION || 'us-east-1',
    bucket: process.env.S3_BUCKET || 'vervechat-media',
    accessKeyId: process.env.S3_ACCESS_KEY_ID?.trim() || '',
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY?.trim() || '',
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== 'false',
    maxUploadSizeBytes: Number(process.env.MAX_UPLOAD_SIZE_MB || 25) * 1024 * 1024,
  },

  webrtc: {
    stunUrls: (process.env.STUN_URLS || 'stun:stun.l.google.com:19302')
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean),
    turnUrls: (process.env.TURN_URLS || '')
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean),
    turnUsername: process.env.TURN_USERNAME?.trim() || '',
    turnCredential: process.env.TURN_CREDENTIAL?.trim() || '',
  },

  push: {
    provider: (process.env.PUSH_PROVIDER || 'none') as 'none' | 'webhook' | 'fcm_http_v1',
    webhookUrl: process.env.PUSH_WEBHOOK_URL?.trim() || '',
    webhookSecret: process.env.PUSH_WEBHOOK_SECRET?.trim() || '',
  },
} as const;
