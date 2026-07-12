import { buildPayoutBreakdown, calculateTipAmount } from '../../src/utils/feeCalculator';

describe('feeCalculator', () => {
  it('deducts the platform fee from the principal amount', () => {
    const breakdown = buildPayoutBreakdown(100, 0, 250);

    expect(breakdown.platformFee).toBeCloseTo(2.5);
    expect(breakdown.totalPayout).toBeCloseTo(97.5);
  });

  it('adds a flat tip on top of the payout', () => {
    const breakdown = buildPayoutBreakdown(100, 10, 250);

    expect(breakdown.totalPayout).toBeCloseTo(107.5);
  });

  it('calculates a percentage tip relative to the principal', () => {
    const tip = calculateTipAmount(200, { type: 'percentage', amount: 15 });

    expect(tip).toBeCloseTo(30);
  });

  it('calculates a flat tip regardless of the principal', () => {
    const tip = calculateTipAmount(200, { type: 'flat', amount: 25 });

    expect(tip).toBeCloseTo(25);
  });
});
