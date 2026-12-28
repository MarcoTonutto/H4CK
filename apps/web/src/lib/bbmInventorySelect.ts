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

/**
 * Same cap as POST /api/market/sell-npc-batch.
 * High enough to sell every unlocked inventory row in one sale:
 * world seed already has 66 targets, plus player targets and separate infected rows.
 */
export const BBM_SELL_BATCH_MAX_LINES = 500;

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

/** Unlocked rows with free data. Locked, listed-only, reserved, and camouflaging rows stay out. */
export function selectableInventoryDataKeys(
  groups: InventoryDataGroup[],
): string[] {
  return groups.filter(inventoryDataCanSelect).map((group) => group.key);
}

export function selectAllUnlockedInventoryData(
  groups: InventoryDataGroup[],
): Set<string> {
  return new Set(selectableInventoryDataKeys(groups));
}

export function inventorySelectAllState(
  groups: InventoryDataGroup[],
  selectedKeys: ReadonlySet<string>,
): "none" | "some" | "all" {
  const selectable = selectableInventoryDataKeys(groups);
  if (selectable.length === 0) return "none";
  let selected = 0;
  for (const key of selectable) {
    if (selectedKeys.has(key)) selected += 1;
  }
  if (selected === 0) return "none";
  if (selected === selectable.length) return "all";
  return "some";
}
