/**
 * Newbie shield: ends at the first of 14 play days or any ServerHub upgrade
 * at level 5. Once ended (flag), never returns.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  NEWBIE_PROTECTION_DAYS,
  NEWBIE_SERVER_LEVEL_EXIT,
  type ServerAxesLevels,
} from "@h4ck/shared";
import {
  isNewbieProtected,
  newbieShieldInputFromRow,
  playDaysSince,
} from "../../apps/server/src/h4ck/newbie.ts";

function allAt(level: number): ServerAxesLevels {
  return {
    memoryLevel: level,
    powerLevel: level,
    speedLevel: level,
    securityLevel: level,
    lootLevel: level,
  };
}

const AXES = Object.keys(allAt(0)) as (keyof ServerAxesLevels)[];

describe("newbie shield constants", () => {
  it("uses 14 days and server upgrade level 5", () => {
    assert.equal(NEWBIE_PROTECTION_DAYS, 14);
    assert.equal(NEWBIE_SERVER_LEVEL_EXIT, 5);
  });
});

describe("isNewbieProtected", () => {
  const now = new Date("2026-12-05T12:00:00.000Z");
  const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);

  it("keeps the shield with 50 data", () => {
    const row = {
      memory_used: 50,
      memory_level: 1,
      power_level: 0,
      speed_level: 0,
      security_level: 0,
      loot_level: 0,
      newbie_shield_ended: false,
      created_at: now,
    };
    const r = isNewbieProtected(newbieShieldInputFromRow(row, now));
    assert.equal(r.protected, true);
    assert.equal(r.playDays, 0);
    assert.equal(r.shouldMarkEnded, false);
    assert.match(r.reason ?? "", /14 days.*level 5/);
    assert.doesNotMatch(r.reason ?? "", /data|[\u2013\u2014]/);
  });

  it("keeps the shield with every upgrade at level 4", () => {
    const r = isNewbieProtected({
      accountCreatedAt: now,
      serverLevels: allAt(4),
      now,
    });
    assert.equal(r.protected, true);
    assert.equal(r.shouldMarkEnded, false);
  });

  for (const axis of AXES) {
    it(`ends when ${axis} reaches level 5`, () => {
      const r = isNewbieProtected({
        accountCreatedAt: now,
        serverLevels: { ...allAt(0), [axis]: 5 },
        now,
      });
      assert.equal(r.protected, false);
      assert.equal(r.shouldMarkEnded, true);
    });
  }

  it("ends after 14 play days", () => {
    const before = isNewbieProtected({
      accountCreatedAt: daysAgo(13),
      serverLevels: allAt(0),
      now,
    });
    assert.equal(before.protected, true);

    assert.equal(playDaysSince(daysAgo(14), now), 14);
    const r = isNewbieProtected({
      accountCreatedAt: daysAgo(14),
      serverLevels: allAt(0),
      now,
    });
    assert.equal(r.protected, false);
    assert.equal(r.shouldMarkEnded, true);
  });

  it("stays ended when the permanent flag is set", () => {
    const r = isNewbieProtected({
      accountCreatedAt: now,
      serverLevels: allAt(0),
      shieldEnded: true,
      now,
    });
    assert.equal(r.protected, false);
    assert.equal(r.shouldMarkEnded, false);
  });
});
