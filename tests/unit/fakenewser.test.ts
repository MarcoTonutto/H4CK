import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  FAKENEWSER_HACK_TYPES,
  FAKENEWSER_PRICE,
  STORE_CATALOG,
  isFakeNewserHackType,
} from "../../packages/shared/src/index.ts";

describe("FakeNewser", () => {
  it("keeps the Store unlock at 5 000 000 and only nation-only hack types", () => {
    assert.equal(FAKENEWSER_PRICE, 5_000_000);
    assert.equal(STORE_CATALOG.fakenewser.price, 5_000_000);
    assert.deepEqual([...FAKENEWSER_HACK_TYPES], [
      "disinfo",
      "block_services",
      "electoral_interference",
    ]);
    assert.equal(isFakeNewserHackType("steal_data"), false);
    assert.equal(isFakeNewserHackType("scam"), false);
    assert.equal(isFakeNewserHackType("hidden_port"), false);
    assert.equal(isFakeNewserHackType("disinfo"), true);
  });
});
