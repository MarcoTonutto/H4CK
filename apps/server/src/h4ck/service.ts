import {
  NETWORK_TECH_SUCCESS_BONUS,
  NEWBIE_DATA_THRESHOLD,
  NEWBIE_PROTECTION_DAYS,
  NPC_DATA_SALE_PRICE_PER_UNIT,
  POLICE_LOCK_BASE_MS,
  POLICE_LOCK_CAP_MS,
  SOFTWARE_ENGINEER_TIME_FACTOR,
  SCAM_MIN_TAKE,
  SCAM_PACKETS_FOR_CAP,
  SCAM_PCT_CAP,
  SCAM_PCT_MIN,
  SCAM_PCT_PER_PACKET,
  HEAT_FAIL_RANGES,
  TRACKING_DECAY_MS,
  TRACKING_FAIL_BUMP,
  approxHackHours,
  assertSectorId,
  axisStat,
  computeScamTake,
  scamPacketsConsumed,
  scamPctFromPackets,
  worldSeedTargetScamBalance,
  disinfoStrengthMult,
  type AiAgentRiskBand,
  SCAM_SOFTCAP,
  STEAL_SUCCESS_CHANCE_FLOOR,
  hackDurationMinutes,
  hackSuccessChance,
  isIndustrySectorId,
  nationIdFromStateTargetId,
  npcSalePrice,
  rollStealPacketQty,
  serverAxesStats,
  statePowerFromSeed,
  type DisinfoDirection,
  type H4ckStatusResponse,
  type H4ckTargetSearchResponse,
  type HackJobView,
  type HackTarget,
  type HackTargetCategory,
  type HackType,
  type IndustrySectorId,
  type TargetKind,
  WORLD_NATION_LIST,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { getGlobalClock } from "../clock.js";
import { config } from "../config.js";
import { pool, query } from "../db/pool.js";
import { applyCompanyCashDelta } from "../economy/entrepeniour.js";
import { resolveHeatFailBump } from "../economy/heatTarget.js";
import { applyMoneyDelta } from "../economy/ledger.js";
import { isPacketListed } from "../economy/market.js";
import {
  assertMemoryNotFull,
  lockMemoryRow,
  memoryStatusFromRow,
  type MemoryRow,
} from "../economy/memory.js";
import {
  applyDisinfoPreferenceShift,
} from "../economy/nationPrefs.js";
import {
  assertPoliceLockInactive,
  bumpTrackingOnFail,
  applyTrackingDecay,
  type PoliceRaidResult,
} from "../economy/police.js";
import { isAppInstalled } from "../economy/store.js";
import {
  notifyHackComplete,
  notifyPoliceLock,
} from "../notifications/service.js";
import {
  ensureDailyJob,
  getActiveMissionTargetId,
  hookOnboardingSafe,
  getActiveDailyJob,
  onHackFinished,
} from "../gambero/service.js";
import { isNewbieProtected, playDaysSince } from "./newbie.js";
import {
  consumeScamPacketsLocked,
  findUsablePacketOnSubject,
  getPacketForOwner,
  insertStolenPacket,
  listPackets,
  lockUsableScamPacketsOnSubject,
  markPacketSold,
  packetToView,
  sumHeldDataQtyOnSubject,
} from "./packets.js";
import {
  listPlayerCompanyTargets,
  resolvePlayerCompanyTarget,
} from "./playerCompanyTarget.js";
import { resolveTargetSecurity } from "./targetSecurity.js";

interface PlayerHackRow {
  money: string;
  memory_cap: number;
  memory_used: number;
  has_server: boolean;
  memory_level: number;
  power_level: number;
  speed_level: number;
  security_level: number;
  tracking: number;
  tracking_updated_at: Date;
  active_job_id: string | null;
  police_lock_until: Date | null;
  created_at: Date;
}

interface WorldTargetRow {
  id: string;
  kind: "npc" | "company" | "state";
  label: string;
  difficulty: number;
  data_stock: number;
  money: string;
  security: number;
}

interface HackJobRow {
  id: string;
  attacker_id: string;
  hack_type: HackType;
  target_kind: TargetKind;
  target_id: string;
  target_label: string;
  status: HackJobView["status"];
  packet_id: string | null;
  started_at: Date;
  ends_at: Date;
  completed_at: Date | null;
  success_chance: number;
  result_json: Record<string, unknown> | null;
  mission_id: string | null;
  agent_id: string | null;
  heat_scale: number;
  disinfo_sector_id: string | null;
  disinfo_direction: DisinfoDirection | null;
}

function jobToView(row: HackJobRow): HackJobView {
  return {
    id: row.id,
    hackType: row.hack_type,
    targetKind: row.target_kind,
    targetId: row.target_id,
    targetLabel: row.target_label,
    status: row.status,
    startedAt: row.started_at.toISOString(),
    endsAt: row.ends_at.toISOString(),
    completedAt: row.completed_at ? row.completed_at.toISOString() : null,
    successChance: row.success_chance,
    result: row.result_json,
    missionId: row.mission_id,
    agentId: row.agent_id,
    heatScale: row.heat_scale ?? 1,
    disinfoSectorId: row.disinfo_sector_id ?? null,
    disinfoDirection: row.disinfo_direction ?? null,
  };
}

async function riskBandForJob(
  client: PoolClient,
  agentId: string | null,
): Promise<AiAgentRiskBand | null> {
  if (!agentId) return null;
  const { rows } = await client.query<{ risk_band: string | null }>(
    `SELECT risk_band FROM ai_agents WHERE id = $1`,
    [agentId],
  );
  const band = rows[0]?.risk_band ?? null;
  if (band === "easy" || band === "mid" || band === "hard") return band;
  return null;
}

function nationPowerBoundsFromSeed(): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const n of WORLD_NATION_LIST) {
    const p = statePowerFromSeed(n.id);
    if (p < min) min = p;
    if (p > max) max = p;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    return { min: 1, max: 1 };
  }
  return { min, max };
}

/** Effective Sec for disinfo success: base Sec × soft strength mult (≤1.5). */
function disinfoEffectiveSec(targetId: string, baseSec: number): number {
  const nationId = nationIdFromStateTargetId(targetId);
  if (!nationId) return baseSec;
  const { min, max } = nationPowerBoundsFromSeed();
  const mult = disinfoStrengthMult(statePowerFromSeed(nationId), min, max);
  return baseSec * mult;
}

async function requireH4ckInstalled(accountId: string): Promise<void> {
  const installed = await isAppInstalled(accountId, "h4ck");
  if (!installed) {
    throw Object.assign(
      new Error("H4CK is not installed. Get it from Store"),
      { statusCode: 403 },
    );
  }
}

async function lockPlayer(
  client: PoolClient,
  accountId: string,
): Promise<PlayerHackRow> {
  const { rows } = await client.query<PlayerHackRow>(
    `SELECT money::text, memory_cap, memory_used, has_server,
            memory_level, power_level, speed_level, security_level,
            tracking, tracking_updated_at, active_job_id, police_lock_until,
            a.created_at
     FROM player_state ps
     JOIN accounts a ON a.id = ps.account_id
     WHERE ps.account_id = $1
     FOR UPDATE OF ps`,
    [accountId],
  );
  const row = rows[0];
  if (!row) {
    throw Object.assign(new Error("Player state missing"), { statusCode: 500 });
  }
  return row;
}

