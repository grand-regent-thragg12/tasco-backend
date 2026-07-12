import { Release, ReleaseStatus, EscrowStatus } from '@prisma/client';
import { prisma } from '../config/database';
import { AppError } from '../utils/AppError';
import { buildPayoutBreakdown } from '../utils/feeCalculator';
import { escrowService } from './escrow.service';
import { releaseQueue } from '../jobs/releaseQueue';

export interface CreateReleaseInput {
  escrowId: string;
  clientId: string;
  tipAmount?: number;
}

class ReleaseService {
  async createRelease(input: CreateReleaseInput): Promise<Release> {
    const escrow = await escrowService.getEscrowById(input.escrowId);
    const task = await prisma.task.findUniqueOrThrow({ where: { id: escrow.taskId } });

    if (task.clientId !== input.clientId) {
      throw new AppError(403, 'FORBIDDEN', 'Only the task owner can release this escrow.');
    }

    if (escrow.status !== EscrowStatus.held && escrow.status !== EscrowStatus.funded) {
      throw new AppError(409, 'ESCROW_NOT_RELEASABLE', 'Escrow is not in a releasable state.');
    }

    if (!task.freelancerId) {
      throw new AppError(409, 'TASK_UNASSIGNED', 'Task has no assigned freelancer to pay out.');
    }

    const breakdown = buildPayoutBreakdown(Number(escrow.amount), input.tipAmount ?? 0);

    const release = await prisma.release.create({
      data: {
        escrowId: escrow.id,
        freelancerId: task.freelancerId,
        principalAmount: breakdown.principalAmount,
        platformFee: breakdown.platformFee,
        tipAmount: breakdown.tipAmount,
        totalPayout: breakdown.totalPayout,
        status: ReleaseStatus.pending,
      },
    });

    await releaseQueue.add('process-release', { releaseId: release.id });

    return release;
  }

  async getReleaseById(id: string): Promise<Release> {
    const release = await prisma.release.findUnique({ where: { id } });
    if (!release) throw new AppError(404, 'RELEASE_NOT_FOUND', `Release ${id} was not found.`);
    return release;
  }

  async markSubmitted(id: string, releaseTxHash: string): Promise<Release> {
    return prisma.release.update({
      where: { id },
      data: { status: ReleaseStatus.submitted, releaseTxHash },
    });
  }

  async markConfirmed(id: string): Promise<Release> {
    const release = await prisma.release.update({
      where: { id },
      data: { status: ReleaseStatus.confirmed },
    });

    await prisma.escrow.update({
      where: { id: release.escrowId },
      data: { status: EscrowStatus.released },
    });

    return release;
  }

  async markFailed(id: string): Promise<Release> {
    return prisma.release.update({ where: { id }, data: { status: ReleaseStatus.failed } });
  }

  async retryRelease(id: string): Promise<Release> {
    const release = await this.getReleaseById(id);

    if (release.status !== ReleaseStatus.failed) {
      throw new AppError(409, 'RELEASE_NOT_RETRYABLE', 'Only failed releases can be retried.');
    }

    await releaseQueue.add('process-release', { releaseId: release.id });
    return prisma.release.update({ where: { id }, data: { status: ReleaseStatus.pending } });
  }
}

export const releaseService = new ReleaseService();
