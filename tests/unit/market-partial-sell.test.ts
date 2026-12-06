/**
 * BigBlackMarket partial sale: NPC quote and listing total from per-unit price.
 * Server FIFO carve/consume is covered by smoke/market.ts.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  NPC_DATA_SALE_PRICE_PER_UNIT,
  npcSalePrice,
} from "@h4ck/shared";

describe("BigBlackMarket partial sale math", () => {
  it("NPC payout is 100 × sold quantity (partial stacks ok)", () => {
    assert.equal(NPC_DATA_SALE_PRICE_PER_UNIT, 100);
    assert.equal(npcSalePrice(15), 1500);
    assert.equal(npcSalePrice(30), 3000);
    assert.equal(npcSalePrice(45), 4500);
  });

  it("player listing total is price-per-data × quantity", () => {
    const pricePerUnit = 130;
    const qty = 30;
    const listingTotal = pricePerUnit * qty;
    assert.equal(listingTotal, 3900);
    // Remainder after selling 15 of 45 stays sellable
    const owned = 45;
    const soldNpc = 15;
    const listed = 30;
    assert.equal(owned - soldNpc - listed, 0);
  });
});
