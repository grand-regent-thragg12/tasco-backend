import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../utils/asyncHandler';
import { sendSuccess } from '../utils/apiResponse';
import { validate } from '../middleware/validate.middleware';
import { requireAuth } from '../middleware/auth.middleware';
import { strictRateLimiter } from '../middleware/rateLimit.middleware';
import { authService } from '../services/auth.service';

const router = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(1),
});

router.post(
  '/login',
  strictRateLimiter,
  validate({ body: loginSchema }),
  asyncHandler(async (req, res) => {
    const result = await authService.login(req.body);
    sendSuccess(res, result);
  }),
);

router.post(
  '/refresh',
  strictRateLimiter,
  validate({ body: refreshSchema }),
  asyncHandler(async (req, res) => {
    const tokens = authService.refresh(req.body.refreshToken);
    sendSuccess(res, tokens);
  }),
);

router.post(
  '/logout',
  requireAuth,
  asyncHandler(async (_req, res) => {
    // Refresh token invalidation would clear a server-side session/allowlist
    // entry; this scaffold treats tokens as stateless JWTs.
    sendSuccess(res, { loggedOut: true });
  }),
);

export default router;