function assertNotPoliceLocked(row: PlayerHackRow): void {
  assertPoliceLockInactive(row.police_lock_until);
}

/** Manual (player) running job only — agents use their own slot. */
async function getRunningManualJob(
  client: PoolClient,
  accountId: string,
): Promise<HackJobRow | null> {
  const { rows } = await client.query<HackJobRow>(
    `SELECT * FROM hack_jobs
     WHERE attacker_id = $1 AND status = 'running' AND agent_id IS NULL
     LIMIT 1
     FOR UPDATE`,
    [accountId],
  );
  return rows[0] ?? null;
}

async function getRunningAgentJob(
  client: PoolClient,
  agentId: string,
): Promise<HackJobRow | null> {
  const { rows } = await client.query<HackJobRow>(
    `SELECT * FROM hack_jobs
     WHERE agent_id = $1 AND status = 'running'
     LIMIT 1
     FOR UPDATE`,
    [agentId],
  );
  return rows[0] ?? null;
}

function hackDurationMs(opts: {
  hackType: HackType;
  secTarget: number;
  speed: number;
  targetKind: TargetKind;
  activeJobId: string | null;
}): number {
  let minutes = hackDurationMinutes({
    hackType: opts.hackType,
    secTarget: opts.secTarget,
    speed: opts.speed,
    targetKind: opts.targetKind,
  });
  if (opts.activeJobId === "software_engineer") {
    minutes *= SOFTWARE_ENGINEER_TIME_FACTOR;
  }
  return Math.max(1_000, Math.round(minutes * 60_000));
}

function successChance(
  power: number,
  secTarget: number,
  activeJobId: string | null,
  hackType?: HackType,
): number {
  let chance = hackSuccessChance(power, secTarget);
  if (activeJobId === "network_technician") {
    chance = Math.min(1, chance + NETWORK_TECH_SUCCESS_BONUS);
  }
  // Steal only: Marco floor 50%. Scam / disinfo keep the raw formula.
  if (hackType === "steal_data") {
    chance = Math.max(STEAL_SUCCESS_CHANCE_FLOOR, chance);
  }
  return Math.round(chance * 1000) / 1000;
}

async function resolveWorldTarget(
  targetId: string,
): Promise<WorldTargetRow | null> {
  const { rows } = await query<WorldTargetRow>(
    `SELECT id, kind, label, difficulty, data_stock, money::text, security
     FROM world_targets WHERE id = $1`,
    [targetId],
  );
  return rows[0] ?? null;
}

async function resolvePlayerTarget(targetId: string): Promise<{
  accountId: string;
  label: string;
  money: number;
  memoryUsed: number;
  hasServer: boolean;
  securityLevel: number;
  security: number;
  createdAt: Date;
} | null> {
  // Accept account UUID or UserFaces nick
  const { rows } = await query<{
    account_id: string;
    nick: string | null;
    money: string;
    memory_used: number;
    has_server: boolean;
    security_level: number;
    created_at: Date;
  }>(
    `SELECT ps.account_id, uf.nick, ps.money::text, ps.memory_used,
            ps.has_server, ps.security_level, a.created_at
     FROM player_state ps
     JOIN accounts a ON a.id = ps.account_id
     LEFT JOIN userfaces_profiles uf ON uf.account_id = ps.account_id
     WHERE ps.account_id::text = $1
        OR uf.nick_lower = lower($1)`,
    [targetId],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    accountId: row.account_id,
    label: row.nick ?? `player:${row.account_id.slice(0, 8)}`,
    money: Number(row.money),
    memoryUsed: row.memory_used,
    hasServer: row.has_server,
    securityLevel: row.security_level,
    security: axisStat(row.has_server, row.security_level),
    createdAt: row.created_at,
  };
}

type AttackerPreview = {
  power: number;
  speed: number;
  activeJobId: string | null;
  hasServer: boolean;
};

function estimateForTarget(
  attacker: AttackerPreview,
  targetKind: TargetKind,
  secTarget: number,
  opts?: {
    targetId?: string;
    packetsHeld?: number;
    victimBalance?: number;
  },
): HackTarget["estimates"] {
  const stealMs = hackDurationMs({
    hackType: "steal_data",
    secTarget,
    speed: attacker.speed,
    targetKind,
    activeJobId: attacker.activeJobId,
  });
  const scamMs = hackDurationMs({
    hackType: "scam",
    secTarget,
    speed: attacker.speed,
    targetKind,
    activeJobId: attacker.activeJobId,
  });
  const stealChance = successChance(
    attacker.power,
    secTarget,
    attacker.activeJobId,
    "steal_data",
  );
  const scamChance = successChance(
    attacker.power,
    secTarget,
    attacker.activeJobId,
    "scam",
  );
  const packetsHeld = Math.max(0, Math.floor(opts?.packetsHeld ?? 0));
  const victimBalance = Math.max(0, Number(opts?.victimBalance ?? 0));
  const isState = targetKind === "state";
  const scamPct = scamPctFromPackets(packetsHeld);
  const estimatedPayout = computeScamTake(victimBalance, packetsHeld);
  const estimates: NonNullable<HackTarget["estimates"]> = {
    steal_data: { successChance: stealChance, durationMs: stealMs },
    scam: {
      successChance: scamChance,
      durationMs: scamMs,
      packetsHeld,
      scamPct,
      estimatedPayout,
    },
  };
  if (isState && opts?.targetId) {
    const disinfoSec = disinfoEffectiveSec(opts.targetId, secTarget);
    const disinfoMs = hackDurationMs({
      hackType: "disinfo",
      secTarget,
      speed: attacker.speed,
      targetKind,
      activeJobId: attacker.activeJobId,
    });
    estimates.disinfo = {
      successChance: successChance(
        attacker.power,
        disinfoSec,
        attacker.activeJobId,
        "disinfo",
      ),
      durationMs: disinfoMs,
    };
  }
  return estimates;
}

/** Usable scam qty map from in-memory packets (subjectKind:subjectId → qty). */
function usablePacketQtyMap(
  packets: Awaited<ReturnType<typeof listPackets>>,
): Map<string, number> {
  const map = new Map<string, number>();
  for (const p of packets) {
    if (!p.usableForScamSale || !p.stillOccupiesMemory) continue;
    const key = `${p.subjectKind}:${p.subjectId}`;
    map.set(key, (map.get(key) ?? 0) + p.qty);
  }
  return map;
}

