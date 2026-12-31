import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatGroupedInteger,
  formatMoney,
  parseGroupedInteger,
} from "@h4ck/shared";

describe("thousands separators", () => {
  it("groups thousands with a dot", () => {
    assert.equal(formatMoney(10000000), "10.000.000");
    assert.equal(formatMoney(1000), "1.000");
    assert.equal(formatMoney(999), "999");
    assert.equal(formatMoney(0), "0");
    assert.equal(formatMoney(-10000), "-10.000");
    assert.equal(formatGroupedInteger("10000000"), "10.000.000");
    assert.equal(formatGroupedInteger(10000000n), "10.000.000");
  });

  it("reads plain digits and grouped paste without changing the value", () => {
    assert.equal(parseGroupedInteger("10000000"), 10000000);
    assert.equal(parseGroupedInteger("10.000.000"), 10000000);
    assert.equal(parseGroupedInteger("10,000,000"), 10000000);
    assert.equal(parseGroupedInteger("10 000 000"), 10000000);
    assert.equal(Number.isNaN(parseGroupedInteger("")), true);
    assert.equal(Number.isNaN(parseGroupedInteger("abc")), true);
  });
});
