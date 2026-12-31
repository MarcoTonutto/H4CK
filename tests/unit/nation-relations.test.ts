import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  INDUSTRY_SECTOR_IDS,
  NATION_ALLY_SIMILARITY_MIN,
  NATION_ENEMY_SIMILARITY_MAX,
  NATION_FRIEND_SIMILARITY_MIN,
  WORLD_NATION_IDS,
  deriveNationRelationPairs,
  deriveNationRelationsFromPrefs,
  deriveSeedNationRelations,
  nationRelationFromSimilarity,
  preferenceSimilarity,
  seedNationPreferenceMap,
  statePowerFromSeed,
  statePowerPartsFromSeed,
  stateTempPower,
  type IndustrySectorId,
  type WorldNationId,
} from "@h4ck/shared";

function prefsFromValues(
  values: Partial<Record<WorldNationId, number>>,
): Map<WorldNationId, Map<IndustrySectorId, number>> {
  const map = new Map<WorldNationId, Map<IndustrySectorId, number>>();
  for (const id of WORLD_NATION_IDS) {
    const fill = values[id] ?? 50;
    const row = new Map<IndustrySectorId, number>();
    for (const sectorId of INDUSTRY_SECTOR_IDS) {
      row.set(sectorId, fill);
    }
    map.set(id, row);
  }
  return map;
}

describe("Nation relation thresholds", () => {
  it("uses the decided similarity floors and keeps both directions equal", () => {
    assert.equal(NATION_ALLY_SIMILARITY_MIN, 0.95);
    assert.equal(NATION_FRIEND_SIMILARITY_MIN, 0.8);
    assert.equal(NATION_ENEMY_SIMILARITY_MAX, 0.36);
    assert.equal(nationRelationFromSimilarity(0.95), "ally");
    assert.equal(nationRelationFromSimilarity(0.949), "friend");
    assert.equal(nationRelationFromSimilarity(0.8), "friend");
    assert.equal(nationRelationFromSimilarity(0.799), "indifferent");
    assert.equal(nationRelationFromSimilarity(0.361), "indifferent");
    assert.equal(nationRelationFromSimilarity(0.36), "enemy");
    assert.equal(nationRelationFromSimilarity(0.2), "enemy");
  });

  it("does not cap friends at four and stays reciprocal", () => {
    const prefs = prefsFromValues({
      golia: 90,
      goro: 90,
      tuscaria: 90,
      braka: 90,
      homiria_nord: 90,
      porran: 90,
      weren: 90,
    });
    const relations = deriveNationRelationsFromPrefs(prefs);
    const golia = relations.get("golia")!;
    assert.ok(golia.allies.length > 4, "allies are not capped at four");
    for (const other of golia.allies) {
      assert.ok(
        relations.get(other)!.allies.includes("golia"),
        `${other} lists golia as ally`,
      );
    }
    const pairs = deriveNationRelationPairs(prefs);
    assert.equal(pairs.length, (23 * 22) / 2);
  });

  it("keeps power on allies times five plus friends plus one company", () => {
    const parts = statePowerPartsFromSeed("golia");
    assert.equal(
      statePowerFromSeed("golia"),
      stateTempPower({
        allies: parts.allies,
        friendlyStates: parts.friendlyStates,
        companiesInTerritory: 1,
      }),
    );
    assert.equal(parts.companiesInTerritory, 1);
    const lists = deriveSeedNationRelations().get("golia")!;
    assert.equal(parts.allies, lists.allies.length);
    assert.equal(parts.friendlyStates, lists.friends.length);
    assert.equal(
      lists.allies.length +
        lists.friends.length +
        lists.indifferent.length +
        lists.enemies.length,
      22,
    );
  });

  it("keeps the existing similarity formula", () => {
    const same = INDUSTRY_SECTOR_IDS.map(() => 40);
    const opposite = INDUSTRY_SECTOR_IDS.map((_, i) => (i % 2 === 0 ? 0 : 100));
    assert.equal(preferenceSimilarity(same, same), 1);
    const seed = seedNationPreferenceMap();
    const golia = INDUSTRY_SECTOR_IDS.map(
      (sid) => seed.get("golia")!.get(sid) ?? 0,
    );
    const goro = INDUSTRY_SECTOR_IDS.map(
      (sid) => seed.get("goro")!.get(sid) ?? 0,
    );
    assert.ok(preferenceSimilarity(golia, goro) >= 0.95);
    assert.equal(opposite.length, 20);
  });
});