export async function listTargetsFor(
  accountId: string,
  attacker?: AttackerPreview,
): Promise<HackTarget[]> {
  const now = new Date(getGlobalClock().nowUtc);
  const { rows: world } = await query<WorldTargetRow>(
    `SELECT id, kind, label, difficulty, data_stock, money::text, security
     FROM world_targets
     ORDER BY kind, label`,
  );

  const packets = await listPackets(accountId);
  const usableSubjects = new Set(
    packets
      .filter((p) => p.usableForScamSale)
      .map((p) => `${p.subjectKind}:${p.subjectId}`),
  );
  const packetQty = usablePacketQtyMap(packets);

  const targets: HackTarget[] = [];
  for (const t of world) {
    const base: HackTarget = {
      id: t.id,
      kind: t.kind,
      label: t.label,
      difficulty: t.difficulty,
      protected: false,
      protectionReason: null,
      hasUsableIntel: usableSubjects.has(`${t.kind}:${t.id}`),
    };
    if (attacker) {
      const secTarget = await resolveTargetSecurity({
        targetKind: t.kind,
        targetId: t.id,
      });
      const balance =
        t.kind === "npc" || t.kind === "company"
          ? worldSeedTargetScamBalance({
              kind: t.kind,
              secRating: secTarget,
              targetId: t.id,
            })
          : Number(t.money);
      base.estimates = estimateForTarget(attacker, t.kind, secTarget, {
        targetId: t.id,
        packetsHeld: packetQty.get(`${t.kind}:${t.id}`) ?? 0,
        victimBalance: balance,
      });
    }
    targets.push(base);
  }

  // Player-founded companies: same kind as NPC companies, Sec live from DB.
  const playerCompanies = await listPlayerCompanyTargets({
    excludeOwnerAccountId: accountId,
  });
  for (const c of playerCompanies) {
    const base: HackTarget = {
      id: c.id,
      kind: "company",
      label: c.label,
      protected: false,
      protectionReason: null,
      hasUsableIntel: usableSubjects.has(`company:${c.id}`),
    };
    if (attacker) {
      base.estimates = estimateForTarget(attacker, "company", c.secTarget, {
        packetsHeld: packetQty.get(`company:${c.id}`) ?? 0,
        victimBalance: c.cash,
      });
    }
    targets.push(base);
  }

  const { rows: players } = await query<{
    account_id: string;
    nick: string;
    memory_used: number;
    money: string;
    created_at: Date;
    has_server: boolean;
    security_level: number;
  }>(
    `SELECT uf.account_id, uf.nick, ps.memory_used, ps.money::text, a.created_at,
            ps.has_server, ps.security_level
     FROM userfaces_profiles uf
     JOIN player_state ps ON ps.account_id = uf.account_id
     JOIN accounts a ON a.id = uf.account_id
     WHERE uf.account_id <> $1
     ORDER BY uf.nick_lower
     LIMIT 40`,
    [accountId],
  );

  for (const p of players) {
    const shield = isNewbieProtected(p.memory_used, p.created_at, now);
    const base: HackTarget = {
      id: p.account_id,
      kind: "player",
      label: p.nick,
      protected: shield.protected,
      protectionReason: shield.reason,
      hasUsableIntel: usableSubjects.has(`player:${p.account_id}`),
    };
    if (attacker) {
      const secTarget = await resolveTargetSecurity({
        targetKind: "player",
        targetId: p.account_id,
        playerHasServer: p.has_server,
        playerSecurityLevel: p.security_level,
      });
      base.estimates = estimateForTarget(attacker, "player", secTarget, {
        packetsHeld: packetQty.get(`player:${p.account_id}`) ?? 0,
        victimBalance: Number(p.money),
      });
    }
    targets.push(base);
  }

  return targets;
}

