/**
 * Round upgrade list prices. Kept in its own module so every price curve
 * can import it without cycling through purchase discounts.
 *
 * Below 100_000: nearest thousand, halfway up.
 * 100_000 and above: three significant figures, halfway up.
 * Zero stays zero. A positive price must not become zero.
 */
export function roundUpgradeListPrice(price: number): number {
  if (!Number.isFinite(price) || price <= 0) return 0;
  const n = BigInt(Math.floor(price));
  if (n < 100_000n) {
    const rounded = ((n + 500n) / 1000n) * 1000n;
    if (rounded === 0n) {
      throw new Error(`Upgrade list price ${n} would round to 0`);
    }
    return Number(rounded);
  }
  const digits = n.toString().length;
  const scale = 10n ** BigInt(digits - 3);
  const rounded = ((n + scale / 2n) / scale) * scale;
  return Number(rounded);
}
