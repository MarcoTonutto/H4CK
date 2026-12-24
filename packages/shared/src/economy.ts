/**
 * Shared purchase pricing helpers (Accountant discount and related).
 * Optional syndicate fraction stacks under {@link SYNDICATE_DISCOUNT_CAP}.
 */

import { SYNDICATE_DISCOUNT_CAP } from "./syndicate.js";

export { roundUpgradeListPrice } from "./upgrade-price.js";

/** Accountant job: −3% on in-game purchases */
export const ACCOUNTANT_PURCHASE_DISCOUNT = 0.03;

/**
 * Final purchase price after Accountant and optional syndicate discount.
 * Cap on the combined cut is {@link SYNDICATE_DISCOUNT_CAP} (15%).
 */
export function purchasePrice(
  basePrice: number,
  accountantDiscount: boolean,
  syndicateFraction = 0,
): number {
  if (!Number.isFinite(basePrice) || basePrice <= 0) return 0;
  const syn = Math.max(0, syndicateFraction);
  const acc = accountantDiscount ? ACCOUNTANT_PURCHASE_DISCOUNT : 0;
  const total = Math.min(SYNDICATE_DISCOUNT_CAP, syn + acc);
  if (total <= 0) return Math.floor(basePrice);
  return Math.floor(basePrice * (1 - total));
}
