/**
 * Inventory data selection for an immediate sale.
 * Selected rows sell their free quantity. Listed or reserved data stay put.
 */
import { npcSalePrice, type TargetKind } from "@h4ck/shared";
import type { InventoryDataGroup } from "./bbmInventoryGroups";

/** Same hold as the home grid: long enough for a tap, short enough to feel like a hold. */
export const BBM_DATA_LONG_PRESS_MS = 500;

/** Same move cancel as the home grid, so scrolling does not start a selection. */
export const BBM_DATA_LONG_PRESS_MOVE_CANCEL_PX = 10;

/** Same cap as POST /api/market/sell-npc-batch. */
export const BBM_SELL_BATCH_MAX_LINES = 50;

export interface BbmNpcSaleLine {
  subjectKind: TargetKind;
  subjectId: string;
  qty: number;
  packetId?: string;
}

export function inventoryDataCanSelect(group: InventoryDataGroup): boolean {
  return group.availableQty > 0 && !group.locked;
}

export function selectedInventoryDataGroups(
  groups: InventoryDataGroup[],
  selectedKeys: ReadonlySet<string>,
): InventoryDataGroup[] {
  return groups.filter(
    (group) => selectedKeys.has(group.key) && inventoryDataCanSelect(group),
  );
}

export function selectedInventoryDataSale(
  groups: InventoryDataGroup[],
  selectedKeys: ReadonlySet<string>,
): { lines: BbmNpcSaleLine[]; qty: number; paid: number } {
  const selected = selectedInventoryDataGroups(groups, selectedKeys);
  const lines = selected.map((group) => ({
    subjectKind: group.subjectKind,
    subjectId: group.subjectId,
    qty: group.availableQty,
    packetId: group.packetId,
  }));
  const qty = lines.reduce((sum, line) => sum + line.qty, 0);
  return { lines, qty, paid: npcSalePrice(qty) };
}

export function pruneInventorySelection(
  selectedKeys: ReadonlySet<string>,
  groups: InventoryDataGroup[],
): Set<string> {
  const allowed = new Set(
    groups.filter(inventoryDataCanSelect).map((group) => group.key),
  );
  const next = new Set<string>();
  for (const key of selectedKeys) {
    if (allowed.has(key)) next.add(key);
  }
  return next;
}
