/**
 * Nation relations from live product tastes (Marco 2026-12-31).
 * Similarity is the existing preference formula. Thresholds are inclusive
 * on the ally, friend, and enemy edges as decided.
 */

import {
  INDUSTRY_SECTOR_IDS,
  type IndustrySectorId,
} from "./sectors.js";
import { preferenceSimilarity } from "./disinfo.js";
import {
  NPC_COMPANY_BY_NATION,
  WORLD_NATION_LIST,
  nationSectorAffinity,
  type WorldNationId,
} from "./world.js";

/** Ally when similarity is at least this value. */
export const NATION_ALLY_SIMILARITY_MIN = 0.95;

/** Friend when similarity is at least this value and below the ally floor. */
export const NATION_FRIEND_SIMILARITY_MIN = 0.8;

/** Enemy when similarity is at most this value. */
export const NATION_ENEMY_SIMILARITY_MAX = 0.36;

export type NationRelationKind =
  | "ally"
  | "friend"
  | "indifferent"
  | "enemy";

export interface NationRelationLists {
  allies: WorldNationId[];
  friends: WorldNationId[];
  indifferent: WorldNationId[];
  enemies: WorldNationId[];
}

export interface NationRelationPair {
  nationA: WorldNationId;
  nationB: WorldNationId;
  similarity: number;
  relation: NationRelationKind;
}

export function nationRelationFromSimilarity(
  similarity: number,
): NationRelationKind {
  const sim = Number.isFinite(similarity) ? similarity : 0;
  if (sim >= NATION_ALLY_SIMILARITY_MIN) return "ally";
  if (sim >= NATION_FRIEND_SIMILARITY_MIN) return "friend";
  if (sim > NATION_ENEMY_SIMILARITY_MAX) return "indifferent";
  return "enemy";
}

export function orderedNationPair(
  a: WorldNationId,
  b: WorldNationId,
): [WorldNationId, WorldNationId] {
  return a < b ? [a, b] : [b, a];
}

function preferenceVector(
  prefsByNation: ReadonlyMap<
    WorldNationId,
    ReadonlyMap<IndustrySectorId, number>
  >,
  nationId: WorldNationId,
): number[] {
  const row = prefsByNation.get(nationId);
  return INDUSTRY_SECTOR_IDS.map((sid) => row?.get(sid) ?? 50);
}

/** Seed tastes: static affinity × 100, same values written at first boot. */
export function seedNationPreferenceMap(): Map<
  WorldNationId,
  Map<IndustrySectorId, number>
> {
  const map = new Map<WorldNationId, Map<IndustrySectorId, number>>();
  for (const nation of WORLD_NATION_LIST) {
    const row = new Map<IndustrySectorId, number>();
    for (const sectorId of INDUSTRY_SECTOR_IDS) {
      row.set(sectorId, nationSectorAffinity(nation.id, sectorId) * 100);
    }
    map.set(nation.id, row);
  }
  return map;
}

export function deriveNationRelationPairs(
  prefsByNation: ReadonlyMap<
    WorldNationId,
    ReadonlyMap<IndustrySectorId, number>
  >,
): NationRelationPair[] {
  const ids = WORLD_NATION_LIST.map((n) => n.id);
  const vectors = new Map<WorldNationId, number[]>();
  for (const id of ids) {
    vectors.set(id, preferenceVector(prefsByNation, id));
  }
  const pairs: NationRelationPair[] = [];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const left = ids[i]!;
      const right = ids[j]!;
      const [nationA, nationB] = orderedNationPair(left, right);
      const similarity = preferenceSimilarity(
        vectors.get(nationA)!,
        vectors.get(nationB)!,
      );
      pairs.push({
        nationA,
        nationB,
        similarity,
        relation: nationRelationFromSimilarity(similarity),
      });
    }
  }
  return pairs;
}

export function deriveNationRelationsFromPrefs(
  prefsByNation: ReadonlyMap<
    WorldNationId,
    ReadonlyMap<IndustrySectorId, number>
  >,
): Map<WorldNationId, NationRelationLists> {
  const out = new Map<WorldNationId, NationRelationLists>();
  for (const nation of WORLD_NATION_LIST) {
    out.set(nation.id, {
      allies: [],
      friends: [],
      indifferent: [],
      enemies: [],
    });
  }
  for (const pair of deriveNationRelationPairs(prefsByNation)) {
    const left = out.get(pair.nationA)!;
    const right = out.get(pair.nationB)!;
    if (pair.relation === "ally") {
      left.allies.push(pair.nationB);
      right.allies.push(pair.nationA);
    } else if (pair.relation === "friend") {
      left.friends.push(pair.nationB);
      right.friends.push(pair.nationA);
    } else if (pair.relation === "enemy") {
      left.enemies.push(pair.nationB);
      right.enemies.push(pair.nationA);
    } else {
      left.indifferent.push(pair.nationB);
      right.indifferent.push(pair.nationA);
    }
  }
  for (const lists of out.values()) {
    lists.allies.sort();
    lists.friends.sort();
    lists.indifferent.sort();
    lists.enemies.sort();
  }
  return out;
}

export function deriveSeedNationRelations(): Map<
  WorldNationId,
  NationRelationLists
> {
  return deriveNationRelationsFromPrefs(seedNationPreferenceMap());
}

/**
 * Power parts from seed tastes and the current thresholds.
 * Enemies and indifferent nations do not enter the formula.
 */
export function statePowerPartsFromSeed(nationId: WorldNationId): {
  allies: number;
  friendlyStates: number;
  companiesInTerritory: number;
  allyIds: WorldNationId[];
  friendIds: WorldNationId[];
} {
  return statePowerPartsFromLists(
    nationId,
    deriveSeedNationRelations().get(nationId) ?? {
      allies: [],
      friends: [],
      indifferent: [],
      enemies: [],
    },
  );
}

export function statePowerPartsFromLists(
  nationId: WorldNationId,
  lists: NationRelationLists,
): {
  allies: number;
  friendlyStates: number;
  companiesInTerritory: number;
  allyIds: WorldNationId[];
  friendIds: WorldNationId[];
} {
  return {
    allies: lists.allies.length,
    friendlyStates: lists.friends.length,
    companiesInTerritory: NPC_COMPANY_BY_NATION[nationId] ? 1 : 0,
    allyIds: lists.allies,
    friendIds: lists.friends,
  };
}

export function nationRelationHeadlineCopy(opts: {
  nameA: string;
  nameB: string;
  relation: NationRelationKind;
}): { title: string; body: string } {
  const pair = `${opts.nameA} and ${opts.nameB}`;
  if (opts.relation === "ally") {
    return {
      title: `${pair} are now allies`,
      body: `${pair} now stand as allies. Product tastes across the twenty goods are close enough for an alliance.`,
    };
  }
  if (opts.relation === "friend") {
    return {
      title: `${pair} are now friends`,
      body: `${pair} now stand as friends. Product tastes are similar, but not close enough for an alliance.`,
    };
  }
  if (opts.relation === "enemy") {
    return {
      title: `${pair} are now enemies`,
      body: `${pair} now stand as enemies. Product tastes have moved far apart.`,
    };
  }
  return {
    title: `${pair} are now indifferent`,
    body: `${pair} now stand as indifferent. Product tastes are neither close nor far enough for friendship or enmity.`,
  };
}
