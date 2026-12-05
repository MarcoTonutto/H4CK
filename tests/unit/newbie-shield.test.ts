/**
 * Newbie PvP shield: &lt;50 data, ends at first of 14 play days or CPU level 2.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  NEWBIE_DATA_THRESHOLD,
  NEWBIE_POWER_LEVEL_EXIT,
  NEWBIE_PROTECTION_DAYS,
} from "@h4ck/shared";
import { isNewbieProtected, playDaysSince } from "../../apps/server/src/h4ck/newbie.ts";

describe("newbie shield constants", () => {
  it("uses two weeks and CPU level 2 exit", () => {
    assert.equal(NEWBIE_PROTECTION_DAYS, 14);
    assert.equal(NEWBIE_POWER_LEVEL_EXIT, 2);
    assert.equal(NEWBIE_DATA_THRESHOLD, 50);
  });
});

describe("isNewbieProtected", () => {
  const now = new Date("2026-12-05T12:00:00.000Z");

  it("protects low-data accounts before the day cap and CPU exit", () => {
    const r = isNewbieProtected({
      totalData: 10,
      accountCreatedAt: now,
      powerLevel: 1,
      now,
    });
    assert.equal(r.protected, true);
    assert.equal(r.playDays, 0);
  });

  it("ends when data reaches the threshold", () => {
    assert.equal(
      isNewbieProtected({
        totalData: NEWBIE_DATA_THRESHOLD,
        accountCreatedAt: now,
        powerLevel: 0,
        now,
      }).protected,
      false,
    );
  });

  it("ends at CPU power_level exit even with low data", () => {
    assert.equal(
      isNewbieProtected({
        totalData: 5,
        accountCreatedAt: now,
        powerLevel: NEWBIE_POWER_LEVEL_EXIT,
        now,
      }).protected,
      false,
    );
  });

  it("ends after NEWBIE_PROTECTION_DAYS play days", () => {
    const old = new Date(now.getTime() - NEWBIE_PROTECTION_DAYS * 86_400_000);
    assert.ok(playDaysSince(old, now) >= NEWBIE_PROTECTION_DAYS);
    assert.equal(
      isNewbieProtected({
        totalData: 5,
        accountCreatedAt: old,
        powerLevel: 0,
        now,
      }).protected,
      false,
    );
  });
});
