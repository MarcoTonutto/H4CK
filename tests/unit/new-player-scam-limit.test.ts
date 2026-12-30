import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  NEW_PLAYER_SCAM_DAILY_LIMIT_FRACTION,
  NEW_PLAYER_SCAM_LIMIT_DAYS,
  computeScamTake,
  exceedsNewPlayerScamLimit,
  isNewPlayerScamLimited,
  newPlayerScamDailyLimit,
  newPlayerScamLimitMessage,
} from "@h4ck/shared";

describe("daily Scam limit on new players", () => {
  it("applies for the first 14 game days only", () => {
    assert.equal(NEW_PLAYER_SCAM_LIMIT_DAYS, 14);
    assert.equal(isNewPlayerScamLimited(0), true);
    assert.equal(isNewPlayerScamLimited(13), true);
    assert.equal(isNewPlayerScamLimited(14), false);
    assert.equal(isNewPlayerScamLimited(30), false);
  });

  it("allows a quarter of the midnight balance", () => {
    assert.equal(NEW_PLAYER_SCAM_DAILY_LIMIT_FRACTION, 0.25);
    assert.equal(newPlayerScamDailyLimit(10_000), 2_500);
    assert.equal(newPlayerScamDailyLimit(0), 0);
    assert.equal(
      newPlayerScamDailyLimit(10_003),
      computeScamTake(10_003, 1000),
    );
  });

  it("accepts the exact limit and refuses anything above", () => {
    const over = (taken: number, take: number) =>
      exceedsNewPlayerScamLimit({ limit: 2_500, taken, take });
    assert.equal(over(0, 2_500), false);
    assert.equal(over(1_000, 1_500), false);
    assert.equal(over(1_000, 1_501), true);
    assert.equal(over(2_500, 0), false);
  });

  it("explains the refusal without revealing amounts", () => {
    const message = newPlayerScamLimitMessage(false);
    assert.match(message, /25 percent/);
    assert.match(message, /after midnight/);
    assert.match(newPlayerScamLimitMessage(true), /Use less data/);
  });
});
