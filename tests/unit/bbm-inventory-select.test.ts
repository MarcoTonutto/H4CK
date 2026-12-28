import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { MarketPacketOption } from "@h4ck/shared";
import { groupInventoryDataByTarget } from "../../apps/web/src/lib/bbmInventoryGroups.ts";
import {
  inventoryDataCanSelect,
  inventorySelectAllState,
  pruneInventorySelection,
  selectAllUnlockedInventoryData,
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

  it("selects every unlocked row and leaves locked data out", () => {
    const groups = groupInventoryDataByTarget([
      packet({
        id: "duna",
        subjectId: "duna",
        subjectLabel: "DunaTheDog",
        qty: 12,
      }),
      packet({
        id: "cafe",
        subjectId: "cafe",
        subjectLabel: "CafeWiFi_NPC",
        qty: 4,
      }),
      packet({
        id: "park",
        subjectId: "park",
        subjectLabel: "ParkingMeter_NPC",
        qty: 9,
        locked: true,
        npcSaleQuote: 0,
      }),
      packet({
        id: "listed",
        subjectId: "listed",
        subjectLabel: "LibraryWifi_NPC",
        qty: 6,
        listed: true,
        npcSaleQuote: 0,
      }),
    ]);
    const selected = selectAllUnlockedInventoryData(groups);
    assert.deepEqual([...selected].sort(), ["npc:cafe", "npc:duna"]);
    assert.equal(inventorySelectAllState(groups, selected), "all");
    assert.equal(
      inventorySelectAllState(groups, new Set(["npc:duna"])),
      "some",
    );
    const sale = selectedInventoryDataSale(groups, selected);
    assert.equal(sale.qty, 16);
    assert.equal(sale.paid, 1600);
    assert.equal(
      sale.lines.some((line) => line.subjectId === "park"),
      false,
    );
  });

  it("keeps infected data on its own sale line when selecting all", () => {
    const groups = groupInventoryDataByTarget([
      packet({
        id: "clean",
        subjectId: "duna",
        subjectLabel: "DunaTheDog",
        qty: 4,
      }),
      packet({
        id: "trap",
        subjectId: "duna",
        subjectLabel: "DunaTheDog",
        qty: 2,
        infected: true,
      }),
      packet({
        id: "locked-trap",
        subjectId: "cafe",
        subjectLabel: "CafeWiFi_NPC",
        qty: 3,
        infected: true,
        locked: true,
        npcSaleQuote: 0,
      }),
    ]);
    const selected = selectAllUnlockedInventoryData(groups);
    assert.equal(selected.has("npc:duna"), true);
    assert.equal(selected.has("infected:trap"), true);
    assert.equal(selected.has("infected:locked-trap"), false);
    const sale = selectedInventoryDataSale(groups, selected);
    assert.equal(sale.lines.length, 2);
    assert.equal(sale.qty, 6);
    const infectedLine = sale.lines.find((line) => line.packetId === "trap");
    const cleanLine = sale.lines.find((line) => line.packetId == null);
    assert.equal(infectedLine?.qty, 2);
    assert.equal(cleanLine?.qty, 4);
    assert.equal(cleanLine?.subjectId, "duna");
  });
});
