import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  VANITY_SPECIAL_DAILY_ONE_IN,
  VANITY_SPECIAL_PRICE,
  VANITY_SPECIAL_STOCK,
  VANITY_SPECIALS,
  VANITY_ULTRA_CARD_CHANCE,
  VANITY_ULTRA_CARD_PRICE,
  VANITY_ULTRA_CARD_STOCK,
  VANITY_ULTRA_CARDS,
  amarketCardLookup,
  amarketSeriesPrize,
  isKnownAmarketCard,
  vanityDailySpecialRoll,
  vanityUltraCardRoll,
} from "../../packages/shared/src/index.ts";

describe("vanity update", () => {
  it("keeps the 50 special objects and 5 ultra cards decided by Marco", () => {
    assert.equal(VANITY_SPECIALS.length, 50);
    assert.equal(VANITY_SPECIALS.filter((item) => item.media === "3d").length, 25);
    assert.equal(VANITY_SPECIALS.filter((item) => item.media === "2d").length, 25);
    assert.equal(VANITY_ULTRA_CARDS.length, 5);
    assert.equal(VANITY_SPECIAL_DAILY_ONE_IN, 10_000);
    assert.equal(VANITY_SPECIAL_STOCK, 1);
    assert.equal(VANITY_SPECIAL_PRICE, 100);
    assert.equal(VANITY_ULTRA_CARD_CHANCE, 0.0001);
    assert.equal(VANITY_ULTRA_CARD_STOCK, 1);
    assert.equal(VANITY_ULTRA_CARD_PRICE, 1_000_000);
    assert.equal(amarketSeriesPrize("ultra"), 0);
  });

  it("looks up ultra cards without putting them in the five series albums", () => {
    const card = amarketCardLookup("ultra-midnight-vault");
    assert.ok(card);
    assert.equal(card?.rarity, "ultra");
    assert.equal(isKnownAmarketCard("ultra-null-saint"), true);
    assert.equal(isKnownAmarketCard("not-a-card"), false);
  });

  it("rolls specials and ultra cards with the decided chances", () => {
    assert.equal(vanityDailySpecialRoll(() => 0), true);
    assert.equal(vanityDailySpecialRoll(() => 0.0002), false);
    assert.equal(vanityUltraCardRoll(() => 0), true);
    assert.equal(vanityUltraCardRoll(() => 0.0002), false);
  });
});
