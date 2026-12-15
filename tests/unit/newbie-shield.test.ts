/**
 * Newbie PvP shield: under 50 data, ends at first of 14 play days, CPU level 2,
 * or data threshold. Once ended (flag), never returns if data drops.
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
    assert.equal(r.shouldMarkEnded, false);
  });

  it("ends when data reaches the threshold and asks to persist", () => {
    const r = isNewbieProtected({
      totalData: NEWBIE_DATA_THRESHOLD,
      accountCreatedAt: now,
      powerLevel: 0,
      now,
    });
    assert.equal(r.protected, false);
    assert.equal(r.shouldMarkEnded, true);
  });

  it("ends at CPU power_level exit even with low data", () => {
    const r = isNewbieProtected({
      totalData: 5,
      accountCreatedAt: now,
      powerLevel: NEWBIE_POWER_LEVEL_EXIT,
      now,
    });
    assert.equal(r.protected, false);
    assert.equal(r.shouldMarkEnded, true);
  });

  it("ends after NEWBIE_PROTECTION_DAYS play days", () => {
    const old = new Date(now.getTime() - NEWBIE_PROTECTION_DAYS * 86_400_000);
    assert.ok(playDaysSince(old, now) >= NEWBIE_PROTECTION_DAYS);
    const r = isNewbieProtected({
      totalData: 5,
      accountCreatedAt: old,
      powerLevel: 0,
      now,
    });
    assert.equal(r.protected, false);
    assert.equal(r.shouldMarkEnded, true);
  });

  it("stays ended when the permanent flag is set even with low data", () => {
    const r = isNewbieProtected({
      totalData: 5,
      accountCreatedAt: now,
      powerLevel: 0,
      shieldEnded: true,
      now,
    });
    assert.equal(r.protected, false);
    assert.equal(r.shouldMarkEnded, false);
  });

  it("does not restore protection after data drops below the threshold", () => {
    const afterThreshold = isNewbieProtected({
      totalData: NEWBIE_DATA_THRESHOLD,
      accountCreatedAt: now,
      powerLevel: 0,
      now,
    });
    assert.equal(afterThreshold.protected, false);
    assert.equal(afterThreshold.shouldMarkEnded, true);

    const afterSell = isNewbieProtected({
      totalData: 10,
      accountCreatedAt: now,
      powerLevel: 0,
      shieldEnded: true,
      now,
    });
    assert.equal(afterSell.protected, false);
    assert.equal(afterSell.shouldMarkEnded, false);
  });
});