async function loadAttackerPreview(
  accountId: string,
): Promise<AttackerPreview> {
  const { rows } = await query<{
    has_server: boolean;
    power_level: number;
    speed_level: number;
    active_job_id: string | null;
  }>(
    `SELECT has_server, power_level, speed_level, active_job_id
     FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  const row = rows[0];
  if (!row) {
    throw Object.assign(new Error("Player state missing"), { statusCode: 500 });
  }
  return {
    power: axisStat(row.has_server, row.power_level),
    speed: axisStat(row.has_server, row.speed_level),
    activeJobId: row.active_job_id,
    hasServer: row.has_server,
  };
}

/**
 * Target picker search / list.
 * - person: players + NPCs matching `q` (required non-empty)
 * - company: NPC + player companies matching `q` (required non-empty)
 * - nation: all states sorted by geopolitics power (strongest first); `q` optional
 */
export async function searchTargetsFor(
  accountId: string,
  opts: {
    category: HackTargetCategory;
    q?: string;
    /** When true, only subjects with usable intel (Scam picker). */
    usableOnly?: boolean;
    limit?: number;
  },
): Promise<H4ckTargetSearchResponse> {
  await requireH4ckInstalled(accountId);

  const q = (opts.q ?? "").trim();
  const limit = Math.max(1, Math.min(40, opts.limit ?? 20));
  const attacker = await loadAttackerPreview(accountId);
  const packets = await listPackets(accountId);
  const usableSubjects = new Set(
    packets
      .filter((p) => p.usableForScamSale)
      .map((p) => `${p.subjectKind}:${p.subjectId}`),
  );
  const packetQty = usablePacketQtyMap(packets);
  const now = new Date(getGlobalClock().nowUtc);
  const results: HackTarget[] = [];

  const pushIfAllowed = (t: HackTarget) => {
    if (opts.usableOnly && !t.hasUsableIntel) return;
    results.push(t);
  };

  if (opts.category === "person") {
    if (q.length < 1) {
      return { category: opts.category, query: q, results: [] };
    }

    const { rows: npcs } = await query<WorldTargetRow>(
      `SELECT id, kind, label, difficulty, data_stock, money::text, security
       FROM world_targets
       WHERE kind = 'npc' AND label ILIKE '%' || $1 || '%'
       ORDER BY lower(label), id
       LIMIT $2`,
      [q, limit],
    );
    for (const t of npcs) {
      const base: HackTarget = {
        id: t.id,
        kind: "npc",
        label: t.label,
        difficulty: t.difficulty,
        protected: false,
        protectionReason: null,
        hasUsableIntel: usableSubjects.has(`npc:${t.id}`),
      };
      const secTarget = await resolveTargetSecurity({
        targetKind: "npc",
        targetId: t.id,
      });
      base.estimates = estimateForTarget(attacker, "npc", secTarget, {
        packetsHeld: packetQty.get(`npc:${t.id}`) ?? 0,
        victimBalance: worldSeedTargetScamBalance({
          kind: "npc",
          secRating: secTarget,
          targetId: t.id,
        }),
      });
      pushIfAllowed(base);
    }

    const remaining = Math.max(0, limit - results.length);
    if (remaining > 0) {
      const { rows: players } = await query<{
        account_id: string;
        nick: string;
        memory_used: number;
        money: string;
        created_at: Date;
        has_server: boolean;
        security_level: number;
      }>(
        `SELECT uf.account_id, uf.nick, ps.memory_used, ps.money::text, a.created_at,
                ps.has_server, ps.security_level
         FROM userfaces_profiles uf
         JOIN player_state ps ON ps.account_id = uf.account_id
         JOIN accounts a ON a.id = uf.account_id
         WHERE uf.account_id <> $1
           AND uf.nick_lower LIKE lower($2) || '%'
         ORDER BY uf.nick_lower
         LIMIT $3`,
        [accountId, q, remaining],
      );
      for (const p of players) {
        const shield = isNewbieProtected(p.memory_used, p.created_at, now);
        const base: HackTarget = {
          id: p.account_id,
          kind: "player",
          label: p.nick,
          protected: shield.protected,
          protectionReason: shield.reason,
          hasUsableIntel: usableSubjects.has(`player:${p.account_id}`),
        };
        const secTarget = await resolveTargetSecurity({
          targetKind: "player",
          targetId: p.account_id,
          playerHasServer: p.has_server,
          playerSecurityLevel: p.security_level,
        });
        base.estimates = estimateForTarget(attacker, "player", secTarget, {
          packetsHeld: packetQty.get(`player:${p.account_id}`) ?? 0,
          victimBalance: Number(p.money),
        });
        pushIfAllowed(base);
      }
    }
  } else if (opts.category === "company") {
    if (q.length < 1) {
      return { category: opts.category, query: q, results: [] };
    }

    const { rows: worldCos } = await query<WorldTargetRow>(
      `SELECT id, kind, label, difficulty, data_stock, money::text, security
       FROM world_targets
       WHERE kind = 'company' AND label ILIKE '%' || $1 || '%'
       ORDER BY lower(label), id
       LIMIT $2`,
      [q, limit],
    );
    for (const t of worldCos) {
      const base: HackTarget = {
        id: t.id,
        kind: "company",
        label: t.label,
        difficulty: t.difficulty,
        protected: false,
        protectionReason: null,
        hasUsableIntel: usableSubjects.has(`company:${t.id}`),
      };
      const secTarget = await resolveTargetSecurity({
        targetKind: "company",
        targetId: t.id,
      });
      base.estimates = estimateForTarget(attacker, "company", secTarget, {
        packetsHeld: packetQty.get(`company:${t.id}`) ?? 0,
        victimBalance: worldSeedTargetScamBalance({
          kind: "company",
          secRating: secTarget,
          targetId: t.id,
        }),
      });
      pushIfAllowed(base);
    }

    const remaining = Math.max(0, limit - results.length);
    if (remaining > 0) {
      const playerCos = await listPlayerCompanyTargets({
        excludeOwnerAccountId: accountId,
        q,
        limit: remaining,
      });
      for (const c of playerCos) {
        const base: HackTarget = {
          id: c.id,
          kind: "company",
          label: c.label,
          protected: false,
          protectionReason: null,
          hasUsableIntel: usableSubjects.has(`company:${c.id}`),
        };
        base.estimates = estimateForTarget(attacker, "company", c.secTarget, {
          packetsHeld: packetQty.get(`company:${c.id}`) ?? 0,
          victimBalance: c.cash,
        });
        pushIfAllowed(base);
      }
    }
  } else {
    // nation — full list strongest-first; optional soft filter on label
    const { rows: states } = await query<WorldTargetRow>(
      `SELECT id, kind, label, difficulty, data_stock, money::text, security
       FROM world_targets
       WHERE kind = 'state'
         AND ($1 = '' OR label ILIKE '%' || $1 || '%')
       ORDER BY label`,
      [q],
    );
    const scored = states.map((t) => {
      const nationId = nationIdFromStateTargetId(t.id);
      const power = nationId
        ? statePowerFromSeed(nationId)
        : Math.max(1, Number(t.difficulty) || 1);
      return { t, power };
    });
    scored.sort((a, b) => {
      if (b.power !== a.power) return b.power - a.power;
      return a.t.label.localeCompare(b.t.label);
    });
    for (const { t, power } of scored) {
      const base: HackTarget = {
        id: t.id,
        kind: "state",
        label: t.label,
        difficulty: t.difficulty,
        power,
        protected: false,
        protectionReason: null,
        hasUsableIntel: usableSubjects.has(`state:${t.id}`),
      };
      const secTarget = await resolveTargetSecurity({
        targetKind: "state",
        targetId: t.id,
      });
      base.estimates = estimateForTarget(attacker, "state", secTarget, {
        targetId: t.id,
        packetsHeld: packetQty.get(`state:${t.id}`) ?? 0,
        victimBalance: Number(t.money),
      });
      pushIfAllowed(base);
    }
  }

  return { category: opts.category, query: q, results };
}

export async function getH4ckStatus(
  accountId: string,
): Promise<H4ckStatusResponse> {
  await requireH4ckInstalled(accountId);

  // Complete due jobs before returning status
  await completeDueJobsForAttacker(accountId);

  const clock = getGlobalClock();
  const nowMs = new Date(clock.nowUtc).getTime();

  const decayClient = await pool.connect();
  let tracking = 0;
  let policeLockUntil: Date | null = null;
  let row: PlayerHackRow;
  try {
    await decayClient.query("BEGIN");
    tracking = await applyTrackingDecay(decayClient, accountId, nowMs);
    const { rows } = await decayClient.query<PlayerHackRow>(
      `SELECT ps.money::text, ps.memory_cap, ps.memory_used, ps.has_server,
              ps.memory_level, ps.power_level, ps.speed_level, ps.security_level,
              ps.tracking, ps.tracking_updated_at, ps.active_job_id,
              ps.police_lock_until, a.created_at
       FROM player_state ps
       JOIN accounts a ON a.id = ps.account_id
       WHERE ps.account_id = $1`,
      [accountId],
    );
    const found = rows[0];
    if (!found) {
      throw Object.assign(new Error("Player state missing"), {
        statusCode: 500,
      });
    }
    row = found;
    policeLockUntil = row.police_lock_until;
    await decayClient.query("COMMIT");
  } catch (err) {
    await decayClient.query("ROLLBACK");
    throw err;
  } finally {
    decayClient.release();
  }

  const { rows: running } = await query<HackJobRow>(
    `SELECT * FROM hack_jobs
     WHERE attacker_id = $1 AND status = 'running' AND agent_id IS NULL
     LIMIT 1`,
    [accountId],
  );

  const playDays = playDaysSince(row.created_at, new Date(clock.nowUtc));
  const levels = {
    memoryLevel: row.memory_level,
    powerLevel: row.power_level,
    speedLevel: row.speed_level,
    securityLevel: row.security_level,
  };
  const stats = serverAxesStats(row.has_server, levels);

  return {
    installed: true,
    money: Number(row.money),
    memory: memoryStatusFromRow(row),
    tracking,
    policeLockUntil: policeLockUntil
      ? policeLockUntil.toISOString()
      : null,
    hasServer: row.has_server,
    levels,
    stats,
    approxEasyHackHours: approxHackHours({
      hasServer: row.has_server,
      speedLevel: levels.speedLevel,
      securityLevel: levels.securityLevel,
    }),
    activeJob: running[0] ? jobToView(running[0]) : null,
    packets: await listPackets(accountId),
    targets: await listTargetsFor(accountId, {
      power: stats.power,
      speed: stats.speed,
      activeJobId: row.active_job_id,
      hasServer: row.has_server,
    }),
    constants: {
      npcSalePerUnit: NPC_DATA_SALE_PRICE_PER_UNIT,
      scamMinTake: SCAM_MIN_TAKE,
      scamSoftcap: SCAM_SOFTCAP,
      /** @deprecated Prefer scamPctMin */
      scamPct: SCAM_PCT_MIN,
      scamPctPerPacket: SCAM_PCT_PER_PACKET,
      scamPctMin: SCAM_PCT_MIN,
      scamPctCap: SCAM_PCT_CAP,
      scamPacketsForCap: SCAM_PACKETS_FOR_CAP,
      newbieDataThreshold: NEWBIE_DATA_THRESHOLD,
      newbieProtectionDays: NEWBIE_PROTECTION_DAYS,
      trackingFailBump: TRACKING_FAIL_BUMP,
      heatFailRanges: {
        player: { ...HEAT_FAIL_RANGES.player },
        company: { ...HEAT_FAIL_RANGES.company },
        state: { ...HEAT_FAIL_RANGES.state },
        npc: HEAT_FAIL_RANGES.npc,
      },
      trackingDecayMs: TRACKING_DECAY_MS,
      policeLockBaseMs: POLICE_LOCK_BASE_MS,
      policeLockCapMs: POLICE_LOCK_CAP_MS,
    },
    gamberoMissionTargetId: await getActiveMissionTargetId(accountId),
    ...(await (async () => {
      await ensureDailyJob(accountId);
      const daily = await getActiveDailyJob(accountId);
      return {
        gamberoDailyTargetId: daily?.targetId ?? null,
        gamberoDailyTargetLabel: daily?.targetLabel ?? null,
        gamberoDailyObjectiveLabel: daily?.objectiveLabel ?? null,
      };
    })()),
    gameDayUtc: clock.gameDayUtc,
    playDays,
    ...(config.devCheats ? { devCheats: true as const } : {}),
  };
}

async function assertTargetAttackable(
  attackerId: string,
  targetKind: TargetKind,
  targetId: string,
): Promise<{
  label: string;
  secTarget: number;
  dataStock: number;
  money: number;
  resolvedId: string;
}> {
  if (targetKind === "player") {
    const player = await resolvePlayerTarget(targetId);
    if (!player) {
      throw Object.assign(new Error("Player target not found"), {
        statusCode: 404,
      });
    }
    if (player.accountId === attackerId) {
      throw Object.assign(new Error("Cannot target yourself"), {
        statusCode: 400,
      });
    }
    const shield = isNewbieProtected(
      player.memoryUsed,
      player.createdAt,
      new Date(getGlobalClock().nowUtc),
    );
    if (shield.protected) {
      throw Object.assign(
        new Error(shield.reason ?? "Target is under newbie protection"),
        { statusCode: 403, code: "NEWBIE_PROTECTED" },
      );
    }
    return {
      label: player.label,
      secTarget: player.security,
      dataStock: Math.max(1, Math.min(10, Math.ceil(player.memoryUsed / 10) || 3)),
      money: player.money,
      resolvedId: player.accountId,
    };
  }

  if (targetKind === "company") {
    const world = await resolveWorldTarget(targetId);
    if (world && world.kind === "company") {
      const secTarget = await resolveTargetSecurity({
        targetKind: "company",
        targetId: world.id,
      });
      return {
        label: world.label,
        secTarget,
        dataStock: world.data_stock,
        money: Number(world.money),
        resolvedId: world.id,
      };
    }
    const playerCo = await resolvePlayerCompanyTarget(targetId);
    if (!playerCo) {
      throw Object.assign(new Error("Target not found"), { statusCode: 404 });
    }
    if (playerCo.ownerAccountId === attackerId) {
      throw Object.assign(new Error("Cannot target your own company"), {
        statusCode: 400,
      });
    }
    return {
      label: playerCo.label,
      secTarget: playerCo.secTarget,
      dataStock: playerCo.dataStock,
      money: playerCo.cash,
      resolvedId: playerCo.id,
    };
  }

  const world = await resolveWorldTarget(targetId);
  if (!world || world.kind !== targetKind) {
    throw Object.assign(new Error("Target not found"), { statusCode: 404 });
  }
  const secTarget = await resolveTargetSecurity({
    targetKind,
    targetId: world.id,
  });
  return {
    label: world.label,
    secTarget,
    dataStock: world.data_stock,
    money: Number(world.money),
    resolvedId: world.id,
  };
}

export async function startHack(
  accountId: string,
  opts: {
    hackType: HackType;
    targetId: string;
    targetKind: TargetKind;
    packetId?: string;
    /** Disinfo: industry sector id */
    sectorId?: string;
    /** Disinfo: preference push direction */
    direction?: DisinfoDirection;
    /** Optional Gambero mission hook */
    missionId?: string | null;
    /** When set, job occupies this agent's parallel slot */
    agentId?: string | null;
    /** Fail heat multiplier (agents default to 1 = same as manual) */
    heatScale?: number;
  },
): Promise<HackJobView> {
  await requireH4ckInstalled(accountId);

  await completeDueJobsForAttacker(accountId);

  const target = await assertTargetAttackable(
    accountId,
    opts.targetKind,
    opts.targetId,
  );

  const agentId = opts.agentId ?? null;
  const heatScale =
    typeof opts.heatScale === "number" && opts.heatScale > 0
      ? Math.min(1, opts.heatScale)
      : 1;

  const activeMission = agentId
    ? null
    : await getActiveMissionTargetId(accountId);
  const activeDaily = agentId ? null : await getActiveDailyJob(accountId);
  const missionId = agentId
    ? null
    : (opts.missionId ??
      (activeMission && target.resolvedId === activeMission
        ? `gambero-onb-mission`
        : activeDaily && target.resolvedId === activeDaily.targetId
          ? `gambero-daily-${activeDaily.gameDay}`
          : null));

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const player = await lockPlayer(client, accountId);
    assertNotPoliceLocked(player);

    if (agentId) {
      const existingAgent = await getRunningAgentJob(client, agentId);
      if (existingAgent) {
        throw Object.assign(
          new Error("This agent already has a running job"),
          { statusCode: 409, code: "AGENT_HACK_IN_PROGRESS" },
        );
      }
    } else {
      const existing = await getRunningManualJob(client, accountId);
      if (existing) {
        throw Object.assign(
          new Error("Already running a hack. Finish it first"),
          { statusCode: 409, code: "HACK_IN_PROGRESS" },
        );
      }
    }

    let packetId: string | null = null;
    let disinfoSectorId: IndustrySectorId | null = null;
    let disinfoDirection: DisinfoDirection | null = null;

    if (opts.hackType === "steal_data") {
      assertMemoryNotFull(player, agentId ? "startAi" : "stealData");
      const free = player.memory_cap - player.memory_used;
      if (free < 1) {
        assertMemoryNotFull(player, agentId ? "startAi" : "stealData");
      }
    } else if (opts.hackType === "scam") {
      // Scam v2: at least 1 usable packet on the target is required (any kind,
      // including nations). Packets are consumed on success.
      if (opts.packetId) {
        const packet = await getPacketForOwner(
          client,
          accountId,
          opts.packetId,
          true,
        );
        if (!packet.usable_for_scam_sale || !packet.still_occupies_memory) {
          throw Object.assign(
            new Error("Packet is not usable for Scam"),
            { statusCode: 400, code: "INTEL_UNUSABLE" },
          );
        }
        if (
          packet.subject_kind !== opts.targetKind ||
          packet.subject_id !== target.resolvedId
        ) {
          throw Object.assign(
            new Error("Packet subject does not match target"),
            { statusCode: 400 },
          );
        }
        packetId = packet.id;
      } else {
        const found = await findUsablePacketOnSubject(
          accountId,
          opts.targetKind,
          target.resolvedId,
        );
        packetId = found?.id ?? null;
      }
      if (!packetId) {
        throw Object.assign(
          new Error("Scam needs at least 1 data packet on that target"),
          { statusCode: 400, code: "SCAM_NEEDS_PACKETS" },
        );
      }
    } else if (opts.hackType === "disinfo") {
      if (opts.targetKind !== "state") {
        throw Object.assign(new Error("Disinfo only works on nations"), {
          statusCode: 400,
          code: "DISINFO_NATION_ONLY",
        });
      }
      if (!nationIdFromStateTargetId(target.resolvedId)) {
        throw Object.assign(new Error("Unknown nation target"), {
          statusCode: 400,
        });
      }
      if (!opts.sectorId || !isIndustrySectorId(opts.sectorId)) {
        throw Object.assign(new Error("Disinfo needs a product sector"), {
          statusCode: 400,
          code: "DISINFO_SECTOR_REQUIRED",
        });
      }
      if (opts.direction !== "up" && opts.direction !== "down") {
        throw Object.assign(
          new Error("Disinfo needs direction up or down"),
          { statusCode: 400, code: "DISINFO_DIRECTION_REQUIRED" },
        );
      }
      disinfoSectorId = assertSectorId(opts.sectorId);
      disinfoDirection = opts.direction;
    } else {
      throw Object.assign(new Error("Unknown hack type"), { statusCode: 400 });
    }

    const speed = axisStat(player.has_server, player.speed_level);
    const power = axisStat(player.has_server, player.power_level);
    const durationMs = hackDurationMs({
      hackType: opts.hackType,
      secTarget: target.secTarget,
      speed,
      targetKind: opts.targetKind,
      activeJobId: player.active_job_id,
    });
    const endsAt = new Date(Date.now() + durationMs);
    const chanceSec =
      opts.hackType === "disinfo"
        ? disinfoEffectiveSec(target.resolvedId, target.secTarget)
        : target.secTarget;
    const chance = successChance(
      power,
      chanceSec,
      player.active_job_id,
      opts.hackType,
    );

    const { rows } = await client.query<HackJobRow>(
      `INSERT INTO hack_jobs (
         attacker_id, hack_type, target_kind, target_id, target_label,
         status, packet_id, ends_at, success_chance, mission_id,
         agent_id, heat_scale, disinfo_sector_id, disinfo_direction
       ) VALUES ($1, $2, $3, $4, $5, 'running', $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING *`,
      [
        accountId,
        opts.hackType,
        opts.targetKind,
        target.resolvedId,
        target.label,
        packetId,
        endsAt.toISOString(),
        chance,
        missionId,
        agentId,
        heatScale,
        disinfoSectorId,
        disinfoDirection,
      ],
    );

    await client.query("COMMIT");
    return jobToView(rows[0]!);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function applyDisinfoSuccess(
  client: PoolClient,
  job: HackJobRow,
): Promise<Record<string, unknown>> {
  const nationId = nationIdFromStateTargetId(job.target_id);
  if (!nationId) {
    return { ok: false, reason: "Unknown nation", shiftPct: 0 };
  }
  if (
    !job.disinfo_sector_id ||
    !isIndustrySectorId(job.disinfo_sector_id) ||
    (job.disinfo_direction !== "up" && job.disinfo_direction !== "down")
  ) {
    return { ok: false, reason: "Disinfo payload missing", shiftPct: 0 };
  }
  const sectorId = assertSectorId(job.disinfo_sector_id);
  const direction = job.disinfo_direction;
  // Only state-subject packets on this nation count (not company/player loot).
  const dataQty = await sumHeldDataQtyOnSubject(
    job.attacker_id,
    "state",
    job.target_id,
  );
  const shifted = await applyDisinfoPreferenceShift(client, {
    nationId,
    sectorId,
    direction,
    dataQty,
  });
  return {
    ok: true,
    nationId,
    sectorId,
    direction,
    dataQty: shifted.dataQty,
    shiftPct: shifted.shiftPct,
    preferenceBefore: shifted.before,
    preferenceAfter: shifted.after,
    packetsConsumed: false,
  };
}

async function applyStealSuccess(
  client: PoolClient,
  job: HackJobRow,
  mem: MemoryRow,
): Promise<Record<string, unknown>> {
  const free = mem.memory_cap - mem.memory_used;
  if (free < 1) {
    return {
      ok: false,
      reason: "Disk filled before completion. No data copied",
      qty: 0,
    };
  }

  // Yield is flat random [STEAL_QTY_MIN, STEAL_QTY_MAX] — not seed data_stock / band.
  // AI Agents use the same qty as manual (no per-slot decay).
  const desiredQty = rollStealPacketQty();
  const qty = Math.min(desiredQty, free);

  const packet = await insertStolenPacket(client, {
    ownerAccountId: job.attacker_id,
    subjectKind: job.target_kind,
    subjectId: job.target_id,
    subjectLabel: job.target_label,
    qty,
    missionId: job.mission_id,
  });

  await client.query(
    `UPDATE player_state
     SET memory_used = memory_used + $2,
         updated_at = now()
     WHERE account_id = $1`,
    [job.attacker_id, qty],
  );

  // Victim stock is NOT reduced (architecture D8).
  return {
    ok: true,
    qty,
    packetId: packet.id,
    subjectLabel: job.target_label,
  };
}

async function applyScamSuccess(
  client: PoolClient,
  job: HackJobRow,
  _attackerHasServer: boolean,
): Promise<Record<string, unknown>> {
  void _attackerHasServer;

  // All money targets (npc / company / player / nation): lock usable packets
  // first so concurrent AI lanes cannot double-count / double-spend.
  const lockedPackets = await lockUsableScamPacketsOnSubject(
    client,
    job.attacker_id,
    job.target_kind,
    job.target_id,
  );
  const packetsHeld = lockedPackets.reduce((sum, p) => sum + p.qty, 0);

  let take = 0;
  let victimBalanceBefore = 0;
  /** Seeded NPC / NPC-company balances never drop on scam (like steal stock). */
  let infiniteBalance = false;

  if (job.target_kind === "player") {
    const { rows } = await client.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1 FOR UPDATE`,
      [job.target_id],
    );
    const victim = rows[0];
    if (!victim) {
      return { ok: false, reason: "Victim gone", amount: 0 };
    }
    victimBalanceBefore = Number(victim.money);
    take = computeScamTake(victimBalanceBefore, packetsHeld);
    if (take > 0) {
      await applyMoneyDelta(
        client,
        job.target_id,
        -take,
        "scam_loss",
        `Scammed by hack job ${job.id.slice(0, 8)}`,
      );
    }
  } else if (job.target_kind === "company") {
    const { rows: worldRows } = await client.query<{
      money: string;
      sec_rating: number;
    }>(
      `SELECT money::text, sec_rating FROM world_targets
       WHERE id = $1 FOR UPDATE`,
      [job.target_id],
    );
    const world = worldRows[0];
    if (world) {
      // Seeded NPC company: available money from Sec (+ jackpot); never depleted.
      infiniteBalance = true;
      const riskBand = await riskBandForJob(client, job.agent_id);
      victimBalanceBefore = worldSeedTargetScamBalance({
        kind: "company",
        secRating: world.sec_rating,
        targetId: job.target_id,
        riskBand,
      });
      take = computeScamTake(victimBalanceBefore, packetsHeld);
    } else {
      const { rows: coRows } = await client.query<{ cash: string }>(
        `SELECT cash::text FROM player_companies
         WHERE id = $1::uuid FOR UPDATE`,
        [job.target_id],
      );
      const company = coRows[0];
      if (!company) {
        return { ok: false, reason: "Target gone", amount: 0 };
      }
      // Player company: available cash (still depletes).
      victimBalanceBefore = Number(company.cash);
      take = computeScamTake(victimBalanceBefore, packetsHeld);
      if (take > 0) {
        await applyCompanyCashDelta(
          client,
          job.target_id,
          -take,
          "scam_loss",
          `Scammed by hack job ${job.id.slice(0, 8)}`,
        );
      }
    }
  } else if (job.target_kind === "npc") {
    const { rows } = await client.query<{
      money: string;
      sec_rating: number;
    }>(
      `SELECT money::text, sec_rating FROM world_targets
       WHERE id = $1 FOR UPDATE`,
      [job.target_id],
    );
    const world = rows[0];
    if (!world) {
      return { ok: false, reason: "Target gone", amount: 0 };
    }
    infiniteBalance = true;
    const riskBand = await riskBandForJob(client, job.agent_id);
    victimBalanceBefore = worldSeedTargetScamBalance({
      kind: "npc",
      secRating: world.sec_rating,
      targetId: job.target_id,
      riskBand,
    });
    take = computeScamTake(victimBalanceBefore, packetsHeld);
  } else {
    // Nation/state: available money depletes; daily recharge restores.
    const { rows } = await client.query<{ money: string }>(
      `SELECT money::text FROM world_targets WHERE id = $1 FOR UPDATE`,
      [job.target_id],
    );
    const world = rows[0];
    if (!world) {
      return { ok: false, reason: "Target gone", amount: 0 };
    }
    victimBalanceBefore = Number(world.money);
    take = computeScamTake(victimBalanceBefore, packetsHeld);
    if (take > 0) {
      await client.query(
        `UPDATE world_targets SET money = money - $2 WHERE id = $1`,
        [job.target_id, take],
      );
    }
  }

  // Success always consumes held packets (even when take=0 / victim broke).
  let packetsConsumed = 0;
  if (packetsHeld > 0) {
    const toConsume = scamPacketsConsumed(packetsHeld);
    packetsConsumed = await consumeScamPacketsLocked(
      client,
      job.attacker_id,
      lockedPackets,
      toConsume,
    );
  }

  if (take > 0) {
    await applyMoneyDelta(
      client,
      job.attacker_id,
      take,
      "scam_loot",
      `Scam vs ${job.target_label}`,
    );
  }

  const victimBalanceAfter = infiniteBalance
    ? victimBalanceBefore
    : Math.max(0, victimBalanceBefore - take);

  return {
    ok: true,
    amount: take,
    note: take <= 0 ? "Victim had no money" : undefined,
    victimBalanceBefore,
    victimBalanceAfter,
    infiniteBalance,
    packetsHeld,
    scamSoftcap: SCAM_SOFTCAP,
    scamPct: scamPctFromPackets(packetsHeld),
    packetsConsumed,
    packetConsumed: packetsConsumed > 0,
  };
}

