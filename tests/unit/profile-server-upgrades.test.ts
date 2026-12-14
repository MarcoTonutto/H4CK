import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  PROFILE_SERVER_UPGRADE_IDS,
  profileServerUpgradeLevels,
  SERVER_AXIS_LABELS,
} from "@h4ck/shared";

describe("profileServerUpgradeLevels", () => {
  it("lists Disk, CPU, Bandwidth, Firewall, Data Yield with current levels", () => {
    const rows = profileServerUpgradeLevels({
      memoryLevel: 1,
      powerLevel: 2,
      speedLevel: 3,
      securityLevel: 4,
      lootLevel: 5,
    });
    assert.equal(rows.length, PROFILE_SERVER_UPGRADE_IDS.length);
    assert.deepEqual(
      rows.map((row) => [row.id, row.name, row.level]),
      [
        ["memory", SERVER_AXIS_LABELS.memory, 1],
        ["power", SERVER_AXIS_LABELS.power, 2],
        ["speed", SERVER_AXIS_LABELS.speed, 3],
        ["security", SERVER_AXIS_LABELS.security, 4],
        ["loot", SERVER_AXIS_LABELS.loot, 5],
      ],
    );
  });

  it("floors negative and non-integer levels at zero", () => {
    const rows = profileServerUpgradeLevels({
      memoryLevel: -2,
      powerLevel: 1.9,
      speedLevel: Number.NaN,
      securityLevel: 0,
      lootLevel: -1,
    });
    assert.deepEqual(
      rows.map((row) => row.level),
      [0, 1, 0, 0, 0],
    );
  });
});
