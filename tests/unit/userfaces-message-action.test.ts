/**
 * Profile Message action visibility helpers.
 * Message stays visible on other profiles; disabled reason comes from
 * existing canMessage rules (players + Gambero only), not new policy.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  messageActionDisabledReason,
  PROFILE_ACTION_ORDER,
} from "../../apps/web/src/lib/userfacesMessageAction.ts";

describe("PROFILE_ACTION_ORDER", () => {
  it("is targets, friends, message, hack", () => {
    assert.deepEqual([...PROFILE_ACTION_ORDER], [
      "targets",
      "friends",
      "message",
      "hack",
    ]);
  });
});

describe("messageActionDisabledReason", () => {
  it("enables Message for messageable players", () => {
    assert.equal(
      messageActionDisabledReason({
        isSelf: false,
        canMessage: true,
        kind: "player",
      }),
      null,
    );
  });

  it("disables Message for NPCs that are not messageable (still show control)", () => {
    const reason = messageActionDisabledReason({
      isSelf: false,
      canMessage: false,
      kind: "npc",
    });
    assert.ok(reason);
    assert.match(reason!, /NPC/i);
  });

  it("disables Message on self", () => {
    assert.match(
      messageActionDisabledReason({
        isSelf: true,
        canMessage: false,
        kind: "player",
      }) ?? "",
      /yourself/i,
    );
  });
});
