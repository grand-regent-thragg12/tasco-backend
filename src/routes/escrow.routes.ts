import { Router } from 'express';
import { z } from 'zod';
import { EscrowStatus } from '@prisma/client';
import { asyncHandler } from '../utils/asyncHandler';
import { sendSuccess } from '../utils/apiResponse';
import { validate } from '../middleware/validate.middleware';
import { requireAuth, requireRole } from '../middleware/auth.middleware';
import { UserRole } from '../models/user.model';
import { escrowService } from '../services/escrow.service';

const router = Router();

router.use(requireAuth);

const idParamSchema = z.object({ id: z.string().uuid() });

router.post(
  '/',
  requireRole(UserRole.client),
  validate({ body: z.object({ taskId: z.string().uuid() }) }),
  asyncHandler(async (req, res) => {
    const escrow = await escrowService.createEscrowForTask(req.body.taskId, req.user!.id);
    sendSuccess(res, escrow, 201);
  }),
);

router.get(
  '/',
  requireRole(UserRole.admin),
  validate({ query: z.object({ status: z.nativeEnum(EscrowStatus).optional() }) }),
  asyncHandler(async (req, res) => {
    const escrows = await escrowService.listEscrows(req.query.status as EscrowStatus | undefined);
    sendSuccess(res, escrows);
  }),
);

router.get(
  '/:id',
  validate({ params: idParamSchema }),
  asyncHandler<{ id: string }>(async (req, res) => {
    const escrow = await escrowService.getEscrowById(req.params.id);
    sendSuccess(res, escrow);
  }),
);

router.post(
  '/:id/fund',
  requireRole(UserRole.client),
  validate({ params: idParamSchema }),
  asyncHandler<{ id: string }>(async (req, res) => {
    const fundingInstructions = await escrowService.initiateFunding(req.params.id, req.user!.id);
    sendSuccess(res, fundingInstructions);
  }),
);

router.get(
  '/:id/status',
  validate({ params: idParamSchema }),
  asyncHandler<{ id: string }>(async (req, res) => {
    const escrow = await escrowService.getEscrowById(req.params.id);
    sendSuccess(res, { id: escrow.id, status: escrow.status, fundingTxHash: escrow.fundingTxHash });
  }),
);

router.post(
  '/:id/refund',
  requireRole(UserRole.admin),
  validate({ params: idParamSchema }),
  asyncHandler<{ id: string }>(async (req, res) => {
    const escrow = await escrowService.refundEscrow(req.params.id);
    sendSuccess(res, escrow);
  }),
);

export default router;
