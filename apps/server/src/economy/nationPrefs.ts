/**
 * Live nation × product preferences (Disinfo MVP).
 * Seeded from static nationSectorAffinity × 100; mutated by disinfo hits + daily drift.
 */
import {
  DISINFO_DAILY_DRIFT_PCT,
  HQ_NATION_MULT,
  INDUSTRY_SECTOR_IDS,
  INDUSTRY_SECTORS,
  WORLD_NATION_LIST,
  affinityFromPreferencePct,
  applyDisinfoShift,
  clampPreferencePct,
  disinfoShiftPct,
  nationModFromAffinity,
  nationSectorAffinity,
  randomDailyDriftPct,
  type DisinfoDirection,
  type IndustrySectorId,
  type WorldNationId,
  isIndustrySectorId,
  isWorldNationId,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { getGlobalClock } from "../clock.js";
import { pool, query } from "../db/pool.js";

const DRIFT_WATERMARK_KEY = "nation_pref_drift_last_settled_game_day";

let seedPromise: Promise<void> | null = null;

async function insertSeedRows(client: PoolClient): Promise<void> {
  const { rows } = await client.query<{ n: string }>(
    `SELECT COUNT(*)::text AS n FROM nation_sector_prefs`,
  );
  if (Number(rows[0]?.n ?? 0) > 0) return;

  const values: unknown[] = [];
  const placeholders: string[] = [];
  let i = 1;
  for (const nation of WORLD_NATION_LIST) {
    for (const sectorId of INDUSTRY_SECTOR_IDS) {
      const pref = clampPreferencePct(
        nationSectorAffinity(nation.id, sectorId) * 100,
      );
      placeholders.push(`($${i++}, $${i++}, $${i++})`);
      values.push(nation.id, sectorId, pref);
    }
  }
  await client.query(
    `INSERT INTO nation_sector_prefs (nation_id, sector_id, preference)
     VALUES ${placeholders.join(", ")}
     ON CONFLICT DO NOTHING`,
    values,
  );
}

/** Idempotent seed of 23×20 prefs from static affinities. */
export async function ensureNationPrefsSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = (async () => {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await insertSeedRows(client);
        await client.query("COMMIT");
      } catch (err) {
        await client.query("ROLLBACK");
        seedPromise = null;
        throw err;
      } finally {
        client.release();
      }
    })();
  }
  await seedPromise;
}

export async function getPreferencePct(
  nationId: WorldNationId,
  sectorId: IndustrySectorId,
  client?: PoolClient,
): Promise<number> {
  await ensureNationPrefsSeeded();
  const q = client ?? { query: pool.query.bind(pool) };
  const { rows } = await q.query<{ preference: number }>(
    `SELECT preference FROM nation_sector_prefs
     WHERE nation_id = $1 AND sector_id = $2`,
    [nationId, sectorId],
  );
  if (rows[0]) return Number(rows[0].preference);
  return clampPreferencePct(nationSectorAffinity(nationId, sectorId) * 100);
}

export async function getLiveAffinity(
  nationId: WorldNationId,
  sectorId: IndustrySectorId,
  client?: PoolClient,
): Promise<number> {
  const pref = await getPreferencePct(nationId, sectorId, client);
  return affinityFromPreferencePct(pref);
}

export async function getLiveNationMod(
  nationId: WorldNationId,
  sectorId: IndustrySectorId,
  isHq: boolean,
  client?: PoolClient,
): Promise<number> {
  const affinity = await getLiveAffinity(nationId, sectorId, client);
  return nationModFromAffinity(affinity, isHq);
}

