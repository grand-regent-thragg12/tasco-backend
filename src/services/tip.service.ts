import { Tip, TipType } from '@prisma/client';
import { prisma } from '../config/database';
import { AppError } from '../utils/AppError';
import { calculateTipAmount } from '../utils/feeCalculator';

export interface AttachTipInput {
  clientId: string;
  freelancerId: string;
  principalAmount: number;
  type: TipType;
  amount: number;
  releaseId?: string;
}

class TipService {
  async createTip(input: AttachTipInput): Promise<Tip> {
    const amount = calculateTipAmount(input.principalAmount, {
      type: input.type,
      amount: input.amount,
    });

    return prisma.tip.create({
      data: {
        clientId: input.clientId,
        freelancerId: input.freelancerId,
        type: input.type,
        amount,
        releaseId: input.releaseId,
      },
    });
  }

  async getTipById(id: string): Promise<Tip> {
    const tip = await prisma.tip.findUnique({ where: { id } });
    if (!tip) throw new AppError(404, 'TIP_NOT_FOUND', `Tip ${id} was not found.`);
    return tip;
  }

  async getTipHistoryForFreelancer(freelancerId: string): Promise<Tip[]> {
    return prisma.tip.findMany({ where: { freelancerId }, orderBy: { createdAt: 'desc' } });
  }
}

export const tipService = new TipService();
