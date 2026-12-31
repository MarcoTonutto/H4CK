/**
 * Live alliance groups from ally pairs, plus map colors from product taste.
 * Allies share a color because they share tastes. Hue follows the left/right
 * mix of the twenty products.
 */

import {
  INDUSTRY_SECTOR_IDS,
  INDUSTRY_SECTORS,
  type IndustrySectorId,
} from "./sectors.js";
import {
  WORLD_NATION_IDS,
  WORLD_NATION_LIST,
  nationSectorAffinity,
  type WorldNationId,
} from "./world.js";
import type { NationRelationLists } from "./nation-relations.js";

export interface NationAllianceGroup {
  id: string;
  name: string;
  memberIds: WorldNationId[];
}

const SEED_ALLIANCE_NAMES: Array<{
  name: string;
  members: readonly WorldNationId[];
}> = [
  {
    name: "The Karnath Compact",
    members: ["braka", "golia", "goro", "homiria_nord", "porran", "tuscaria"],
  },
  {
    name: "The Domo Charter",
    members: ["amaran", "amyriad", "domo", "zaniry"],
  },
  {
    name: "The Southfield Compact",
    members: ["homiria_sud", "lasty", "parateni"],
  },
  {
    name: "The Quay Understanding",
    members: ["malla", "unidas"],
  },
  {
    name: "Clearwater Ports",
    members: ["boloenta", "samassa"],
  },
];

function sortedCopy(ids: readonly WorldNationId[]): WorldNationId[] {
  return [...ids].sort();
}

function sameMembers(
  a: readonly WorldNationId[],
  b: readonly WorldNationId[],
): boolean {
  if (a.length !== b.length) return false;
  const left = sortedCopy(a);
  const right = sortedCopy(b);
  return left.every((id, i) => id === right[i]);
}

function isSubset(
  inner: readonly WorldNationId[],
  outer: readonly WorldNationId[],
): boolean {
  const set = new Set(outer);
  return inner.every((id) => set.has(id));
}

export function allianceNameForMembers(
  memberIds: readonly WorldNationId[],
): string {
  if (memberIds.length < 2) return "No alliance";
  for (const row of SEED_ALLIANCE_NAMES) {
    if (sameMembers(memberIds, row.members)) return row.name;
  }
  for (const row of SEED_ALLIANCE_NAMES) {
    if (isSubset(memberIds, row.members) && memberIds.length >= 2) {
      return row.name;
    }
  }
  const names = sortedCopy(memberIds).map(
    (id) => WORLD_NATION_LIST.find((n) => n.id === id)?.name ?? id,
  );
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names[0]} and ${names.length - 1} others`;
}

export function deriveAllianceGroups(
  relations: ReadonlyMap<WorldNationId, NationRelationLists>,
): NationAllianceGroup[] {
  const seen = new Set<WorldNationId>();
  const groups: NationAllianceGroup[] = [];
  for (const id of WORLD_NATION_IDS) {
    if (seen.has(id)) continue;
    const stack = [id];
    const members: WorldNationId[] = [];
    seen.add(id);
    while (stack.length > 0) {
      const current = stack.pop()!;
      members.push(current);
      const allies = relations.get(current)?.allies ?? [];
      for (const ally of allies) {
        if (!seen.has(ally)) {
          seen.add(ally);
          stack.push(ally);
        }
      }
    }
    const memberIds = sortedCopy(members);
    if (memberIds.length < 2) continue;
    const name = allianceNameForMembers(memberIds);
    groups.push({
      id: memberIds.join("-"),
      name,
      memberIds,
    });
  }
  groups.sort((a, b) => a.name.localeCompare(b.name));
  return groups;
}

export function allianceNameForNation(
  nationId: WorldNationId,
  groups: readonly NationAllianceGroup[],
): string {
  return groups.find((g) => g.memberIds.includes(nationId))?.name ?? "No alliance";
}

export function seedPreferencePct(
  nationId: WorldNationId,
  sectorId: IndustrySectorId,
): number {
  return nationSectorAffinity(nationId, sectorId) * 100;
}

/** Average right-side taste minus average left-side taste, in points. */
export function productTasteLean(
  preferencePctBySector: ReadonlyMap<IndustrySectorId, number> | undefined,
  nationId?: WorldNationId,
): number {
  let right = 0;
  let left = 0;
  let rightCount = 0;
  let leftCount = 0;
  for (const sectorId of INDUSTRY_SECTOR_IDS) {
    const fallback =
      nationId != null ? seedPreferencePct(nationId, sectorId) : 50;
    const value = preferencePctBySector?.get(sectorId) ?? fallback;
    if (INDUSTRY_SECTORS[sectorId].side === "right") {
      right += value;
      rightCount += 1;
    } else {
      left += value;
      leftCount += 1;
    }
  }
  const avgRight = rightCount > 0 ? right / rightCount : 50;
  const avgLeft = leftCount > 0 ? left / leftCount : 50;
  return avgRight - avgLeft;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function mixChannel(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

function mixHex(from: string, to: string, t: number): string {
  const parse = (hex: string) => [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
  const a = parse(from);
  const b = parse(to);
  const u = clamp01(t);
  const r = mixChannel(a[0]!, b[0]!, u);
  const g = mixChannel(a[1]!, b[1]!, u);
  const bl = mixChannel(a[2]!, b[2]!, u);
  return `#${[r, g, bl].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * Map fill from product lean.
 * Left-leaning tastes go teal, mixed tastes go ochre, right-leaning tastes go rust.
 */
export function mapFillFromTasteLean(lean: number): string {
  const t = Math.max(-1, Math.min(1, lean / 65));
  if (t < 0) return mixHex("#1f6f78", "#b0893e", t + 1);
  return mixHex("#b0893e", "#a33a2c", t);
}

export function preferenceMapFromProducts(
  products:
    | ReadonlyArray<{ sectorId: IndustrySectorId; preferencePct: number }>
    | undefined,
): Map<IndustrySectorId, number> | undefined {
  if (!products || products.length === 0) return undefined;
  const map = new Map<IndustrySectorId, number>();
  for (const row of products) {
    map.set(row.sectorId, row.preferencePct);
  }
  return map;
}
