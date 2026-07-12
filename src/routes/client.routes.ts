import { Router } from 'express';
import { EscrowStatus } from '@prisma/client';
import { prisma } from '../config/database';
import { asyncHandler } from '../utils/asyncHandler';
import { sendSuccess } from '../utils/apiResponse';
import { requireAuth } from '../middleware/auth.middleware';
import { AppError } from '../utils/AppError';
import { toPublicUser } from '../models/user.model';

const router = Router();

router.use(requireAuth);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!user) throw new AppError(404, 'USER_NOT_FOUND', `Client ${req.params.id} was not found.`);
    sendSuccess(res, toPublicUser(user));
  }),
);

router.get(
  '/:id/tasks',
  asyncHandler(async (req, res) => {
    const tasks = await prisma.task.findMany({
      where: { clientId: req.params.id },
      orderBy: { createdAt: 'desc' },
    });
    sendSuccess(res, tasks);
  }),
);

router.get(
  '/:id/spend',
  asyncHandler(async (req, res) => {
    const fundedEscrows = await prisma.escrow.findMany({
      where: { task: { clientId: req.params.id }, status: { not: EscrowStatus.pending_funding } },
    });

    const totalFunded = fundedEscrows.reduce((sum, escrow) => sum + Number(escrow.amount), 0);

    sendSuccess(res, {
      clientId: req.params.id,
      totalFunded,
      fundedEscrowCount: fundedEscrows.length,
    });
  }),
);

export default router;
