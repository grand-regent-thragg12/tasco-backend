import { Dispute, DisputeStatus, DisputeResolution, EscrowStatus } from '@prisma/client';
import { prisma } from '../config/database';
import { AppError } from '../utils/AppError';
import { escrowService } from './escrow.service';

export interface OpenDisputeInput {
  escrowId: string;
  openedBy: string;
  reason: string;
}

export interface ResolveDisputeInput {
  disputeId: string;
  resolvedBy: string;
  resolution: DisputeResolution;
}

class DisputeService {
  async openDispute(input: OpenDisputeInput): Promise<Dispute> {
    const escrow = await escrowService.getEscrowById(input.escrowId);

    // The escrow transition table happens to reject disputing a released or
    // refunded (terminal) escrow, but it does NOT reject disputing one that
    // was never funded in the first place: pending_funding -> disputed is a
    // listed transition. Without this explicit check, an unfunded escrow
    // could be disputed and then "resolved" straight to `released`, falsely
    // marking a payout as having happened when no funds ever moved.
    if (escrow.status !== EscrowStatus.funded && escrow.status !== EscrowStatus.held) {
      throw new AppError(
        409,
        'ESCROW_NOT_DISPUTABLE',
        'Only a funded escrow can be disputed.',
      );
    }

    const existing = await prisma.dispute.findUnique({ where: { escrowId: escrow.id } });
    if (existing) {
      throw new AppError(409, 'DISPUTE_ALREADY_EXISTS', 'A dispute already exists for this escrow.');
    }

    const dispute = await prisma.dispute.create({
      data: {
        escrowId: escrow.id,
        openedBy: input.openedBy,
        reason: input.reason,
        status: DisputeStatus.open,
      },
    });

    await escrowService.transitionEscrow(escrow, EscrowStatus.disputed);

    return dispute;
  }

  async getDisputeById(id: string): Promise<Dispute> {
    const dispute = await prisma.dispute.findUnique({ where: { id } });
    if (!dispute) throw new AppError(404, 'DISPUTE_NOT_FOUND', `Dispute ${id} was not found.`);
    return dispute;
  }

  async listDisputes(status?: DisputeStatus): Promise<Dispute[]> {
    return prisma.dispute.findMany({ where: { status }, orderBy: { createdAt: 'desc' } });
  }

  async resolveDispute(input: ResolveDisputeInput): Promise<Dispute> {
    const dispute = await this.getDisputeById(input.disputeId);

    if (dispute.status === DisputeStatus.resolved) {
      throw new AppError(409, 'DISPUTE_ALREADY_RESOLVED', 'This dispute has already been resolved.');
    }

    const escrow = await escrowService.getEscrowById(dispute.escrowId);

    // A ternary here previously treated anything that wasn't
    // refunded_to_client -- including `split` -- as released_to_freelancer,
    // silently paying out the freelancer's full amount for what should be a
    // partial, divided payout. There's no mechanism yet to actually split
    // funds between client and freelancer (that requires a distinct
    // release+refund pairing with an agreed split percentage), so reject it
    // explicitly instead of quietly mishandling it as a full release.
    let targetEscrowStatus: EscrowStatus;
    switch (input.resolution) {
      case DisputeResolution.refunded_to_client:
        targetEscrowStatus = EscrowStatus.refunded;
        break;
      case DisputeResolution.released_to_freelancer:
        targetEscrowStatus = EscrowStatus.released;
        break;
      case DisputeResolution.split:
        throw new AppError(
          501,
          'NOT_IMPLEMENTED',
          'Split dispute resolutions are not yet supported; resolve as a full release or refund.',
        );
    }

    await escrowService.transitionEscrow(escrow, targetEscrowStatus);

    return prisma.dispute.update({
      where: { id: dispute.id },
      data: {
        status: DisputeStatus.resolved,
        resolution: input.resolution,
        resolvedBy: input.resolvedBy,
        resolvedAt: new Date(),
      },
    });
  }
}

export const disputeService = new DisputeService();
