import { Router } from 'express';
import { z } from 'zod';
import { DisputeStatus, DisputeResolution } from '@prisma/client';
import { asyncHandler } from '../utils/asyncHandler';
import { sendSuccess } from '../utils/apiResponse';
import { validate } from '../middleware/validate.middleware';
import { requireAuth, requireRole } from '../middleware/auth.middleware';
import { UserRole } from '../models/user.model';
import { disputeService } from '../services/dispute.service';

const router = Router();

router.use(requireAuth);

const openDisputeSchema = z.object({
  escrowId: z.string().uuid(),
  reason: z.string().min(10),
});

const idParamSchema = z.object({ id: z.string().uuid() });

router.post(
  '/',
  validate({ body: openDisputeSchema }),
  asyncHandler(async (req, res) => {
    const dispute = await disputeService.openDispute({ ...req.body, openedBy: req.user!.id });
    sendSuccess(res, dispute, 201);
  }),
);

router.get(
  '/',
  requireRole(UserRole.admin),
  validate({ query: z.object({ status: z.nativeEnum(DisputeStatus).optional() }) }),
  asyncHandler(async (req, res) => {
    const disputes = await disputeService.listDisputes(req.query.status as DisputeStatus | undefined);
    sendSuccess(res, disputes);
  }),
);

router.get(
  '/:id',
  validate({ params: idParamSchema }),
  asyncHandler<{ id: string }>(async (req, res) => {
    const dispute = await disputeService.getDisputeById(req.params.id);
    sendSuccess(res, dispute);
  }),
);

router.post(
  '/:id/resolve',
  requireRole(UserRole.admin),
  validate({ params: idParamSchema, body: z.object({ resolution: z.nativeEnum(DisputeResolution) }) }),
  asyncHandler<{ id: string }>(async (req, res) => {
    const dispute = await disputeService.resolveDispute({
      disputeId: req.params.id,
      resolvedBy: req.user!.id,
      resolution: req.body.resolution,
    });
    sendSuccess(res, dispute);
  }),
);

export default router;
