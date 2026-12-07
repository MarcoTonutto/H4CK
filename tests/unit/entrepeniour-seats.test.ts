/**
 * Entrepeniour seats: progressive open price, HQ move cost, red-close window.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  COMPANY_NEGATIVE_CLOSE_DAYS,
  COMPANY_NEGATIVE_WARNING_DAYS,
  HQ_MOVE_COST,
  SEAT_OPEN_BASE_COST,
  SEAT_OPEN_COST_MULTIPLIER,
  nextSeatOpenCost,
} from "@h4ck/shared";

describe("nextSeatOpenCost (lifetime opens)", () => {
  it("prices the first extra seat at 10M from HQ-only lifetime count", () => {
    assert.equal(nextSeatOpenCost(1), SEAT_OPEN_BASE_COST);
    assert.equal(nextSeatOpenCost(1), 10_000_000);
  });

  it("triples for each further lifetime open", () => {
    assert.equal(nextSeatOpenCost(2), 30_000_000);
    assert.equal(nextSeatOpenCost(3), 90_000_000);
    assert.equal(
      nextSeatOpenCost(4),
      SEAT_OPEN_BASE_COST * SEAT_OPEN_COST_MULTIPLIER ** 3,
    );
  });

  it("does not drop when the caller passes a lower current seat count", () => {
    // Closing a seat must not reduce price: callers pass seats_opened_count,
    // which only increases. A lower live seat count must not be used.
    assert.equal(nextSeatOpenCost(3), 90_000_000);
    assert.notEqual(nextSeatOpenCost(2), nextSeatOpenCost(3));
  });
});

describe("HQ move and red close constants", () => {
  it("locks HQ move cost at 10M", () => {
    assert.equal(HQ_MOVE_COST, 10_000_000);
  });

  it("locks continuous red close at 30 game days with warning at day 23", () => {
    assert.equal(COMPANY_NEGATIVE_CLOSE_DAYS, 30);
    assert.equal(COMPANY_NEGATIVE_WARNING_DAYS, 23);
    assert.equal(
      COMPANY_NEGATIVE_CLOSE_DAYS - COMPANY_NEGATIVE_WARNING_DAYS,
      7,
    );
  });
});
