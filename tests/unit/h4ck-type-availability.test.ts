/**
 * H4CK type picker must honour target.protected (newbie shield) with a clear reason.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { H4ckStatusResponse, HackTarget } from "@h4ck/shared";
import { typeAvailability } from "../../apps/web/src/lib/h4ckTypeAvailability.ts";

const status = {
  money: 1_000_000,
  memory: { blocks: { stealData: false } },
} as H4ckStatusResponse;

describe("typeAvailability newbie shield", () => {
  it("disables every hack type when target.protected is set", () => {
    const target: HackTarget = {
      id: "acct-1",
      kind: "player",
      label: "FreshMeat",
      protected: true,
      protectionReason:
        "Newbie shield: lasts 14 days (day 1) or until any ServerHub upgrade reaches level 5.",
      hasUsableIntel: false,
    };
    for (const hackType of [
      "steal_data",
      "scam",
      "spy",
      "disinfo",
      "hidden_port",
      "sabotage",
      "block_services",
      "electoral_interference",
    ] as const) {
      const gate = typeAvailability(hackType, target, status);
      assert.equal(gate.available, false);
      assert.match(gate.reason ?? "", /Newbie shield/);
    }
    const shield = typeAvailability("counter_hack", target, status);
    assert.equal(
      shield.available,
      true,
      "Counter-hack remains available on newbie-protected targets",
    );
  });

  it("allows steal when target is not protected", () => {
    const target: HackTarget = {
      id: "acct-1",
      kind: "player",
      label: "Veteran",
      protected: false,
      protectionReason: null,
      hasUsableIntel: true,
    };
    const gate = typeAvailability("steal_data", target, status);
    assert.equal(gate.available, true);
    assert.equal(gate.reason, null);
  });

  it("allows Block Services on nations with enough money", () => {
    const target: HackTarget = {
      id: "state-golia",
      kind: "state",
      label: "Golia",
      protected: false,
      protectionReason: null,
      hasUsableIntel: false,
    };
    const gate = typeAvailability("block_services", target, status);
    assert.equal(gate.available, true);
    assert.equal(gate.reason, null);
  });

  it("rejects Block Services on non-nation targets", () => {
    const target: HackTarget = {
      id: "company-civicnet-domo",
      kind: "company",
      label: "CivicNet Domo",
      protected: false,
      protectionReason: null,
      hasUsableIntel: true,
    };
    const gate = typeAvailability("block_services", target, status);
    assert.equal(gate.available, false);
    assert.match(gate.reason ?? "", /nations/i);
  });

  it("disables Counter-hack on seed and other companies", () => {
    const seed: HackTarget = {
      id: "company-civicnet-domo",
      kind: "company",
      label: "CivicNet Domo",
      protected: false,
      protectionReason: null,
      ownedByViewer: false,
      hasUsableIntel: true,
    };
    const gate = typeAvailability("counter_hack", seed, status);
    assert.equal(gate.available, false);
    assert.match(gate.reason ?? "", /own company/i);
  });

  it("allows Counter-hack only on the viewer own company", () => {
    const own: HackTarget = {
      id: "company-uuid-own",
      kind: "company",
      label: "MyCorp",
      protected: false,
      protectionReason: null,
      ownedByViewer: true,
      hasUsableIntel: false,
    };
    const shield = typeAvailability("counter_hack", own, status);
    assert.equal(shield.available, true);
    assert.equal(shield.reason, null);
    const steal = typeAvailability("steal_data", own, status);
    assert.equal(steal.available, false);
    assert.match(steal.reason ?? "", /own company/i);
  });
});
