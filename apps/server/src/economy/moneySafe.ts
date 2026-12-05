/**
 * Safe handling of Postgres BIGINT money/cash returned as text.
 * Avoid Number() for comparisons that must stay exact above
 * Number.MAX_SAFE_INTEGER (~9e15).
 */

export function moneyBigInt(value: string | number | bigint): bigint {
  if (typeof value === "bigint") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value) || !Number.isInteger(value)) {
      throw new Error("Money value must be a finite integer");
    }
    return BigInt(value);
  }
  return BigInt(value);
}

/** True when BIGINT text/number is strictly negative. */
export function moneyIsNegative(value: string | number | bigint): boolean {
  return moneyBigInt(value) < 0n;
}

/** True when balance < amount (both interpreted as integers). */
export function moneyLessThan(
  balance: string | number | bigint,
  amount: string | number | bigint,
): boolean {
  return moneyBigInt(balance) < moneyBigInt(amount);
}
