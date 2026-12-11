/**
 * Dead Drop Donut: dynamic Interception fail bumps + permanent upgrades.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEAD_DROP_DONUT_LEVEL_COSTS,
  DEAD_DROP_DONUT_MAX_LEVEL,
  DEAD_DROP_DONUT_PRICE,
  DEAD_DROP_DONUT_REDUCTION_PER_LEVEL,
  DEAD_DROP_DONUT_UPGRADE_NAMES,
  DEAD_DROP_DONUT_ZERO_LEVELS,
  INTERCEPTION_FAIL_COMPANY_MAX,
  INTERCEPTION_FAIL_COMPANY_MIN,
  INTERCEPTION_FAIL_NATION_MAX,
  INTERCEPTION_FAIL_NATION_MIN,
  INTERCEPTION_FAIL_PERSON_MAX,
  INTERCEPTION_FAIL_PERSON_MIN,
  TRACKING_AFTER_POLICE,
  TRACKING_DECAY_MS,
  applyDeadDropDonutBumpReduction,
  deadDropDonutKeepFactor,
  deadDropDonutNextCost,
  hackSuccessChance,
  interceptionFailBump,
  interceptionFailBumpForAttacker,
  trackingAfterPolice,
  trackingDecayWindowMs,
} from "@h4ck/shared";

describe("Dead Drop Donut store and upgrade curve", () => {
  it("locks Store price and shared level costs", () => {
    assert.equal(DEAD_DROP_DONUT_PRICE, 80_000);
    assert.equal(DEAD_DROP_DONUT_MAX_LEVEL, 5);
    assert.equal(DEAD_DROP_DONUT_REDUCTION_PER_LEVEL, 0.1);
    assert.deepEqual(
      [...DEAD_DROP_DONUT_LEVEL_COSTS],
      [20_000, 100_000, 500_000, 2_500_000, 12_500_000],
    );
    assert.equal(deadDropDonutNextCost(0), 20_000);
    assert.equal(deadDropDonutNextCost(4), 12_500_000);
    assert.equal(deadDropDonutNextCost(5), null);
  });

  it("exposes Marco-approved English display names", () => {
    assert.equal(DEAD_DROP_DONUT_UPGRADE_NAMES.quiet_keys, "Log Wipe");
    assert.equal(DEAD_DROP_DONUT_UPGRADE_NAMES.bot_blanket, "Zombie Proxies");
    assert.equal(DEAD_DROP_DONUT_UPGRADE_NAMES.quick_cool, "Lay Low");
    assert.equal(DEAD_DROP_DONUT_UPGRADE_NAMES.soft_restart, "Burner Identity");
  });

  it("keeps a linear factor that never reaches zero", () => {
    assert.equal(deadDropDonutKeepFactor(0), 1);
    assert.equal(deadDropDonutKeepFactor(1), 0.9);
    assert.equal(deadDropDonutKeepFactor(5), 0.5);
    assert.equal(applyDeadDropDonutBumpReduction(0.2, 5), 0.1);
  });
});

describe("dynamic Interception fail bump", () => {
  it("uses min when success chance is near 1 (easy target)", () => {
    const person = interceptionFailBump({
      kind: "npc",
      power: 100,
      secTarget: 1,
    });
    assert.ok(person >= INTERCEPTION_FAIL_PERSON_MIN);
    assert.ok(person < INTERCEPTION_FAIL_PERSON_MIN + 0.01);

    const company = interceptionFailBump({
      kind: "company",
      power: 500,
      secTarget: 100,
    });
    assert.ok(company >= INTERCEPTION_FAIL_COMPANY_MIN);
    assert.ok(company < INTERCEPTION_FAIL_COMPANY_MIN + 0.05);

    const nation = interceptionFailBump({
      kind: "state",
      power: 10_000,
      secTarget: 250,
    });
    assert.ok(nation >= INTERCEPTION_FAIL_NATION_MIN);
    assert.ok(nation < INTERCEPTION_FAIL_NATION_MIN + 0.05);
  });

  it("uses max when success chance is near 0 (impossible target)", () => {
    const person = interceptionFailBump({
      kind: "player",
      power: 1,
      secTarget: 10_000,
    });
    assert.ok(
      Math.abs(person - INTERCEPTION_FAIL_PERSON_MAX) < 0.001,
      `person near max, got ${person}`,
    );

    const company = interceptionFailBump({
      kind: "company",
      power: 1,
      secTarget: 10_000,
    });
    assert.ok(Math.abs(company - INTERCEPTION_FAIL_COMPANY_MAX) < 0.001);

    const nation = interceptionFailBump({
      kind: "state",
      power: 1,
      secTarget: 10_000,
    });
    assert.ok(Math.abs(nation - INTERCEPTION_FAIL_NATION_MAX) < 0.001);
  });

  it("matches min + (max-min)×(1-p) with shared hackSuccessChance", () => {
    const power = 10;
    const sec = 62;
    const p = hackSuccessChance(power, sec);
    const expected =
      INTERCEPTION_FAIL_PERSON_MIN +
      (INTERCEPTION_FAIL_PERSON_MAX - INTERCEPTION_FAIL_PERSON_MIN) * (1 - p);
    const got = interceptionFailBump({ kind: "npc", power, secTarget: sec });
    assert.ok(Math.abs(got - expected) < 1e-12);
  });

  it("applies Log Wipe to manual and Zombie Proxies to agents separately", () => {
    const raw = interceptionFailBump({
      kind: "npc",
      power: 10,
      secTarget: 10,
    });
    const manual = interceptionFailBumpForAttacker({
      kind: "npc",
      power: 10,
      secTarget: 10,
      fromAgent: false,
      levels: { ...DEAD_DROP_DONUT_ZERO_LEVELS, quietKeys: 5, botBlanket: 0 },
    });
    const agent = interceptionFailBumpForAttacker({
      kind: "npc",
      power: 10,
      secTarget: 10,
      fromAgent: true,
      levels: { ...DEAD_DROP_DONUT_ZERO_LEVELS, quietKeys: 5, botBlanket: 0 },
    });
    assert.ok(Math.abs(manual - raw * 0.5) < 1e-12);
    assert.ok(
      Math.abs(agent - raw) < 1e-12,
      "Zombie Proxies 0 leaves agent raw",
    );
  });

  it("keeps AI heat scale at 1 before upgrades (same as manual raw)", () => {
    const manual = interceptionFailBumpForAttacker({
      kind: "company",
      power: 50,
      secTarget: 120,
      fromAgent: false,
      heatScale: 1,
    });
    const agent = interceptionFailBumpForAttacker({
      kind: "company",
      power: 50,
      secTarget: 120,
      fromAgent: true,
      heatScale: 1,
    });
    assert.equal(manual, agent);
  });
});

describe("Lay Low and Burner Identity", () => {
  it("shortens decay and lowers post-raid start", () => {
    assert.equal(trackingDecayWindowMs(0), TRACKING_DECAY_MS);
    assert.equal(trackingDecayWindowMs(5), TRACKING_DECAY_MS * 0.5);
    assert.equal(trackingAfterPolice(0), TRACKING_AFTER_POLICE);
    assert.equal(trackingAfterPolice(5), TRACKING_AFTER_POLICE * 0.5);
  });
});
