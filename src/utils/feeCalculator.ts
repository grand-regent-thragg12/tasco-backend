import { env } from '../config/env';

export interface PayoutBreakdown {
  principalAmount: number;
  platformFee: number;
  tipAmount: number;
  totalPayout: number;
}

/** Computes the platform fee owed on a task's principal amount, in basis points. */
export const calculatePlatformFee = (
  principalAmount: number,
  feeBps: number = env.PLATFORM_FEE_BPS,
): number => {
  return Number(((principalAmount * feeBps) / 10_000).toFixed(7));
};

export const calculateTipAmount = (
  principalAmount: number,
  tip: { type: 'flat' | 'percentage'; amount: number },
): number => {
  if (tip.type === 'flat') return Number(tip.amount.toFixed(7));
  return Number(((principalAmount * tip.amount) / 100).toFixed(7));
};

export const buildPayoutBreakdown = (
  principalAmount: number,
  tipAmount = 0,
  feeBps: number = env.PLATFORM_FEE_BPS,
): PayoutBreakdown => {
  const platformFee = calculatePlatformFee(principalAmount, feeBps);
  const totalPayout = Number((principalAmount - platformFee + tipAmount).toFixed(7));

  return { principalAmount, platformFee, tipAmount, totalPayout };
};
