import { Escrow, EscrowStatus, AssetType } from '@prisma/client';

export type { Escrow };
export { EscrowStatus, AssetType };

export const ESCROW_TRANSITIONS: Record<EscrowStatus, EscrowStatus[]> = {
  pending_funding: ['funded', 'disputed'],
  funded: ['held', 'disputed'],
  held: ['released', 'refunded', 'disputed'],
  released: [],
  refunded: [],
  disputed: ['released', 'refunded'],
};

export const canTransitionEscrow = (from: EscrowStatus, to: EscrowStatus): boolean =>
  ESCROW_TRANSITIONS[from].includes(to);
