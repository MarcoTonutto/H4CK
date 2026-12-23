import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { MarketPacketOption } from "@h4ck/shared";
import { groupInventoryDataByTarget } from "../../apps/web/src/lib/bbmInventoryGroups.ts";
import {
  inventoryDataCanSelect,
  pruneInventorySelection,
  selectedInventoryDataSale,
} from "../../apps/web/src/lib/bbmInventorySelect.ts";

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

describe("BigBlackMarket inventory data selection", () => {
  it("sells only free data of the selected rows at the current sale price", () => {
    const groups = groupInventoryDataByTarget([
      packet({
        id: "duna",
        subjectId: "duna",
        subjectLabel: "DunaTheDog",
        qty: 12,
      }),
      packet({
        id: "cafe-free",
        subjectId: "cafe",
        subjectLabel: "CafeWiFi_NPC",
        qty: 4,
      }),
      packet({
        id: "cafe-listed",
        subjectId: "cafe",
        subjectLabel: "CafeWiFi_NPC",
        qty: 6,
        listed: true,
        npcSaleQuote: 0,
      }),
    ]);
    const sale = selectedInventoryDataSale(
      groups,
      new Set(["npc:duna", "npc:cafe"]),
    );
    assert.equal(sale.lines.length, 2);
    assert.equal(sale.qty, 16);
    assert.equal(sale.paid, 1600);
    const cafe = sale.lines.find((line) => line.subjectId === "cafe");
    assert.equal(cafe?.qty, 4);
  });

  it("does not select a row with no free data", () => {
    const groups = groupInventoryDataByTarget([
      packet({
        id: "listed",
        subjectId: "duna",
        qty: 8,
        listed: true,
        npcSaleQuote: 0,
      }),
    ]);
    assert.equal(inventoryDataCanSelect(groups[0]!), false);
    const sale = selectedInventoryDataSale(groups, new Set(["npc:duna"]));
    assert.equal(sale.lines.length, 0);
    assert.equal(sale.qty, 0);
    assert.equal(sale.paid, 0);
  });

  it("drops keys that are gone or no longer free after a sale", () => {
    const groups = groupInventoryDataByTarget([
      packet({ id: "duna", subjectId: "duna", qty: 5 }),
    ]);
    const next = pruneInventorySelection(
      new Set(["npc:duna", "npc:cafe"]),
      groups,
    );
    assert.deepEqual([...next], ["npc:duna"]);
  });
});
