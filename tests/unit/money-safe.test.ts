/**
 * Confronti wallet BIGINT senza Number() oltre i limiti sicuri.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  moneyBigInt,
  moneyIsNegative,
  moneyLessThan,
} from "../../apps/server/src/economy/moneySafe.js";

describe("moneySafe BIGINT", () => {
  it("confronta saldi sotto e sopra MAX_SAFE_INTEGER", () => {
    assert.equal(moneyLessThan("100", 500), true);
    assert.equal(moneyLessThan("500", 500), false);
    assert.equal(moneyLessThan("501", 500), false);

    const huge = "9007199254740993"; // beyond MAX_SAFE_INTEGER
    // Number() cannot round-trip the exact integer; BigInt can.
    assert.notEqual(String(Number(huge)), huge);
    assert.equal(moneyBigInt(huge).toString(), huge);
    assert.equal(moneyLessThan(huge, Number.MAX_SAFE_INTEGER), false);
    assert.equal(moneyLessThan(String(Number.MAX_SAFE_INTEGER), huge), true);
  });

  it("rileva saldi negativi senza Number()", () => {
    assert.equal(moneyIsNegative("-1"), true);
    assert.equal(moneyIsNegative("0"), false);
    assert.equal(moneyIsNegative("1"), false);
    assert.equal(moneyIsNegative(-3), true);
  });
});
