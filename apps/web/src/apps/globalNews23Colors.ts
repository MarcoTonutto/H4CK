import {
  deriveAllianceGroups,
  mapFillFromTasteLean,
  preferenceMapFromProducts,
  productTasteLean,
  type GlobalNewsNationCard,
  type NationRelationLists,
  type WorldNationId,
} from "@h4ck/shared";

export type AtlasLayer = "politics" | "products";

export function relationsFromCards(
  nations: GlobalNewsNationCard[],
): Map<WorldNationId, NationRelationLists> {
  const map = new Map<WorldNationId, NationRelationLists>();
  for (const nation of nations) {
    map.set(nation.id, {
      allies: nation.allies.map((row) => row.id),
      friends: nation.friends.map((row) => row.id),
      indifferent: (nation.indifferent ?? []).map((row) => row.id),
      enemies: (nation.enemies ?? nation.rivals ?? []).map((row) => row.id),
    });
  }
  return map;
}

export function nationTasteLean(nation: GlobalNewsNationCard): number {
  return productTasteLean(
    preferenceMapFromProducts(nation.products),
    nation.id,
  );
}

export function fillForNation(
  nation: GlobalNewsNationCard,
  nations: GlobalNewsNationCard[],
  layer: AtlasLayer,
): string {
  if (layer === "products") {
    return mapFillFromTasteLean(nationTasteLean(nation));
  }
  const groups = deriveAllianceGroups(relationsFromCards(nations));
  const group = groups.find((row) => row.memberIds.includes(nation.id));
  if (!group) return mapFillFromTasteLean(nationTasteLean(nation));
  const members = nations.filter((row) => group.memberIds.includes(row.id));
  const avg =
    members.reduce((sum, row) => sum + nationTasteLean(row), 0) /
    Math.max(1, members.length);
  return mapFillFromTasteLean(avg);
}

export const TASTE_LEGEND: Array<{ lean: number; label: string }> = [
  { lean: -60, label: "Left-leaning products" },
  { lean: 0, label: "Mixed products" },
  { lean: 60, label: "Right-leaning products" },
];
