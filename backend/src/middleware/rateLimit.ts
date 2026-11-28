import rateLimit from 'express-rate-limit';

export const registerRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: 'Too many registration attempts. Please try again in 15 minutes.',
    code: 'RATE_LIMITED',
  },
});

export const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: 'Too many login attempts. Please wait a few minutes and try again.',
    code: 'RATE_LIMITED',
  },
});

export const friendRequestRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: 'Friend request rate limit reached. Please slow down.',
    code: 'RATE_LIMITED',
  },
});

export const uploadRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: 'Upload rate limit exceeded. Please try again shortly.',
    code: 'RATE_LIMITED',
  },
});

export const apiRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 600,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: 'API rate limit exceeded.',
    code: 'RATE_LIMITED',
  },
});
