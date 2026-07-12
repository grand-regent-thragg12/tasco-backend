import { Escrow, EscrowStatus, TaskStatus, AssetType } from '@prisma/client';
import { prisma } from '../config/database';
import { stellarConfig } from '../config/stellar';
import { AppError } from '../utils/AppError';
import { canTransitionEscrow } from '../models/escrow.model';
import { taskService } from './task.service';

export interface EscrowFundingInstructions {
  escrowId: string;
  destinationAddress: string;
  amount: string;
  asset: AssetType;
  memo: string;
}

class EscrowService {
  async createEscrowForTask(taskId: string, clientId: string): Promise<Escrow> {
    const task = await taskService.getTaskById(taskId);

    if (task.clientId !== clientId) {
      throw new AppError(403, 'FORBIDDEN', 'Only the task owner can create an escrow for it.');
    }

    if (task.status !== TaskStatus.assigned) {
      throw new AppError(409, 'TASK_NOT_ASSIGNED', 'Task must be assigned before funding an escrow.');
    }

    const existing = await prisma.escrow.findUnique({ where: { taskId } });
    if (existing) {
      throw new AppError(409, 'ESCROW_ALREADY_EXISTS', 'An escrow already exists for this task.');
    }

    return prisma.escrow.create({
      data: {
        taskId,
        contractAddress: stellarConfig.escrowContractAddress,
        amount: task.priceAmount,
        asset: task.priceAsset,
        status: EscrowStatus.pending_funding,
      },
    });
  }

  async getEscrowById(id: string): Promise<Escrow> {
    const escrow = await prisma.escrow.findUnique({ where: { id } });
    if (!escrow) throw new AppError(404, 'ESCROW_NOT_FOUND', `Escrow ${id} was not found.`);
    return escrow;
  }

  /**
   * Escrow funding is a transaction the CLIENT's own wallet builds and signs
   * (the backend never custodies client funds pre-escrow, and holds no
   * signing authority over the client's account) -- so this doesn't submit
   * anything itself. It returns the payment instructions the frontend needs
   * to construct that transaction; the escrow only actually transitions to
   * `funded` once confirmFunding is called from the inbound Stellar webhook.
   */
  async initiateFunding(id: string, clientId: string): Promise<EscrowFundingInstructions> {
    const escrow = await this.getEscrowById(id);
    const task = await taskService.getTaskById(escrow.taskId);

    if (task.clientId !== clientId) {
      throw new AppError(403, 'FORBIDDEN', 'Only the task owner can fund this escrow.');
    }

    if (escrow.status !== EscrowStatus.pending_funding) {
      throw new AppError(409, 'ESCROW_ALREADY_FUNDED', 'Escrow has already been funded.');
    }

    return {
      escrowId: escrow.id,
      destinationAddress: escrow.contractAddress,
      amount: escrow.amount.toString(),
      asset: escrow.asset,
      memo: escrow.id,
    };
  }

  async confirmFunding(id: string, fundingTxHash: string): Promise<Escrow> {
    const escrow = await this.getEscrowById(id);
    const updated = await this.transitionEscrow(escrow, EscrowStatus.funded);

    return prisma.escrow.update({
      where: { id: updated.id },
      data: { fundingTxHash, fundedAt: new Date() },
    });
  }

  async listEscrows(status?: EscrowStatus): Promise<Escrow[]> {
    return prisma.escrow.findMany({ where: { status }, orderBy: { createdAt: 'desc' } });
  }

  async refundEscrow(id: string): Promise<Escrow> {
    const escrow = await this.getEscrowById(id);
    return this.transitionEscrow(escrow, EscrowStatus.refunded);
  }

  async transitionEscrow(escrow: Escrow, to: EscrowStatus): Promise<Escrow> {
    if (!canTransitionEscrow(escrow.status, to)) {
      throw new AppError(
        409,
        'INVALID_ESCROW_TRANSITION',
        `Cannot transition escrow from ${escrow.status} to ${to}.`,
      );
    }

    return prisma.escrow.update({ where: { id: escrow.id }, data: { status: to } });
  }
}

export const escrowService = new EscrowService();
