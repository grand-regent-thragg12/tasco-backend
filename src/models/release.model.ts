import { Release, ReleaseStatus } from '@prisma/client';

export type { Release };
export { ReleaseStatus };

export interface ReleasePayoutBreakdown {
  principalAmount: number;
  platformFee: number;
  tipAmount: number;
  totalPayout: number;
}
