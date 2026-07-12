const STROOPS_PER_UNIT = 10_000_000;

/** Converts a decimal amount (e.g. XLM/USDC display units) to integer stroops. */
export const toStroops = (amount: number | string): bigint => {
  const [whole, fraction = ''] = String(amount).split('.');
  const paddedFraction = fraction.padEnd(7, '0').slice(0, 7);
  return BigInt(whole || '0') * BigInt(STROOPS_PER_UNIT) + BigInt(paddedFraction || '0');
};

/** Converts integer stroops back to a decimal string with up to 7 fractional digits. */
export const fromStroops = (stroops: bigint | number | string): string => {
  const value = BigInt(stroops);
  const whole = value / BigInt(STROOPS_PER_UNIT);
  const fraction = (value % BigInt(STROOPS_PER_UNIT)).toString().padStart(7, '0');
  return `${whole}.${fraction}`.replace(/0+$/, '').replace(/\.$/, '');
};
