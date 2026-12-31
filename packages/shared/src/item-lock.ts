/**
 * BigBlackMarket inventory lock keys.
 * Data lock covers the whole group opened on the detail page.
 */

export type InventoryLockKind =
  | "data"
  | "card"
  | "virus"
  | "pack"
  | "component"
  | "special";

export function dataGroupLockKey(opts: {
  infected?: boolean;
  packetId?: string;
  subjectKind: string;
  subjectId: string;
}): string {
  if (opts.infected && opts.packetId) {
    return `infected:${opts.packetId}`;
  }
  return `${opts.subjectKind}:${opts.subjectId}`;
}

export type SetInventoryLockRequest =
  | {
      kind: "data";
      subjectKind: "npc" | "player" | "company" | "state";
      subjectId: string;
      packetId?: string;
      locked: boolean;
    }
  | { kind: "card"; cardId: string; locked: boolean }
  | { kind: "virus"; virusId: string; locked: boolean }
  | { kind: "pack"; packId: string; locked: boolean }
  | { kind: "component"; componentId: string; locked: boolean }
  | { kind: "special"; specialId: string; locked: boolean };

export interface SetInventoryLockResponse {
  ok: true;
  locked: boolean;
}