interface FinishJobOutcome {
  view: HackJobView;
  policeRaid: PoliceRaidResult | null;
}

async function finishJob(
  client: PoolClient,
  job: HackJobRow,
  forcedOutcome?: "succeeded" | "failed",
): Promise<FinishJobOutcome> {
  const player = await lockPlayer(client, job.attacker_id);
  const rolled =
    forcedOutcome ??
    (Math.random() < job.success_chance ? "succeeded" : "failed");

  let result: Record<string, unknown> = { ok: false };
  let policeRaid: PoliceRaidResult | null = null;

  if (rolled === "succeeded") {
    if (job.hack_type === "steal_data") {
      result = await applyStealSuccess(client, job, player);
      if (!result.ok) {
        // Treat memory race as soft fail (no heat bump)
        await client.query(
          `UPDATE hack_jobs
           SET status = 'failed', completed_at = now(), result_json = $2::jsonb
           WHERE id = $1`,
          [job.id, JSON.stringify(result)],
        );
        if (job.agent_id) {
          await client.query(
            `UPDATE ai_agents
             SET status = 'idle',
                 stop_reason = 'disk_full',
                 action = NULL,
                 risk_band = NULL,
                 duration_days = NULL,
                 prepaid_cost = NULL,
                 run_started_at = NULL,
                 run_ends_at = NULL,
                 pending_scam_target_kind = NULL,
                 pending_scam_target_id = NULL,
                 pending_scam_target_label = NULL,
                 disinfo_nation_id = NULL,
                 disinfo_sector_id = NULL,
                 disinfo_direction = NULL
             WHERE id = $1 AND status = 'active'`,
            [job.agent_id],
          );
        }
        const { rows } = await client.query<HackJobRow>(
          `SELECT * FROM hack_jobs WHERE id = $1`,
          [job.id],
        );
        return { view: jobToView(rows[0]!), policeRaid: null };
      }
    } else if (job.hack_type === "disinfo") {
      result = await applyDisinfoSuccess(client, job);
    } else {
      result = await applyScamSuccess(client, job, player.has_server);
      if (job.agent_id && result.ok) {
        await client.query(
          `UPDATE ai_agents
           SET pending_scam_target_kind = NULL,
               pending_scam_target_id = NULL,
               pending_scam_target_label = NULL
           WHERE id = $1`,
          [job.agent_id],
        );
      }
    }
  } else {
    const heat = await resolveHeatFailBump(client, {
      attackerMemoryUsed: player.memory_used,
      targetKind: job.target_kind,
      targetId: job.target_id,
    });
    const scaledBump = heat.heatBump * (job.heat_scale ?? 1);
    const bump = await bumpTrackingOnFail(
      client,
      job.attacker_id,
      Number(player.tracking),
      player.tracking_updated_at,
      scaledBump,
    );
    if (bump.raided) {
      policeRaid = bump;
      result = {
        ok: false,
        heatBump: scaledBump,
        heatScale: job.heat_scale ?? 1,
        attackerLevel: heat.attackerLevel,
        targetLevel: heat.targetLevel,
        targetLevelSource: heat.targetLevelSource,
        trackingAfter: bump.trackingAfter,
        policeLockUntil: bump.lockUntil,
        confiscatedQty: bump.confiscatedQty,
        confiscatedPackets: bump.confiscatedPackets,
        lockMs: bump.lockMs,
      };
      // Police lock stops all active agents for this account.
      await client.query(
        `UPDATE ai_agents
         SET status = 'idle',
             stop_reason = 'police_lock',
             action = NULL,
             risk_band = NULL,
             duration_days = NULL,
             prepaid_cost = NULL,
             run_started_at = NULL,
             run_ends_at = NULL,
             pending_scam_target_kind = NULL,
             pending_scam_target_id = NULL,
             pending_scam_target_label = NULL,
             disinfo_nation_id = NULL,
             disinfo_sector_id = NULL,
             disinfo_direction = NULL
         WHERE account_id = $1 AND status = 'active'`,
        [job.attacker_id],
      );
    } else {
      result = {
        ok: false,
        heatBump: scaledBump,
        heatScale: job.heat_scale ?? 1,
        attackerLevel: heat.attackerLevel,
        targetLevel: heat.targetLevel,
        targetLevelSource: heat.targetLevelSource,
        trackingAfter: bump.trackingAfter,
      };
    }
  }

  await client.query(
    `UPDATE hack_jobs
     SET status = $2, completed_at = now(), result_json = $3::jsonb
     WHERE id = $1`,
    [job.id, rolled, JSON.stringify(result)],
  );

  const { rows } = await client.query<HackJobRow>(
    `SELECT * FROM hack_jobs WHERE id = $1`,
    [job.id],
  );
  return { view: jobToView(rows[0]!), policeRaid };
}

