import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AMARKET_CARD_BACK_PATH,
  AMARKET_CARDS_BY_ID,
  AMARKET_PLAY_DROP_CHANCE,
  AMARKET_PLAY_DROP_ONE_IN,
  AMARKET_PLAY_RARITY_WEIGHTS,
  AMARKET_PREMIUM_PACK_CARDS,
  AMARKET_PREMIUM_PACK_DAILY_LIMIT,
  AMARKET_PREMIUM_PACK_PRICE,
  AMARKET_PREMIUM_PACK_RARITY_WEIGHTS,
  AMARKET_SERIES,
  AMARKET_SERIES_PRIZE_COMMON,
  AMARKET_SERIES_PRIZE_RARE,
  AMARKET_SERIES_PRIZE_UNCOMMON,
  AMARKET_STANDARD_PACK_CARDS,
  AMARKET_STANDARD_PACK_DAILY_LIMIT,
  AMARKET_STANDARD_PACK_PRICE,
  AMARKET_STANDARD_PACK_RARITY_WEIGHTS,
  amarketPackRarityWeights,
  AMARKET_STORE_OFFER_COUNT_MAX,
  AMARKET_STORE_OFFER_COUNT_MIN,
  AMARKET_STORE_PRICE_COMMON,
  AMARKET_STORE_PRICE_RARE,
  AMARKET_STORE_PRICE_UNCOMMON,
  AMARKET_STORE_ROTATION_DAYS,
  AMARKET_SUGGESTED_FLOOR_COMMON,
  AMARKET_SUGGESTED_FLOOR_RARE,
  AMARKET_SUGGESTED_FLOOR_UNCOMMON,
  amarketCardBuyerTotal,
  amarketCardFee,
  amarketCardSellerPayout,
  amarketMedian,
  amarketSeriesPrize,
  amarketStoreCycleIndex,
  amarketStoreOfferPrice,
  amarketStoreOffersForCycle,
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

  it("exposes shared card-back art path", () => {
    assert.equal(AMARKET_CARD_BACK_PATH, "/amarket/cards/back.webp");
  });

  it("uses approved store and pack prices", () => {
    assert.equal(AMARKET_PRICE, 0);
    assert.equal(AMARKET_STANDARD_PACK_PRICE, 2_000);
    assert.equal(AMARKET_STANDARD_PACK_CARDS, 3);
    assert.equal(AMARKET_STANDARD_PACK_DAILY_LIMIT, 10);
    assert.equal(AMARKET_PREMIUM_PACK_PRICE, 5_000);
    assert.equal(AMARKET_PREMIUM_PACK_CARDS, 5);
    assert.equal(AMARKET_PREMIUM_PACK_DAILY_LIMIT, 3);
  });

  it("uses Marco pack rarity odds", () => {
    assert.deepEqual(AMARKET_STANDARD_PACK_RARITY_WEIGHTS, {
      common: 68,
      uncommon: 27,
      rare: 5,
    });
    assert.deepEqual(AMARKET_PREMIUM_PACK_RARITY_WEIGHTS, {
      common: 50,
      uncommon: 40,
      rare: 10,
    });
    const std = amarketPackRarityWeights("standard");
    const prem = amarketPackRarityWeights("premium");
    assert.equal(std.common + std.uncommon + std.rare, 100);
    assert.equal(prem.common + prem.uncommon + prem.rare, 100);
  });

  it("series prizes match Marco numbers", () => {
    assert.equal(amarketSeriesPrize("common"), AMARKET_SERIES_PRIZE_COMMON);
    assert.equal(amarketSeriesPrize("uncommon"), AMARKET_SERIES_PRIZE_UNCOMMON);
    assert.equal(amarketSeriesPrize("rare"), AMARKET_SERIES_PRIZE_RARE);
    assert.equal(AMARKET_SERIES_PRIZE_COMMON, 100_000);
    assert.equal(AMARKET_SERIES_PRIZE_UNCOMMON, 500_000);
    assert.equal(AMARKET_SERIES_PRIZE_RARE, 1_000_000);
  });

  it("play drop is 1 in 50 with 60/35/5 rarity", () => {
    assert.equal(AMARKET_PLAY_DROP_ONE_IN, 50);
    assert.equal(AMARKET_PLAY_DROP_CHANCE, 1 / 50);
    assert.deepEqual(AMARKET_PLAY_RARITY_WEIGHTS, {
      common: 60,
      uncommon: 35,
      rare: 5,
    });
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

  it("Store featured rotation is deterministic per cycle", () => {
    assert.equal(AMARKET_STORE_ROTATION_DAYS, 3);
    assert.equal(AMARKET_STORE_OFFER_COUNT_MIN, 2);
    assert.equal(AMARKET_STORE_OFFER_COUNT_MAX, 3);
    assert.equal(amarketStoreOfferPrice("common"), AMARKET_STORE_PRICE_COMMON);
    assert.equal(
      amarketStoreOfferPrice("uncommon"),
      AMARKET_STORE_PRICE_UNCOMMON,
    );
    assert.equal(amarketStoreOfferPrice("rare"), AMARKET_STORE_PRICE_RARE);
    assert.equal(AMARKET_STORE_PRICE_COMMON, 10_000);
    assert.equal(AMARKET_STORE_PRICE_UNCOMMON, 20_000);
    assert.equal(AMARKET_STORE_PRICE_RARE, 50_000);

    const a = amarketStoreOffersForCycle(42);
    const b = amarketStoreOffersForCycle(42);
    const c = amarketStoreOffersForCycle(43);
    assert.deepEqual(a, b);
    assert.notDeepEqual(a, c);
    assert.ok(a.length >= 2 && a.length <= 3);
    const ids = new Set(a.map((o) => o.cardId));
    assert.equal(ids.size, a.length);
    for (const o of a) {
      assert.ok(AMARKET_CARDS_BY_ID.has(o.cardId));
      assert.equal(o.price, amarketStoreOfferPrice(o.rarity));
    }
    assert.equal(amarketStoreCycleIndex("1970-01-01"), 0);
    assert.equal(amarketStoreCycleIndex("1970-01-03"), 0);
    assert.equal(amarketStoreCycleIndex("1970-01-04"), 1);
  });

  it("uses shop stocks decided on 31 December 2026", async () => {
    const {
      AMARKET_SHOP_CARD_STOCK_PER_PLAYER,
      AMARKET_SHOP_PRICE_RARE,
      AMARKET_SHOP_VIRUS_PRICE_PER_CREATE_DAY,
      amarketShopVirusPrice,
      amarketWeeklyStock,
      amarketWeeklyVirusStock,
    } = await import("../../packages/shared/src/amarket.ts");
    const { VIRUS_CREATE_MS, virusCreateDays } = await import(
      "../../packages/shared/src/virus.ts"
    );
    const {
      SERVER_COMPONENT_PRICES,
      SERVER_COMPONENT_STOCK_PER_PLAYER,
      serverComponentLevelForUpgrade,
    } = await import("../../packages/shared/src/server-components.ts");
    assert.deepEqual(AMARKET_SHOP_CARD_STOCK_PER_PLAYER, {
      common: 4,
      uncommon: 2,
      rare: 1,
    });
    assert.equal(AMARKET_SHOP_PRICE_RARE, 100_000);
    assert.equal(AMARKET_SHOP_VIRUS_PRICE_PER_CREATE_DAY, 200_000);
    assert.equal(
      amarketShopVirusPrice("data_siphon"),
      virusCreateDays("data_siphon") *
        AMARKET_SHOP_VIRUS_PRICE_PER_CREATE_DAY,
    );
    assert.equal(
      amarketShopVirusPrice("thin_loot"),
      virusCreateDays("thin_loot") * AMARKET_SHOP_VIRUS_PRICE_PER_CREATE_DAY,
    );
    assert.equal(
      amarketShopVirusPrice("slow_hack"),
      virusCreateDays("slow_hack") * AMARKET_SHOP_VIRUS_PRICE_PER_CREATE_DAY,
    );
    assert.equal(
      amarketShopVirusPrice("dull_hack"),
      virusCreateDays("dull_hack") * AMARKET_SHOP_VIRUS_PRICE_PER_CREATE_DAY,
    );
    assert.equal(
      amarketShopVirusPrice("cash_siphon"),
      virusCreateDays("cash_siphon") *
        AMARKET_SHOP_VIRUS_PRICE_PER_CREATE_DAY,
    );
    assert.equal(VIRUS_CREATE_MS.data_siphon, 3 * 86_400_000);
    assert.equal(amarketShopVirusPrice("data_siphon"), 600_000);
    assert.equal(amarketShopVirusPrice("thin_loot"), 1_200_000);
    assert.equal(amarketShopVirusPrice("slow_hack"), 1_800_000);
    assert.equal(amarketShopVirusPrice("dull_hack"), 2_400_000);
    assert.equal(amarketShopVirusPrice("cash_siphon"), 3_000_000);
    assert.equal(amarketWeeklyStock(0, 4), 1);
    assert.equal(amarketWeeklyStock(3, 4), 12);
    assert.equal(amarketWeeklyStock(3, 0.5), 1);
    assert.equal(amarketWeeklyStock(8, 0.5), 4);
    assert.equal(amarketWeeklyStock(8, 0.25), 2);
    assert.equal(amarketWeeklyVirusStock(2), 1);
    assert.equal(amarketWeeklyVirusStock(9), 3);
    assert.deepEqual(SERVER_COMPONENT_STOCK_PER_PLAYER, {
      1: 4,
      2: 2,
      3: 1,
      4: 0.5,
      5: 0.25,
    });
    assert.deepEqual(SERVER_COMPONENT_PRICES, {
      1: 100_000,
      2: 500_000,
      3: 2_200_000,
      4: 10_600_000,
      5: 50_000_000,
    });
    assert.equal(serverComponentLevelForUpgrade(9), 1);
    assert.equal(serverComponentLevelForUpgrade(14), 2);
    assert.equal(serverComponentLevelForUpgrade(34), 5);
    assert.equal(serverComponentLevelForUpgrade(8), null);
  });

  it("picks 4 cards, 6 parts, and 2 virus types for the daily shop", async () => {
    const {
      AMARKET_CARDS_BY_ID,
      AMARKET_SERIES_BY_ID,
      AMARKET_SHOP_CARD_BAND_WEIGHTS,
      AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS,
      AMARKET_SHOP_VIRUS_TYPE_WEIGHTS,
      AMARKET_SHOP_WEEK_CARD_COUNT,
      AMARKET_SHOP_WEEK_COMPONENT_COUNT,
      AMARKET_SHOP_WEEK_VIRUS_COUNT,
      amarketKeepShopWeekSkus,
      amarketMixShopDayOffers,
      amarketMulberry32,
      amarketShopCardSkus,
      amarketShopComponentSkus,
      amarketShopVirusSkus,
      pickAmarketShopWeekSkus,
    } = await import("../../packages/shared/src/amarket.ts");
    assert.equal(AMARKET_SHOP_WEEK_CARD_COUNT, 4);
    assert.equal(AMARKET_SHOP_WEEK_COMPONENT_COUNT, 6);
    assert.equal(AMARKET_SHOP_WEEK_VIRUS_COUNT, 2);
    assert.deepEqual(AMARKET_SHOP_CARD_BAND_WEIGHTS, {
      common: 75,
      uncommon: 20,
      rare: 5,
    });
    assert.deepEqual(AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS, {
      1: 39,
      2: 29,
      3: 19,
      4: 10,
      5: 3,
    });
    assert.deepEqual(AMARKET_SHOP_VIRUS_TYPE_WEIGHTS, {
      data_siphon: 30,
      thin_loot: 25,
      slow_hack: 20,
      dull_hack: 15,
      cash_siphon: 10,
    });
    assert.equal(amarketShopCardSkus().length, 50);
    assert.equal(amarketShopComponentSkus().length, 23);
    assert.equal(amarketShopVirusSkus().length, 5);

    const first = pickAmarketShopWeekSkus(amarketMulberry32(7));
    const again = pickAmarketShopWeekSkus(amarketMulberry32(7));
    const other = pickAmarketShopWeekSkus(amarketMulberry32(8));
    assert.deepEqual(first, again);
    assert.notDeepEqual(first, other);
    assert.equal(first.filter((sku) => sku.startsWith("card:")).length, 4);
    assert.equal(first.filter((sku) => sku.startsWith("component:")).length, 6);
    assert.equal(first.filter((sku) => sku.startsWith("virus:")).length, 2);
    assert.equal(new Set(first).size, first.length);
    const cards = new Set(amarketShopCardSkus());
    const parts = new Set(amarketShopComponentSkus());
    const viruses = new Set(amarketShopVirusSkus());
    for (const sku of first) {
      assert.ok(cards.has(sku) || parts.has(sku) || viruses.has(sku));
    }

    const low = pickAmarketShopWeekSkus(() => 0);
    for (const sku of low.filter((row) => row.startsWith("card:"))) {
      const card = AMARKET_CARDS_BY_ID.get(sku.slice(5))!;
      assert.equal(AMARKET_SERIES_BY_ID.get(card.seriesId)!.rarity, "common");
    }
    const lowParts = low.filter((row) => row.startsWith("component:"));
    assert.equal(lowParts.filter((sku) => sku.endsWith(":1")).length, 5);
    assert.equal(lowParts.filter((sku) => sku.endsWith(":2")).length, 1);
    assert.deepEqual(
      low.filter((sku) => sku.startsWith("virus:")),
      ["virus:data_siphon", "virus:thin_loot"],
    );

    const high = pickAmarketShopWeekSkus(() => 0.99);
    for (const sku of high.filter((row) => row.startsWith("card:"))) {
      const card = AMARKET_CARDS_BY_ID.get(sku.slice(5))!;
      assert.equal(AMARKET_SERIES_BY_ID.get(card.seriesId)!.rarity, "rare");
    }
    const highParts = high.filter((sku) => sku.startsWith("component:"));
    assert.equal(highParts.filter((sku) => sku.endsWith(":5")).length, 4);
    assert.equal(highParts.filter((sku) => sku.endsWith(":1")).length, 2);
    assert.deepEqual(
      high.filter((sku) => sku.startsWith("virus:")),
      ["virus:cash_siphon", "virus:data_siphon"],
    );

    const alreadyOpen = amarketShopCardSkus().slice(0, 4);
    assert.deepEqual(
      amarketKeepShopWeekSkus(
        alreadyOpen,
        amarketShopCardSkus(),
        AMARKET_SHOP_WEEK_CARD_COUNT,
        () => 0,
      ),
      alreadyOpen,
    );
    const extraCards = amarketShopCardSkus().slice(0, 8);
    assert.equal(
      amarketKeepShopWeekSkus(
        extraCards,
        amarketShopCardSkus(),
        AMARKET_SHOP_WEEK_CARD_COUNT,
        () => 0,
      ).length,
      4,
    );

    const shelf = pickAmarketShopWeekSkus(amarketMulberry32(11)).map((sku) => ({
      sku,
    }));
    const mixed = amarketMixShopDayOffers(shelf, "2026-12-31");
    const mixedAgain = amarketMixShopDayOffers(shelf, "2026-12-31");
    const mixedNextDay = amarketMixShopDayOffers(shelf, "2027-01-01");
    assert.deepEqual(
      mixed.map((row) => row.sku),
      mixedAgain.map((row) => row.sku),
    );
    assert.notDeepEqual(
      mixed.map((row) => row.sku),
      mixedNextDay.map((row) => row.sku),
    );
    const grouped = [
      ...shelf.filter((row) => row.sku.startsWith("card:")),
      ...shelf.filter((row) => row.sku.startsWith("component:")),
      ...shelf.filter((row) => row.sku.startsWith("virus:")),
    ];
    assert.notDeepEqual(
      mixed.map((row) => row.sku),
      grouped.map((row) => row.sku),
    );
  });
});
