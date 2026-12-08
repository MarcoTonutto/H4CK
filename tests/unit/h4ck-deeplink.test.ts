/**
 * UserFaces → H4CK deep link gating.
 * Regression: marking apply "done" before status loaded, then cancelling the
 * in-flight search when status arrived, left step=type with target=null so
 * the hack type grid never rendered.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { HackTarget } from "@h4ck/shared";
import {
  deepLinkSearchQuery,
  fallbackHackTargetFromDeepLink,
  gateH4ckDeepLink,
  hackTargetCategoryForKind,
  matchDeepLinkTarget,
  type H4ckDeepLinkTarget,
} from "../../apps/web/src/lib/h4ckDeepLink.ts";

const link: H4ckDeepLinkTarget = {
  targetId: "npc-cafe-wifi",
  targetKind: "npc",
  targetLabel: "CafeWiFi",
};

describe("gateH4ckDeepLink", () => {
  it("waits until H4CK status is ready (avoids cancel race)", () => {
    assert.equal(
      gateH4ckDeepLink({
        initialTarget: link,
        alreadyApplied: false,
        statusReady: false,
        manualSlotsFull: false,
      }).action,
      "wait",
    );
  });

  it("applies with sync fallback once status is ready", () => {
    const gate = gateH4ckDeepLink({
      initialTarget: link,
      alreadyApplied: false,
      statusReady: true,
      manualSlotsFull: false,
    });
    assert.equal(gate.action, "apply");
    if (gate.action !== "apply") return;
    assert.equal(gate.fallback.id, link.targetId);
    assert.equal(gate.fallback.kind, "npc");
    assert.equal(gate.fallback.label, "CafeWiFi");
    assert.equal(gate.category, "person");
    assert.equal(gate.searchQuery, "CafeWiFi");
    assert.equal(gate.fallback.hasUsableIntel, false);
  });

  it("stays idle after already applied even when status flips", () => {
    // Simulates the old bug path: first effect marked done, cleanup cancelled
    // the search, second effect saw alreadyApplied and never set target.
    assert.equal(
      gateH4ckDeepLink({
        initialTarget: link,
        alreadyApplied: true,
        statusReady: true,
        manualSlotsFull: false,
      }).action,
      "idle",
    );
  });

  it("waits while every Parallel Threads slot is full", () => {
    assert.equal(
      gateH4ckDeepLink({
        initialTarget: link,
        alreadyApplied: false,
        statusReady: true,
        manualSlotsFull: true,
      }).action,
      "wait",
    );
  });

  it("applies when a slot is free even with another job running", () => {
    assert.equal(
      gateH4ckDeepLink({
        initialTarget: link,
        alreadyApplied: false,
        statusReady: true,
        manualSlotsFull: false,
      }).action,
      "apply",
    );
  });

  it("is idle without a deep link", () => {
    assert.equal(
      gateH4ckDeepLink({
        initialTarget: null,
        alreadyApplied: false,
        statusReady: true,
        manualSlotsFull: false,
      }).action,
      "idle",
    );
  });
});

describe("deep link helpers", () => {
  it("maps kinds and matches search results by id+kind", () => {
    assert.equal(hackTargetCategoryForKind("npc"), "person");
    assert.equal(hackTargetCategoryForKind("player"), "person");
    assert.equal(hackTargetCategoryForKind("company"), "company");
    assert.equal(hackTargetCategoryForKind("state"), "nation");

    const playerLink: H4ckDeepLinkTarget = {
      targetId: "acct-1",
      targetKind: "player",
      targetLabel: "AliceLongNickNameExtraXX",
    };
    assert.equal(playerLink.targetLabel.length, 24);
    assert.equal(deepLinkSearchQuery(playerLink).length, 24);
    assert.equal(
      deepLinkSearchQuery({
        ...playerLink,
        targetLabel: `${playerLink.targetLabel}Z`,
      }).length,
      24,
    );
    assert.deepEqual(fallbackHackTargetFromDeepLink(playerLink), {
      id: "acct-1",
      kind: "player",
      label: "AliceLongNickNameExtraXX",
      hasUsableIntel: false,
      protected: false,
      protectionReason: null,
    });

    const results: HackTarget[] = [
      { id: "other", kind: "npc", label: "Other" },
      {
        id: "npc-cafe-wifi",
        kind: "npc",
        label: "CafeWiFi",
        estimates: {
          steal_data: { successChance: 0.9, durationMs: 1000 },
          scam: { successChance: 0.8, durationMs: 1000 },
        },
      },
    ];
    const match = matchDeepLinkTarget(results, link);
    assert.ok(match);
    assert.equal(match!.estimates?.steal_data?.successChance, 0.9);
    assert.equal(
      matchDeepLinkTarget(results, {
        ...link,
        targetId: "missing",
      }),
      null,
    );
  });
});
