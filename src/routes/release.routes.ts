import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../utils/asyncHandler';
import { sendSuccess } from '../utils/apiResponse';
import { validate } from '../middleware/validate.middleware';
import { requireAuth, requireRole } from '../middleware/auth.middleware';
import { strictRateLimiter } from '../middleware/rateLimit.middleware';
import { UserRole } from '../models/user.model';
import { releaseService } from '../services/release.service';

const router = Router();

router.use(requireAuth);

const createReleaseSchema = z.object({
  escrowId: z.string().uuid(),
  tipAmount: z.number().nonnegative().optional(),
});

const idParamSchema = z.object({ id: z.string().uuid() });

router.post(
  '/',
  requireRole(UserRole.client),
  strictRateLimiter,
  validate({ body: createReleaseSchema }),
  asyncHandler(async (req, res) => {
    const release = await releaseService.createRelease({ ...req.body, clientId: req.user!.id });
    sendSuccess(res, release, 201);
  }),
);

router.get(
  '/:id',
  validate({ params: idParamSchema }),
  asyncHandler<{ id: string }>(async (req, res) => {
    const release = await releaseService.getReleaseById(req.params.id);
    sendSuccess(res, release);
  }),
);

router.get(
  '/:id/status',
  validate({ params: idParamSchema }),
  asyncHandler<{ id: string }>(async (req, res) => {
    const release = await releaseService.getReleaseById(req.params.id);
    sendSuccess(res, { id: release.id, status: release.status, releaseTxHash: release.releaseTxHash });
  }),
);

router.post(
  '/:id/retry',
  requireRole(UserRole.admin),
  validate({ params: idParamSchema }),
  asyncHandler<{ id: string }>(async (req, res) => {
    const release = await releaseService.retryRelease(req.params.id);
    sendSuccess(res, release);
  }),
);

export default router;
