/**
 * Inventory grouping for BigBlackMarket data.
 * One row per target: total held, free to sell, and listed.
 * Cards and viruses stay one row per object.
 */
import { formatMoney, type MarketPacketOption } from "@h4ck/shared";

export interface InventoryDataGroup {
  key: string;
  subjectKind: MarketPacketOption["subjectKind"];
  subjectId: string;
  subjectLabel: string;
  qty: number;
  availableQty: number;
  listedQty: number;
  camouflagingQty?: number;
  infected?: boolean;
  packetId?: string;
  locked?: boolean;
}

export function inventoryDataGroupKey(
  subjectKind: string,
  subjectId: string,
): string {
  return `${subjectKind}:${subjectId}`;
}

function packetAvailable(packet: MarketPacketOption): boolean {
  return packet.usableForScamSale && !packet.listed && !packet.locked && !packet.camouflaging;
}

export function groupInventoryDataByTarget(
  packets: MarketPacketOption[],
): InventoryDataGroup[] {
  const groups: InventoryDataGroup[] = [];
  const index = new Map<string, number>();
  for (const packet of packets) {
    const key = packet.infected
      ? `infected:${packet.id}`
      : inventoryDataGroupKey(packet.subjectKind, packet.subjectId);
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
        camouflagingQty: packet.camouflaging ? packet.qty : 0,
        infected: Boolean(packet.infected),
        packetId: packet.infected ? packet.id : undefined,
        locked: Boolean(packet.locked),
      });
      continue;
    }
    const group = groups[existingAt]!;
    group.qty += packet.qty;
    if (packetAvailable(packet)) group.availableQty += packet.qty;
    if (packet.listed) group.listedQty += packet.qty;
    if (packet.camouflaging)
      group.camouflagingQty = (group.camouflagingQty ?? 0) + packet.qty;
    if (packet.locked) group.locked = true;
  }
  return groups;
}

export function findInventoryDataGroup(
  packets: MarketPacketOption[],
  subjectKind: string,
  subjectId: string,
  packetId?: string,
): InventoryDataGroup | null {
  const groups = groupInventoryDataByTarget(packets);
  if (packetId) {
    return groups.find((group) => group.packetId === packetId) ?? null;
  }
  return (
    groups.find(
      (group) =>
        !group.infected &&
        group.subjectKind === subjectKind &&
        group.subjectId === subjectId,
    ) ?? null
  );
}

export function inventoryDataGroupStatus(group: InventoryDataGroup): string {
  const base =
    group.availableQty > 0 && group.listedQty > 0
      ? `Ready · ${formatMoney(group.listedQty)} listed`
      : group.availableQty > 0
        ? "Ready"
        : group.listedQty > 0
          ? "Listed on BigBlackMarket"
          : "Cannot be sold";
  const camouflaging = group.camouflagingQty ?? 0;
  const status =
    camouflaging > 0
      ? group.availableQty === 0 && group.listedQty === 0
        ? "Camouflaging"
        : `${base} · ${formatMoney(camouflaging)} camouflaging`
      : base;
  const withLock = group.locked ? `Locked. ${status}` : status;
  if (!group.infected) return withLock;
  return `Infected group. Only you can see this mark. ${withLock}`;
}
