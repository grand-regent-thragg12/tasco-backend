import { Router } from 'express';
import { z } from 'zod';
import { TipType } from '@prisma/client';
import { asyncHandler } from '../utils/asyncHandler';
import { sendSuccess } from '../utils/apiResponse';
import { validate } from '../middleware/validate.middleware';
import { requireAuth, requireRole } from '../middleware/auth.middleware';
import { UserRole } from '../models/user.model';
import { tipService } from '../services/tip.service';

const router = Router();

router.use(requireAuth);

const createTipSchema = z.object({
  freelancerId: z.string().uuid(),
  principalAmount: z.number().positive(),
  type: z.nativeEnum(TipType),
  amount: z.number().positive(),
  releaseId: z.string().uuid().optional(),
});

router.post(
  '/',
  requireRole(UserRole.client),
  validate({ body: createTipSchema }),
  asyncHandler(async (req, res) => {
    const tip = await tipService.createTip({ ...req.body, clientId: req.user!.id });
    sendSuccess(res, tip, 201);
  }),
);

router.get(
  '/:id',
  validate({ params: z.object({ id: z.string().uuid() }) }),
  asyncHandler<{ id: string }>(async (req, res) => {
    const tip = await tipService.getTipById(req.params.id);
    sendSuccess(res, tip);
  }),
);

router.get(
  '/history/:freelancerId',
  validate({ params: z.object({ freelancerId: z.string().uuid() }) }),
  asyncHandler<{ freelancerId: string }>(async (req, res) => {
    const tips = await tipService.getTipHistoryForFreelancer(req.params.freelancerId);
    sendSuccess(res, tips);
  }),
);

export default router;
