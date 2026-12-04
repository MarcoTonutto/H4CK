/**
 * Shared purchase pricing helpers (Accountant discount and related).
 */

/** Accountant job: −3% on in-game purchases */
export const ACCOUNTANT_PURCHASE_DISCOUNT = 0.03;

export function purchasePrice(
  basePrice: number,
  accountantDiscount: boolean,
): number {
  if (!accountantDiscount || basePrice <= 0) return basePrice;
  return Math.floor(basePrice * (1 - ACCOUNTANT_PURCHASE_DISCOUNT));
}
