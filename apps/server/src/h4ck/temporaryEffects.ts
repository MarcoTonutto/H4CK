/**
 * Load, insert, and expire temporary_effects rows for H4CK estimates.
 */
import {
  applyTemporaryEffectsToEstimate,
  assertTemporaryEffectInsert,
  type TemporaryEffectPayload,
  type TemporaryEffectStatus,
  type TemporaryEffectView,
  type TargetKind,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";

export interface TemporaryEffectRow {
  id: string;
  subject_kind: TargetKind;
  subject_id: string;
  effect_type: string;
  source_account_id: string | null;
  source_job_id: string | null;
  payload_json: TemporaryEffectPayload;
  status: TemporaryEffectStatus;
  created_at: Date;
  expires_at: Date;
  ended_at: Date | null;
}

function rowToView(row: TemporaryEffectRow): TemporaryEffectView {
  return {
    id: row.id,
    subjectKind: row.subject_kind,
    subjectId: row.subject_id,
    effectType: row.effect_type,
    sourceAccountId: row.source_account_id,
    payload: row.payload_json ?? {},
    status: row.status,
    createdAt: row.created_at.toISOString(),
    expiresAt: row.expires_at.toISOString(),
  };
}

type Queryable = Pick<PoolClient, "query"> | typeof pool;

/** Lazily mark past-due active effects as expired. */
export async function expireDueTemporaryEffects(
  client?: Queryable,
): Promise<number> {
  const runner = client ?? pool;
  const { rowCount } = await runner.query(
    `UPDATE temporary_effects
     SET status = 'expired',
         ended_at = COALESCE(ended_at, now())
     WHERE status = 'active'
       AND expires_at <= now()`,
  );
  return rowCount ?? 0;
}

/** Active effects for one subject (expires due rows first). */
export async function listActiveTemporaryEffects(
  subjectKind: TargetKind,
  subjectId: string,
  client?: Queryable,
): Promise<TemporaryEffectView[]> {
  const runner = client ?? pool;
  await expireDueTemporaryEffects(runner);
  const { rows } = await runner.query<TemporaryEffectRow>(
    `SELECT *
     FROM temporary_effects
     WHERE status = 'active'
       AND expires_at > now()
       AND subject_kind = $1
       AND subject_id = $2
     ORDER BY created_at ASC`,
    [subjectKind, subjectId],
  );
  return rows.map(rowToView);
}

/**
 * Load every currently active effect, grouped by `kind:id`.
 * Used by target list/search to avoid N+1 queries.
 */
export async function listAllActiveTemporaryEffectsGrouped(
  client?: Queryable,
): Promise<Map<string, TemporaryEffectView[]>> {
  const runner = client ?? pool;
  await expireDueTemporaryEffects(runner);
  const { rows } = await runner.query<TemporaryEffectRow>(
    `SELECT *
     FROM temporary_effects
     WHERE status = 'active'
       AND expires_at > now()
     ORDER BY created_at ASC`,
  );
  const map = new Map<string, TemporaryEffectView[]>();
  for (const row of rows) {
    const key = `${row.subject_kind}:${row.subject_id}`;
    const list = map.get(key) ?? [];
    list.push(rowToView(row));
    map.set(key, list);
  }
  return map;
}

export function temporaryEffectSubjectKey(
  subjectKind: TargetKind,
  subjectId: string,
): string {
  return `${subjectKind}:${subjectId}`;
}

/**
 * Cancel active effects of one type for a subject (optionally scoped to
 * one source account). Used to refresh rather than stack attacker buffs.
 */
export async function cancelActiveTemporaryEffectsOfType(
  opts: {
    subjectKind: TargetKind;
    subjectId: string;
    effectType: string;
    sourceAccountId?: string | null;
  },
  client?: Queryable,
): Promise<number> {
  const runner = client ?? pool;
  const params: unknown[] = [
    opts.subjectKind,
    opts.subjectId,
    opts.effectType,
  ];
  let sourceClause = "";
  if (opts.sourceAccountId != null) {
    params.push(opts.sourceAccountId);
    sourceClause = ` AND source_account_id = $${params.length}`;
  }
  const { rowCount } = await runner.query(
    `UPDATE temporary_effects
     SET status = 'cancelled',
         ended_at = COALESCE(ended_at, now())
     WHERE status = 'active'
       AND expires_at > now()
       AND subject_kind = $1
       AND subject_id = $2
       AND effect_type = $3
       ${sourceClause}`,
    params,
  );
  return rowCount ?? 0;
}

/**
 * True when this account already planted `effectType` on the subject
 * within `cooldownMs` (used by Counter-hack’s 12h per-person gate).
 */
export async function hasRecentTemporaryEffectFromSource(
  opts: {
    subjectKind: TargetKind;
    subjectId: string;
    effectType: string;
    sourceAccountId: string;
    cooldownMs: number;
  },
  client?: Queryable,
): Promise<boolean> {
  const runner = client ?? pool;
  const since = new Date(Date.now() - opts.cooldownMs).toISOString();
  const { rows } = await runner.query<{ id: string }>(
    `SELECT id
     FROM temporary_effects
     WHERE subject_kind = $1
       AND subject_id = $2
       AND effect_type = $3
       AND source_account_id = $4
       AND created_at > $5::timestamptz
     LIMIT 1`,
    [
      opts.subjectKind,
      opts.subjectId,
      opts.effectType,
      opts.sourceAccountId,
      since,
    ],
  );
  return rows.length > 0;
}

export function soonestEffectExpiry(
  effects: TemporaryEffectView[],
  effectType: string,
): string | null {
  const times = effects
    .filter((e) => e.effectType === effectType)
    .map((e) => e.expiresAt)
    .sort();
  return times[0] ?? null;
}

/**
 * Serialize Counter-hack plants on one subject so two successes cannot
 * both see an empty slot. Call inside the job transaction.
 */
export async function lockCounterHackSubject(
  client: PoolClient,
  subjectKind: TargetKind,
  subjectId: string,
): Promise<void> {
  await client.query(
    `SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))`,
    [`counter_hack:${subjectKind}`, subjectId],
  );
}

/** Currently active Counter-hack shield on a subject, if any. */
export async function findActiveCounterHack(
  subjectKind: TargetKind,
  subjectId: string,
  client?: Queryable,
): Promise<TemporaryEffectView | null> {
  const effects = await listActiveTemporaryEffects(
    subjectKind,
    subjectId,
    client,
  );
  return effects.find((effect) => effect.effectType === "counter_hack") ?? null;
}

export async function insertTemporaryEffect(
  opts: {
    subjectKind: TargetKind;
    subjectId: string;
    effectType: string;
    sourceAccountId?: string | null;
    sourceJobId?: string | null;
    payload?: TemporaryEffectPayload;
    /** Absolute expiry instant. */
    expiresAt: Date;
  },
  client?: Queryable,
): Promise<TemporaryEffectView> {
  const validated = assertTemporaryEffectInsert({
    effectType: opts.effectType,
    payload: opts.payload,
  });
  const runner = client ?? pool;
  const { rows } = await runner.query<TemporaryEffectRow>(
    `INSERT INTO temporary_effects (
       subject_kind, subject_id, effect_type,
       source_account_id, source_job_id, payload_json, expires_at
     ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
     RETURNING *`,
    [
      opts.subjectKind,
      opts.subjectId,
      validated.effectType,
      opts.sourceAccountId ?? null,
      opts.sourceJobId ?? null,
      JSON.stringify(validated.payload),
      opts.expiresAt.toISOString(),
    ],
  );
  return rowToView(rows[0]!);
}

/** Apply loaded effects to a base chance/duration pair. */
export function applyLoadedTemporaryEffects(opts: {
  successChance: number;
  durationMs: number;
  effects: TemporaryEffectView[];
  attackerAccountId: string | null;
}): { successChance: number; durationMs: number } {
  return applyTemporaryEffectsToEstimate({
    successChance: opts.successChance,
    durationMs: opts.durationMs,
    attackerAccountId: opts.attackerAccountId,
    effects: opts.effects.map((e) => ({
      effectType: e.effectType,
      sourceAccountId: e.sourceAccountId,
      payload: e.payload,
    })),
  });
}
