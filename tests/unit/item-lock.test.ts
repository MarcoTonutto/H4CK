import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dataGroupLockKey } from "@h4ck/shared";

describe("inventory lock keys", () => {
  it("locks the whole clean data group for a target", () => {
    assert.equal(
      dataGroupLockKey({ subjectKind: "npc", subjectId: "npc-duna-the-dog" }),
      "npc:npc-duna-the-dog",
    );
  });

  it("locks an infected data group by packet", () => {
    assert.equal(
      dataGroupLockKey({
        infected: true,
        packetId: "packet-1",
        subjectKind: "npc",
        subjectId: "npc-duna-the-dog",
      }),
      "infected:packet-1",
    );
  });
});
