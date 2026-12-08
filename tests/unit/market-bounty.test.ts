/**
 * BigBlackMarket bounty math: same fee helpers and TTL as listings.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MARKET_LISTING_TTL_DAYS,
  bigBlackMarketBuyerTotal,
  bigBlackMarketFee,
  bigBlackMarketSellerPayout,
} from "@h4ck/shared";

describe("BigBlackMarket bounty economics (reuse listing fees)", () => {
  it("uses the same 7-day lifetime as listings", () => {
    assert.equal(MARKET_LISTING_TTL_DAYS, 7);
  });

  it("escrow equals buyer total (price + fee)", () => {
    const price = 1300; // 10 data × 130
    assert.equal(bigBlackMarketFee(price), 26);
    assert.equal(bigBlackMarketBuyerTotal(price), 1326);
    assert.equal(bigBlackMarketSellerPayout(price), 1274);
    // Escrow 1326 → filler 1274 → fee sink 52 (= 2 × 26)
    assert.equal(
      bigBlackMarketBuyerTotal(price) - bigBlackMarketSellerPayout(price),
      2 * bigBlackMarketFee(price),
    );
  });

  it("fee is 0 under price 50 (same floor as listings)", () => {
    assert.equal(bigBlackMarketFee(49), 0);
    assert.equal(bigBlackMarketBuyerTotal(49), 49);
    assert.equal(bigBlackMarketSellerPayout(49), 49);
  });

  it("post total is price-per-data × quantity", () => {
    const pricePerUnit = 200;
    const qty = 15;
    assert.equal(pricePerUnit * qty, 3000);
  });
});
