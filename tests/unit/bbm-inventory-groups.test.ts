import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { MarketPacketOption } from "@h4ck/shared";
import {
  findInventoryDataGroup,
  groupInventoryDataByTarget,
  inventoryDataGroupStatus,
} from "../../apps/web/src/lib/bbmInventoryGroups.ts";

function packet(
  partial: Partial<MarketPacketOption> &
    Pick<MarketPacketOption, "id" | "subjectId" | "qty">,
): MarketPacketOption {
  return {
    subjectLabel: partial.subjectLabel ?? partial.subjectId,
    subjectKind: partial.subjectKind ?? "npc",
    usableForScamSale: partial.usableForScamSale ?? true,
    listed: partial.listed ?? false,
    npcSaleQuote: partial.npcSaleQuote ?? partial.qty * 100,
    ...partial,
  };
}

describe("BigBlackMarket inventory data groups", () => {
  it("merges stacks of the same target and keeps other targets separate", () => {
    const groups = groupInventoryDataByTarget([
      packet({ id: "a", subjectId: "duna", subjectLabel: "DunaTheDog", qty: 12 }),
      packet({ id: "b", subjectId: "duna", subjectLabel: "DunaTheDog", qty: 7 }),
      packet({
        id: "c",
        subjectId: "cafe",
        subjectLabel: "CafeWiFi_NPC",
        qty: 4,
      }),
    ]);
    assert.equal(groups.length, 2);
    assert.equal(groups[0]!.subjectLabel, "DunaTheDog");
    assert.equal(groups[0]!.qty, 19);
    assert.equal(groups[0]!.availableQty, 19);
    assert.equal(groups[1]!.subjectLabel, "CafeWiFi_NPC");
    assert.equal(groups[1]!.qty, 4);
  });

  it("does not merge the same id across different target kinds", () => {
    const groups = groupInventoryDataByTarget([
      packet({
        id: "p",
        subjectKind: "player",
        subjectId: "same",
        subjectLabel: "Ada",
        qty: 3,
      }),
      packet({
        id: "n",
        subjectKind: "npc",
        subjectId: "same",
        subjectLabel: "Ada",
        qty: 5,
      }),
    ]);
    assert.equal(groups.length, 2);
    assert.equal(groups[0]!.qty, 3);
    assert.equal(groups[1]!.qty, 5);
  });

  it("counts listed data in the total and leaves free data sellable", () => {
    const groups = groupInventoryDataByTarget([
      packet({ id: "free", subjectId: "duna", qty: 10 }),
      packet({
        id: "listed",
        subjectId: "duna",
        qty: 6,
        listed: true,
        usableForScamSale: true,
        npcSaleQuote: 0,
      }),
    ]);
    assert.equal(groups.length, 1);
    assert.equal(groups[0]!.qty, 16);
    assert.equal(groups[0]!.availableQty, 10);
    assert.equal(groups[0]!.listedQty, 6);
    assert.equal(inventoryDataGroupStatus(groups[0]!), "Ready · 6 listed");
  });

  it("finds a group after a partial sale leaves one packet", () => {
    const remaining = [
      packet({ id: "left", subjectId: "duna", subjectLabel: "DunaTheDog", qty: 8 }),
    ];
    const group = findInventoryDataGroup(remaining, "npc", "duna");
    assert.equal(group?.qty, 8);
    assert.equal(inventoryDataGroupStatus(group!), "Ready");
  });

  it("keeps an infected group separate and names the mark", () => {
    const groups = groupInventoryDataByTarget([
      packet({ id: "clean", subjectId: "duna", subjectLabel: "DunaTheDog", qty: 4 }),
      packet({
        id: "trap",
        subjectId: "duna",
        subjectLabel: "DunaTheDog",
        qty: 2,
        infected: true,
      }),
    ]);
    assert.equal(groups.length, 2);
    const infected = groups.find((group) => group.infected);
    assert.equal(infected?.qty, 2);
    assert.match(
      inventoryDataGroupStatus(infected!),
      /Infected group. Only you can see this mark/,
    );
  });

  it("marks a locked group and keeps it unsellable", () => {
    const groups = groupInventoryDataByTarget([
      packet({
        id: "locked",
        subjectId: "duna",
        subjectLabel: "DunaTheDog",
        qty: 9,
        locked: true,
        npcSaleQuote: 0,
      }),
    ]);
    assert.equal(groups[0]!.locked, true);
    assert.equal(groups[0]!.availableQty, 0);
    assert.match(inventoryDataGroupStatus(groups[0]!), /^Locked\./);
  });

  it("keeps a locked listed group without a free quantity", () => {
    const groups = groupInventoryDataByTarget([
      packet({
        id: "free",
        subjectId: "duna",
        subjectLabel: "DunaTheDog",
        qty: 4,
        locked: true,
        npcSaleQuote: 0,
      }),
      packet({
        id: "listed",
        subjectId: "duna",
        subjectLabel: "DunaTheDog",
        qty: 2,
        listed: true,
        locked: true,
        usableForScamSale: true,
        npcSaleQuote: 0,
      }),
    ]);
    assert.equal(groups.length, 1);
    assert.equal(groups[0]!.locked, true);
    assert.equal(groups[0]!.qty, 6);
    assert.equal(groups[0]!.availableQty, 0);
    assert.equal(groups[0]!.listedQty, 2);
    assert.equal(
      inventoryDataGroupStatus(groups[0]!),
      "Locked. Listed on BigBlackMarket",
    );
  });
});
