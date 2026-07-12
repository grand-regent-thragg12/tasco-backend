import { Router } from 'express';
import { z } from 'zod';
import { StrKey } from '@stellar/stellar-sdk';
import { AssetType } from '@prisma/client';
import { prisma } from '../config/database';
import { asyncHandler } from '../utils/asyncHandler';
import { sendSuccess } from '../utils/apiResponse';
import { validate } from '../middleware/validate.middleware';
import { requireAuth, requireRole } from '../middleware/auth.middleware';
import { AppError } from '../utils/AppError';
import { UserRole, toPublicUser } from '../models/user.model';
import { withdrawalService } from '../services/withdrawal.service';

const router = Router();

router.use(requireAuth);

const idParamSchema = z.object({ id: z.string().uuid() });

router.get(
  '/:id',
  validate({ params: idParamSchema }),
  asyncHandler<{ id: string }>(async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!user) throw new AppError(404, 'USER_NOT_FOUND', `Freelancer ${req.params.id} was not found.`);
    sendSuccess(res, toPublicUser(user));
  }),
);

router.get(
  '/:id/balance',
  requireRole(UserRole.freelancer),
  validate({ params: idParamSchema, query: z.object({ asset: z.nativeEnum(AssetType) }) }),
  asyncHandler<{ id: string }>(async (req, res) => {
    const balance = await withdrawalService.getAvailableBalance(
      req.params.id,
      req.query.asset as AssetType,
    );
    sendSuccess(res, { freelancerId: req.params.id, balance });
  }),
);

const stellarPublicKeySchema = z
  .string()
  .refine(StrKey.isValidEd25519PublicKey, 'Must be a valid Stellar public key (G...).');

const withdrawSchema = z.object({
  amount: z.number().positive(),
  asset: z.nativeEnum(AssetType),
  destinationAddress: stellarPublicKeySchema,
});

router.post(
  '/:id/withdraw',
  requireRole(UserRole.freelancer),
  validate({ params: idParamSchema, body: withdrawSchema }),
  asyncHandler<{ id: string }>(async (req, res) => {
    const withdrawal = await withdrawalService.requestWithdrawal({
      freelancerId: req.params.id,
      ...req.body,
    });
    sendSuccess(res, withdrawal, 201);
  }),
);

router.get(
  '/:id/withdrawals',
  requireRole(UserRole.freelancer),
  validate({ params: idParamSchema }),
  asyncHandler<{ id: string }>(async (req, res) => {
    const withdrawals = await withdrawalService.listWithdrawals(req.params.id);
    sendSuccess(res, withdrawals);
  }),
);

const updateProfileSchema = z.object({
  displayName: z.string().min(1).optional(),
  stellarPublicKey: stellarPublicKeySchema.optional(),
});

router.patch(
  '/:id',
  requireRole(UserRole.freelancer),
  validate({ params: idParamSchema, body: updateProfileSchema }),
  asyncHandler<{ id: string }>(async (req, res) => {
    if (req.user!.id !== req.params.id) {
      throw new AppError(403, 'FORBIDDEN', 'You can only update your own profile.');
    }
    const user = await prisma.user.update({ where: { id: req.params.id }, data: req.body });
    sendSuccess(res, toPublicUser(user));
  }),
);

export default router;