async function pushHackIdleEvents(
  accountId: string,
  outcome: FinishJobOutcome,
): Promise<void> {
  const view = outcome.view;
  try {
    await notifyHackComplete(accountId, {
      jobId: view.id,
      hackType: view.hackType,
      targetLabel: view.targetLabel,
      status: view.status,
      result: view.result,
    });
  } catch {
    /* notification must not fail the job */
  }
  if (outcome.policeRaid) {
    try {
      await notifyPoliceLock(accountId, {
        lockUntil: outcome.policeRaid.lockUntil,
        minutes: Math.round(outcome.policeRaid.lockMs / 60_000),
        confiscatedQty: outcome.policeRaid.confiscatedQty,
      });
    } catch {
      /* ignore */
    }
  }
  hookOnboardingSafe("hack-finished", accountId, () =>
    onHackFinished(accountId, view),
  );
}

export async function completeDueJobsForAttacker(
  accountId: string,
): Promise<number> {
  const client = await pool.connect();
  let completed = 0;
  const outcomes: FinishJobOutcome[] = [];
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<HackJobRow>(
      `SELECT * FROM hack_jobs
       WHERE attacker_id = $1
         AND status = 'running'
         AND ends_at <= now()
       FOR UPDATE`,
      [accountId],
    );
    for (const job of rows) {
      outcomes.push(await finishJob(client, job));
      completed += 1;
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  for (const outcome of outcomes) {
    await pushHackIdleEvents(accountId, outcome);
  }
  return completed;
}

export async function completeAllDueHackJobs(): Promise<number> {
  const { rows } = await query<{ id: string; attacker_id: string }>(
    `SELECT id, attacker_id FROM hack_jobs
     WHERE status = 'running' AND ends_at <= now()
     ORDER BY ends_at
     LIMIT 50`,
  );
  let n = 0;
  for (const row of rows) {
    n += await completeDueJobsForAttacker(row.attacker_id);
  }
  return n;
}

/** Test helper: force-complete a running job now (optionally force outcome). */
export async function forceCompleteJob(
  accountId: string,
  outcome?: "succeeded" | "failed",
): Promise<HackJobView> {
  const client = await pool.connect();
  let finished: FinishJobOutcome | null = null;
  try {
    await client.query("BEGIN");
    const job = await getRunningManualJob(client, accountId);
    if (!job) {
      throw Object.assign(new Error("No running hack"), { statusCode: 404 });
    }
    // Move ends_at into the past for consistency
    await client.query(
      `UPDATE hack_jobs SET ends_at = now() - interval '1 second' WHERE id = $1`,
      [job.id],
    );
    job.ends_at = new Date(Date.now() - 1000);
    finished = await finishJob(client, job, outcome);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  if (finished) {
    await pushHackIdleEvents(accountId, finished);
    return finished.view;
  }
  throw Object.assign(new Error("No running hack"), { statusCode: 404 });
}

export async function sellPacketToNpc(
  accountId: string,
  packetId: string,
): Promise<{ paid: number; balanceAfter: number; qty: number }> {
  await requireH4ckInstalled(accountId);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const player = await lockPlayer(client, accountId);
    assertNotPoliceLocked(player);
    const packet = await getPacketForOwner(client, accountId, packetId, true);

    if (!packet.usable_for_scam_sale || !packet.still_occupies_memory) {
      throw Object.assign(
        new Error("Packet cannot be sold (changed or already freed)"),
        { statusCode: 400 },
      );
    }

    if (await isPacketListed(client, packet.id)) {
      throw Object.assign(
        new Error("Packet is listed on BigBlackMarket. Cancel listing first"),
        { statusCode: 409, code: "PACKET_LISTED" },
      );
    }

    const paid = npcSalePrice(packet.qty);
    const { balanceAfter } = await applyMoneyDelta(
      client,
      accountId,
      paid,
      "npc_data_sale",
      `NPC buyer · ${packet.subject_label} ×${packet.qty}`,
    );

    if (packet.still_occupies_memory) {
      await client.query(
        `UPDATE player_state
         SET memory_used = GREATEST(0, memory_used - $2),
             updated_at = now()
         WHERE account_id = $1`,
        [accountId, packet.qty],
      );
    }

    await markPacketSold(client, packet.id);
    await client.query("COMMIT");
    return { paid, balanceAfter, qty: packet.qty };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Memory-full gate for AI Agents. Prefer /api/ai-agents activate/buy.
 */
export async function attemptStartAi(
  accountId: string,
  _agentId?: string,
): Promise<{ ok: true; deferred: true; message: string }> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const mem = await lockMemoryRow(client, accountId);
    assertMemoryNotFull(mem, "startAi");
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return {
    ok: true,
    deferred: true,
    message:
      "Disk has free space. Open AI Agents from Store to buy and activate bots.",
  };
}

export { packetToView };
