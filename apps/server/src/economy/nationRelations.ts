/**
 * Persist live nation relations and write GlobalNews23 articles on change.
 * Power and nation security follow allies and friends from the same lists.
 */
import {
  WORLD_NATION_LIST,
  WORLD_NATIONS,
  deriveNationRelationPairs,
  deriveNationRelationsFromPrefs,
  nationRelationHeadlineCopy,
  statePowerPartsFromLists,
  stateTargetSecurity,
  stateTempPower,
  stateWorldTargetId,
  type GlobalNewsHeadline,
  type NationRelationKind,
  type NationRelationLists,
  type WorldNationId,
  isWorldNationId,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { pool, query } from "../db/pool.js";
import { loadAllPrefsMap } from "./nationPrefs.js";

const NEWS_LIMIT = 24;

function isRelationKind(value: string): value is NationRelationKind {
  return (
    value === "ally" ||
    value === "friend" ||
    value === "indifferent" ||
    value === "enemy"
  );
}

async function updateNationSecurity(
  client: PoolClient,
  relations: Map<WorldNationId, NationRelationLists>,
): Promise<void> {
  for (const nation of WORLD_NATION_LIST) {
    const lists = relations.get(nation.id);
    if (!lists) continue;
    const power = stateTempPower(statePowerPartsFromLists(nation.id, lists));
    const sec = stateTargetSecurity(power);
    await client.query(
      `UPDATE world_targets
       SET sec_rating = $2
       WHERE id = $1 AND kind = 'state'`,
      [stateWorldTargetId(nation.id), sec],
    );
  }
}

/**
 * Recalculate every pair from current tastes.
 * The first snapshot stores relations and security without news.
 * Later changes write one English article per pair whose standing moved.
 */
export async function syncNationRelationsFromPrefs(
  client?: PoolClient,
): Promise<{ changed: number; seeded: boolean }> {
  const ownClient = !client;
  const db = client ?? (await pool.connect());
  try {
    if (ownClient) await db.query("BEGIN");
    await db.query("SELECT pg_advisory_xact_lock($1)", [115001]);
    const prefs = await loadAllPrefsMap(db);
    const pairs = deriveNationRelationPairs(prefs);
    const lists = deriveNationRelationsFromPrefs(prefs);

    const { rows: existing } = await db.query<{
      nation_a: string;
      nation_b: string;
      relation: string;
    }>(`SELECT nation_a, nation_b, relation FROM nation_relations`);

    const previous = new Map<string, NationRelationKind>();
    for (const row of existing) {
      if (!isRelationKind(row.relation)) continue;
      previous.set(`${row.nation_a}:${row.nation_b}`, row.relation);
    }
    const seeded = previous.size === 0;
    let changed = 0;

    for (const pair of pairs) {
      const key = `${pair.nationA}:${pair.nationB}`;
      const before = previous.get(key);
      await db.query(
        `INSERT INTO nation_relations (nation_a, nation_b, relation, similarity, updated_at)
         VALUES ($1, $2, $3, $4, now())
         ON CONFLICT (nation_a, nation_b) DO UPDATE SET
           relation = EXCLUDED.relation,
           similarity = EXCLUDED.similarity,
           updated_at = now()`,
        [pair.nationA, pair.nationB, pair.relation, pair.similarity],
      );
      if (seeded || !before || before === pair.relation) continue;
      const copy = nationRelationHeadlineCopy({
        nameA: WORLD_NATIONS[pair.nationA].name,
        nameB: WORLD_NATIONS[pair.nationB].name,
        relation: pair.relation,
      });
      await db.query(
        `INSERT INTO nation_relation_news (
           nation_a, nation_b, previous_relation, new_relation, title, body
         ) VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          pair.nationA,
          pair.nationB,
          before,
          pair.relation,
          copy.title,
          copy.body,
        ],
      );
      changed += 1;
    }

    await updateNationSecurity(db, lists);
    if (ownClient) await db.query("COMMIT");
    return { changed, seeded };
  } catch (err) {
    if (ownClient) await db.query("ROLLBACK");
    throw err;
  } finally {
    if (ownClient) db.release();
  }
}

export async function loadLiveNationRelations(
  client?: PoolClient,
): Promise<Map<WorldNationId, NationRelationLists>> {
  const prefs = await loadAllPrefsMap(client);
  return deriveNationRelationsFromPrefs(prefs);
}

export async function loadLiveNationPowerMap(
  client?: PoolClient,
): Promise<Map<WorldNationId, number>> {
  const relations = await loadLiveNationRelations(client);
  const powers = new Map<WorldNationId, number>();
  for (const nation of WORLD_NATION_LIST) {
    const lists = relations.get(nation.id);
    powers.set(
      nation.id,
      lists
        ? stateTempPower(statePowerPartsFromLists(nation.id, lists))
        : 1,
    );
  }
  return powers;
}

export async function liveNationPower(
  nationId: WorldNationId,
  client?: PoolClient,
): Promise<number> {
  const powers = await loadLiveNationPowerMap(client);
  return powers.get(nationId) ?? 1;
}

export async function listNationRelationNews(
  limit = NEWS_LIMIT,
): Promise<GlobalNewsHeadline[]> {
  const cap = Math.max(1, Math.min(40, Math.floor(limit)));
  const { rows } = await query<{
    id: string;
    nation_a: string;
    nation_b: string;
    title: string;
    body: string;
  }>(
    `SELECT id::text, nation_a, nation_b, title, body
     FROM nation_relation_news
     ORDER BY created_at DESC
     LIMIT $1`,
    [cap],
  );
  const headlines: GlobalNewsHeadline[] = [];
  for (const row of rows) {
    if (!isWorldNationId(row.nation_a) || !isWorldNationId(row.nation_b)) {
      continue;
    }
    headlines.push({
      id: `relation-${row.id}`,
      kind: "relation",
      title: row.title,
      body: row.body,
      nationIds: [row.nation_a, row.nation_b],
    });
  }
  return headlines;
}
