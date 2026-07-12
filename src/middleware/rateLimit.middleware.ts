import rateLimit from 'express-rate-limit';
import { env } from '../config/env';
import { sendError } from '../utils/apiResponse';

export const defaultRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? req.ip ?? 'anonymous',
  handler: (_req, res) => {
    sendError(res, 429, {
      code: 'RATE_LIMITED',
      message: 'Too many requests. Please try again later.',
    });
  },
});

/** Stricter limiter for sensitive routes: auth, withdrawals, release submission. */
export const strictRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: Math.max(5, Math.floor(env.RATE_LIMIT_MAX / 10)),
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? req.ip ?? 'anonymous',
  handler: (_req, res) => {
    sendError(res, 429, {
      code: 'RATE_LIMITED',
      message: 'Too many requests to a sensitive endpoint. Please try again later.',
    });
  },
});