/** Full preference map for friendship / GlobalNews23. */
export async function loadAllPrefsMap(
  client?: PoolClient,
): Promise<Map<WorldNationId, Map<IndustrySectorId, number>>> {
  await ensureNationPrefsSeeded();
  const sql = `SELECT nation_id, sector_id, preference FROM nation_sector_prefs`;
  const { rows } = client
    ? await client.query<{
        nation_id: string;
        sector_id: string;
        preference: number;
      }>(sql)
    : await query<{
        nation_id: string;
        sector_id: string;
        preference: number;
      }>(sql);

  const map = new Map<WorldNationId, Map<IndustrySectorId, number>>();
  for (const n of WORLD_NATION_LIST) {
    map.set(n.id, new Map());
  }
  for (const row of rows) {
    if (!isWorldNationId(row.nation_id) || !isIndustrySectorId(row.sector_id)) {
      continue;
    }
    map.get(row.nation_id)?.set(row.sector_id, Number(row.preference));
  }
  // Fill gaps from seed
  for (const n of WORLD_NATION_LIST) {
    const row = map.get(n.id)!;
    for (const sid of INDUSTRY_SECTOR_IDS) {
      if (!row.has(sid)) {
        row.set(sid, clampPreferencePct(nationSectorAffinity(n.id, sid) * 100));
      }
    }
  }
  return map;
}

export async function deriveLiveFriends(): Promise<
  Map<WorldNationId, WorldNationId[]>
> {
  const { loadLiveNationRelations } = await import("./nationRelations.js");
  const relations = await loadLiveNationRelations();
  const out = new Map<WorldNationId, WorldNationId[]>();
  for (const [id, lists] of relations) {
    out.set(id, [...lists.allies, ...lists.friends]);
  }
  return out;
}

export async function topLiveSectorsForNation(
  nationId: WorldNationId,
  limit = 5,
): Promise<
  Array<{ sectorId: IndustrySectorId; name: string; affinity: number }>
> {
  await ensureNationPrefsSeeded();
  const { rows } = await query<{ sector_id: string; preference: number }>(
    `SELECT sector_id, preference FROM nation_sector_prefs
     WHERE nation_id = $1`,
    [nationId],
  );
  const bySector = new Map(
    rows.map((r) => [r.sector_id, Number(r.preference)] as const),
  );
  const ranked = INDUSTRY_SECTOR_IDS.map((sectorId) => {
    const pref =
      bySector.get(sectorId) ??
      clampPreferencePct(nationSectorAffinity(nationId, sectorId) * 100);
    return {
      sectorId,
      name: INDUSTRY_SECTORS[sectorId].name,
      affinity: affinityFromPreferencePct(pref),
      preferencePct: pref,
    };
  }).sort(
    (a, b) =>
      b.affinity - a.affinity || a.name.localeCompare(b.name),
  );
  return ranked.slice(0, Math.max(1, limit)).map(({ sectorId, name, affinity }) => ({
    sectorId,
    name,
    affinity,
  }));
}

/** All 20 product prefs for one nation (public Products layer). */
export async function listNationProductPrefs(
  nationId: WorldNationId,
): Promise<
  Array<{
    sectorId: IndustrySectorId;
    name: string;
    preferencePct: number;
    affinity: number;
  }>
> {
  await ensureNationPrefsSeeded();
  const { rows } = await query<{ sector_id: string; preference: number }>(
    `SELECT sector_id, preference FROM nation_sector_prefs
     WHERE nation_id = $1`,
    [nationId],
  );
  const bySector = new Map(
    rows.map((r) => [r.sector_id, Number(r.preference)] as const),
  );
  return INDUSTRY_SECTOR_IDS.map((sectorId) => {
    const preferencePct =
      bySector.get(sectorId) ??
      clampPreferencePct(nationSectorAffinity(nationId, sectorId) * 100);
    return {
      sectorId,
      name: INDUSTRY_SECTORS[sectorId].name,
      preferencePct,
      affinity: affinityFromPreferencePct(preferencePct),
    };
  }).sort((a, b) => b.preferencePct - a.preferencePct || a.name.localeCompare(b.name));
}

