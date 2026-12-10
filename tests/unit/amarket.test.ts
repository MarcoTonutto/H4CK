import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AMARKET_CARDS_BY_ID,
  AMARKET_PREMIUM_PACK_CARDS,
  AMARKET_PREMIUM_PACK_DAILY_LIMIT,
  AMARKET_PREMIUM_PACK_PRICE,
  AMARKET_SERIES,
  AMARKET_SERIES_PRIZE_COMMON,
  AMARKET_SERIES_PRIZE_RARE,
  AMARKET_SERIES_PRIZE_UNCOMMON,
  AMARKET_STANDARD_PACK_CARDS,
  AMARKET_STANDARD_PACK_DAILY_LIMIT,
  AMARKET_STANDARD_PACK_PRICE,
  AMARKET_SUGGESTED_FLOOR_COMMON,
  AMARKET_SUGGESTED_FLOOR_RARE,
  AMARKET_SUGGESTED_FLOOR_UNCOMMON,
  amarketCardBuyerTotal,
  amarketCardFee,
  amarketCardSellerPayout,
  amarketMedian,
  amarketSeriesPrize,
} from "../../packages/shared/src/amarket.ts";
import { AMARKET_PRICE } from "../../packages/shared/src/store.ts";

describe("amarket shared", () => {
  it("catalog has 5 series and 50 cards", () => {
    assert.equal(AMARKET_SERIES.length, 5);
    assert.equal(AMARKET_CARDS_BY_ID.size, 50);
    assert.equal(
      AMARKET_SERIES.filter((s) => s.rarity === "common").length,
      2,
    );
    assert.equal(
      AMARKET_SERIES.filter((s) => s.rarity === "uncommon").length,
      2,
    );
    assert.equal(AMARKET_SERIES.filter((s) => s.rarity === "rare").length, 1);
  });

  it("uses approved store and pack prices", () => {
    assert.equal(AMARKET_PRICE, 5_000);
    assert.equal(AMARKET_STANDARD_PACK_PRICE, 3_000);
    assert.equal(AMARKET_STANDARD_PACK_CARDS, 3);
    assert.equal(AMARKET_STANDARD_PACK_DAILY_LIMIT, 10);
    assert.equal(AMARKET_PREMIUM_PACK_PRICE, 8_000);
    assert.equal(AMARKET_PREMIUM_PACK_CARDS, 5);
    assert.equal(AMARKET_PREMIUM_PACK_DAILY_LIMIT, 3);
  });

  it("series prizes match Marco numbers", () => {
    assert.equal(amarketSeriesPrize("common"), AMARKET_SERIES_PRIZE_COMMON);
    assert.equal(amarketSeriesPrize("uncommon"), AMARKET_SERIES_PRIZE_UNCOMMON);
    assert.equal(amarketSeriesPrize("rare"), AMARKET_SERIES_PRIZE_RARE);
    assert.equal(AMARKET_SERIES_PRIZE_COMMON, 10_000);
    assert.equal(AMARKET_SERIES_PRIZE_UNCOMMON, 50_000);
    assert.equal(AMARKET_SERIES_PRIZE_RARE, 100_000);
  });

  it("fee mirrors BigBlackMarket 2 percent each side", () => {
    assert.equal(amarketCardFee(1000), 20);
    assert.equal(amarketCardBuyerTotal(1000), 1020);
    assert.equal(amarketCardSellerPayout(1000), 980);
  });

  it("median and floors", () => {
    assert.equal(amarketMedian([1, 3, 2]), 2);
    assert.equal(amarketMedian([10, 20]), 15);
    assert.equal(AMARKET_SUGGESTED_FLOOR_COMMON, 400);
    assert.equal(AMARKET_SUGGESTED_FLOOR_UNCOMMON, 2_000);
    assert.equal(AMARKET_SUGGESTED_FLOOR_RARE, 8_000);
  });
});
