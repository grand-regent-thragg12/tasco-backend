import { Withdrawal, WithdrawalStatus, AssetType } from '@prisma/client';
import { prisma } from '../config/database';
import { AppError } from '../utils/AppError';
import { withdrawalQueue } from '../jobs/withdrawalQueue';

const MIN_WITHDRAWAL_AMOUNT: Record<AssetType, number> = {
  USDC: 5,
  XLM: 10,
};

export interface RequestWithdrawalInput {
  freelancerId: string;
  amount: number;
  asset: AssetType;
  destinationAddress: string;
}

class WithdrawalService {
  async requestWithdrawal(input: RequestWithdrawalInput): Promise<Withdrawal> {
    const minAmount = MIN_WITHDRAWAL_AMOUNT[input.asset];

    if (input.amount < minAmount) {
      throw new AppError(
        422,
        'WITHDRAWAL_BELOW_MINIMUM',
        `Minimum withdrawal for ${input.asset} is ${minAmount}.`,
      );
    }

    const availableBalance = await this.getAvailableBalance(input.freelancerId, input.asset);
    if (input.amount > availableBalance) {
      throw new AppError(422, 'INSUFFICIENT_BALANCE', 'Withdrawal amount exceeds available balance.');
    }

    const withdrawal = await prisma.withdrawal.create({
      data: {
        freelancerId: input.freelancerId,
        amount: input.amount,
        asset: input.asset,
        destinationAddress: input.destinationAddress,
        status: WithdrawalStatus.pending,
      },
    });

    await withdrawalQueue.add('process-withdrawal', { withdrawalId: withdrawal.id });

    return withdrawal;
  }

  async getWithdrawalById(id: string): Promise<Withdrawal> {
    const withdrawal = await prisma.withdrawal.findUnique({ where: { id } });
    if (!withdrawal) throw new AppError(404, 'WITHDRAWAL_NOT_FOUND', `Withdrawal ${id} was not found.`);
    return withdrawal;
  }

  async getAvailableBalance(freelancerId: string, asset: AssetType): Promise<number> {
    const [releases, withdrawals] = await Promise.all([
      prisma.release.findMany({
        where: { freelancerId, status: 'confirmed', escrow: { asset } },
      }),
      prisma.withdrawal.findMany({
        where: { freelancerId, asset, status: { in: ['pending', 'submitted', 'confirmed'] } },
      }),
    ]);

    const earned = releases.reduce((sum, release) => sum + Number(release.totalPayout), 0);
    const withdrawn = withdrawals.reduce((sum, withdrawal) => sum + Number(withdrawal.amount), 0);

    return Number((earned - withdrawn).toFixed(7));
  }

  async listWithdrawals(freelancerId: string): Promise<Withdrawal[]> {
    return prisma.withdrawal.findMany({ where: { freelancerId }, orderBy: { createdAt: 'desc' } });
  }

  async markSubmitted(id: string, withdrawalTxHash: string): Promise<Withdrawal> {
    return prisma.withdrawal.update({
      where: { id },
      data: { status: WithdrawalStatus.submitted, withdrawalTxHash },
    });
  }

  async markConfirmed(id: string): Promise<Withdrawal> {
    return prisma.withdrawal.update({ where: { id }, data: { status: WithdrawalStatus.confirmed } });
  }

  async markFailed(id: string): Promise<Withdrawal> {
    return prisma.withdrawal.update({ where: { id }, data: { status: WithdrawalStatus.failed } });
  }
}

export const withdrawalService = new WithdrawalService();