export async function applyDisinfoPreferenceShift(
  client: PoolClient,
  opts: {
    nationId: WorldNationId;
    sectorId: IndustrySectorId;
    direction: DisinfoDirection;
    dataQty: number;
    /** Multiplier from Electoral Interference (default 1). */
    shiftMult?: number;
  },
): Promise<{
  before: number;
  after: number;
  shiftPct: number;
  dataQty: number;
}> {
  await ensureNationPrefsSeeded();
  const mult =
    typeof opts.shiftMult === "number" &&
    Number.isFinite(opts.shiftMult) &&
    opts.shiftMult > 0
      ? opts.shiftMult
      : 1;
  const shiftPct = disinfoShiftPct(opts.dataQty) * mult;
  const { rows } = await client.query<{ preference: number }>(
    `SELECT preference FROM nation_sector_prefs
     WHERE nation_id = $1 AND sector_id = $2
     FOR UPDATE`,
    [opts.nationId, opts.sectorId],
  );
  let before: number;
  if (rows[0]) {
    before = Number(rows[0].preference);
  } else {
    before = clampPreferencePct(
      nationSectorAffinity(opts.nationId, opts.sectorId) * 100,
    );
    await client.query(
      `INSERT INTO nation_sector_prefs (nation_id, sector_id, preference)
       VALUES ($1, $2, $3)
       ON CONFLICT DO NOTHING`,
      [opts.nationId, opts.sectorId, before],
    );
  }
  const after = applyDisinfoShift(before, opts.direction, shiftPct);
  await client.query(
    `UPDATE nation_sector_prefs
     SET preference = $3, updated_at = now()
     WHERE nation_id = $1 AND sector_id = $2`,
    [opts.nationId, opts.sectorId, after],
  );
  const { syncNationRelationsFromPrefs } = await import("./nationRelations.js");
  await syncNationRelationsFromPrefs(client);
  return { before, after, shiftPct, dataQty: opts.dataQty };
}

/**
 * Daily UTC drift ±0.1% per product per nation. Idempotent via world_state watermark.
 */
export async function runMidnightNationPrefDrift(): Promise<{
  settledDay: string | null;
  rowsUpdated: number;
}> {
  const clock = getGlobalClock();
  const gameDay = clock.gameDayUtc;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await insertSeedRows(client);

    const { rows: wm } = await client.query<{ value: string }>(
      `SELECT value FROM world_state WHERE key = $1 FOR UPDATE`,
      [DRIFT_WATERMARK_KEY],
    );
    const last = wm[0]?.value ?? null;
    if (last === gameDay) {
      await client.query("COMMIT");
      return { settledDay: null, rowsUpdated: 0 };
    }

    const { rows: prefs } = await client.query<{
      nation_id: string;
      sector_id: string;
      preference: number;
    }>(
      `SELECT nation_id, sector_id, preference
       FROM nation_sector_prefs
       FOR UPDATE`,
    );

    let rowsUpdated = 0;
    for (const row of prefs) {
      const next = clampPreferencePct(
        Number(row.preference) + randomDailyDriftPct(),
      );
      if (next === Number(row.preference)) continue;
      await client.query(
        `UPDATE nation_sector_prefs
         SET preference = $3, updated_at = now()
         WHERE nation_id = $1 AND sector_id = $2`,
        [row.nation_id, row.sector_id, next],
      );
      rowsUpdated += 1;
    }

    await client.query(
      `INSERT INTO world_state (key, value)
       VALUES ($1, $2)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      [DRIFT_WATERMARK_KEY, gameDay],
    );
    const { syncNationRelationsFromPrefs } = await import(
      "./nationRelations.js"
    );
    await syncNationRelationsFromPrefs(client);
    await client.query("COMMIT");
    return { settledDay: gameDay, rowsUpdated };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/** Re-export constants useful to routes/smokes. */
export {
  DISINFO_DAILY_DRIFT_PCT,
  HQ_NATION_MULT,
  nationModFromAffinity,
};
