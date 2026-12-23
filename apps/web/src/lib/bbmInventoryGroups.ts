/**
 * Inventory grouping for BigBlackMarket data.
 * One row per target: total held, free to sell, and listed.
 * Cards and viruses stay one row per object.
 */
import type { MarketPacketOption } from "@h4ck/shared";

export interface InventoryDataGroup {
  key: string;
  subjectKind: MarketPacketOption["subjectKind"];
  subjectId: string;
  subjectLabel: string;
  qty: number;
  availableQty: number;
  listedQty: number;
}

export function inventoryDataGroupKey(
  subjectKind: string,
  subjectId: string,
): string {
  return `${subjectKind}:${subjectId}`;
}

function packetAvailable(packet: MarketPacketOption): boolean {
  return packet.usableForScamSale && !packet.listed;
}

export function groupInventoryDataByTarget(
  packets: MarketPacketOption[],
): InventoryDataGroup[] {
  const groups: InventoryDataGroup[] = [];
  const index = new Map<string, number>();
  for (const packet of packets) {
    const key = inventoryDataGroupKey(packet.subjectKind, packet.subjectId);
    const existingAt = index.get(key);
    if (existingAt == null) {
      index.set(key, groups.length);
      groups.push({
        key,
        subjectKind: packet.subjectKind,
        subjectId: packet.subjectId,
        subjectLabel: packet.subjectLabel,
        qty: packet.qty,
        availableQty: packetAvailable(packet) ? packet.qty : 0,
        listedQty: packet.listed ? packet.qty : 0,
      });
      continue;
    }
    const group = groups[existingAt]!;
    group.qty += packet.qty;
    if (packetAvailable(packet)) group.availableQty += packet.qty;
    if (packet.listed) group.listedQty += packet.qty;
  }
  return groups;
}

export function findInventoryDataGroup(
  packets: MarketPacketOption[],
  subjectKind: string,
  subjectId: string,
): InventoryDataGroup | null {
  return (
    groupInventoryDataByTarget(packets).find(
      (group) =>
        group.subjectKind === subjectKind && group.subjectId === subjectId,
    ) ?? null
  );
}

export function inventoryDataGroupStatus(group: InventoryDataGroup): string {
  if (group.availableQty > 0 && group.listedQty > 0) {
    return `Ready · ${group.listedQty} listed`;
  }
  if (group.availableQty > 0) return "Ready";
  if (group.listedQty > 0) return "Listed on BigBlackMarket";
  return "Cannot be sold";
}
