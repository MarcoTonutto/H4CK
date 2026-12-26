/**
 * Agent target selection and risk-band windows.
 *
 * Agents do not share the manual H4CK search path: they load every eligible
 * candidate (world npc|company|state, real players, player_companies), resolve
 * live security per row, then filter with isAiRiskTargetEligible (manual UI
 * success % for the action). Manual play lets the player pick a listed target;
 * agents sample uniformly at random among eligible rows, with an easy-band NPC
 * fallback. Scam first samples eligible rows that already have free usable data.
 * Players under newbie shield and the agent owner (self / own company)
 * are never candidates.
 */
import {
  AI_RISK_EASY_MIN_CHANCE,
  AI_RISK_HARD_MIN_CHANCE,
  AI_RISK_MID_MIN_CHANCE,
  axisStat,
  isAiRiskTargetEligible,
  type AiAgentRiskBand,
  type TargetKind,
} from "@h4ck/shared";
import { getGlobalClock } from "../clock.js";
import { query } from "../db/pool.js";
import { listUsableScamQtyBySubject } from "../h4ck/packets.js";
import {
  isNewbieProtected,
  markNewbieShieldEndedMany,
} from "../h4ck/newbie.js";
import { listPlayerCompanyTargets } from "../h4ck/playerCompanyTarget.js";
import { resolveTargetSecurity } from "../h4ck/targetSecurity.js";
import type { AttackerCombatStats, WorldPickRow } from "./aiAgentsTypes.js";

async function loadAttackerCombatStats(
  accountId: string,
): Promise<AttackerCombatStats> {
  const { rows } = await query<{
    has_server: boolean;
    power_level: number;
    speed_level: number;
  }>(
    `SELECT has_server, power_level, speed_level
     FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  const row = rows[0];
  if (!row) {
    return { power: 1, speed: 1 };
  }
  return {
    power: axisStat(row.has_server, row.power_level),
    speed: axisStat(row.has_server, row.speed_level),
  };
}

function considerCandidate(
  row: WorldPickRow,
  opts: {
    preferKind?: TargetKind;
    risk: AiAgentRiskBand;
    combat: AttackerCombatStats;
    hackType: "steal_data" | "scam";
    eligible: WorldPickRow[];
    easyFallback: WorldPickRow[];
  },
): void {
  if (opts.preferKind && row.kind !== opts.preferKind) return;
  const base = {
    risk: opts.risk,
    secTarget: row.sec_rating,
    attackerPower: opts.combat.power,
    attackerSpeed: opts.combat.speed,
    targetKind: row.kind,
    hackType: opts.hackType,
  } as const;
  if (isAiRiskTargetEligible(base)) {
    opts.eligible.push(row);
  }
  if (
    row.kind === "npc" &&
    isAiRiskTargetEligible({ ...base, risk: "easy" })
  ) {
    opts.easyFallback.push(row);
  }
}

/**
 * Build the eligible steal/scam pool (and NPC easy fallback) for an agent owner.
 * Sampling policy lives in {@link pickWorldTarget}: flat uniform among eligible.
 */
export async function collectAiAgentTargetPool(
  accountId: string,
  risk: AiAgentRiskBand,
  hackType: "steal_data" | "scam",
  preferKind?: TargetKind,
): Promise<{
  eligible: WorldPickRow[];
  easyFallback: WorldPickRow[];
  worldNpcs: WorldPickRow[];
}> {
  const combat = await loadAttackerCombatStats(accountId);
  const eligible: WorldPickRow[] = [];
  const easyFallback: WorldPickRow[] = [];
  const considerOpts = {
    preferKind,
    risk,
    combat,
    hackType,
    eligible,
    easyFallback,
  };

  const { rows: worldRows } = await query<WorldPickRow>(
    `SELECT id, kind, label, sec_rating
     FROM world_targets
     WHERE kind IN ('npc', 'company', 'state')`,
  );

  for (const row of worldRows) {
    const sec = await resolveTargetSecurity({
      targetKind: row.kind,
      targetId: row.id,
    });
    considerCandidate({ ...row, sec_rating: sec }, considerOpts);
  }

  // Real players: exclude owner + Gambero; skip active newbie shield.
  const now = new Date(getGlobalClock().nowUtc);
  const { rows: players } = await query<{
    account_id: string;
    nick: string;
    memory_used: number;
    created_at: Date;
    has_server: boolean;
    security_level: number;
    power_level: number;
    newbie_shield_ended: boolean;
  }>(
    `SELECT uf.account_id::text AS account_id, uf.nick, ps.memory_used,
            a.created_at, ps.has_server, ps.security_level, ps.power_level,
            ps.newbie_shield_ended
     FROM userfaces_profiles uf
     JOIN player_state ps ON ps.account_id = uf.account_id
     JOIN accounts a ON a.id = uf.account_id
     WHERE uf.account_id <> $1::uuid
       AND a.is_npc = FALSE
       AND a.anonymized_at IS NULL`,
    [accountId],
  );
  const endShieldIds: string[] = [];
  for (const p of players) {
    const shield = isNewbieProtected({
      totalData: p.memory_used,
      accountCreatedAt: p.created_at,
      powerLevel: p.power_level,
      shieldEnded: p.newbie_shield_ended,
      now,
    });
    if (shield.shouldMarkEnded) endShieldIds.push(p.account_id);
    if (shield.protected) continue;
    const sec = await resolveTargetSecurity({
      targetKind: "player",
      targetId: p.account_id,
      playerHasServer: p.has_server,
      playerSecurityLevel: p.security_level,
    });
    considerCandidate(
      {
        id: p.account_id,
        kind: "player",
        label: p.nick,
        sec_rating: sec,
      },
      considerOpts,
    );
  }
  await markNewbieShieldEndedMany(endShieldIds);

  // Player-founded companies (outside world_targets); never own company.
  const playerCompanies = await listPlayerCompanyTargets({
    excludeOwnerAccountId: accountId,
    limit: 200,
  });
  for (const co of playerCompanies) {
    considerCandidate(
      {
        id: co.id,
        kind: "company",
        label: co.label,
        sec_rating: co.secTarget,
      },
      considerOpts,
    );
  }

  return {
    eligible,
    easyFallback,
    worldNpcs: worldRows.filter((r) => r.kind === "npc"),
  };
}

/**
 * Pick a steal/scam target by risk band across world npc|company|state,
 * real players, and player-founded companies.
 *
 * Sampling: one flat pool of every eligible candidate; uniform random pick
 * (no category weights). Easy runs use only easy targets. Other bands may
 * fall back to easy-band NPCs, then any NPC.
 */
export async function pickWorldTarget(
  accountId: string,
  risk: AiAgentRiskBand,
  hackType: "steal_data" | "scam",
  preferKind?: TargetKind,
): Promise<WorldPickRow | null> {
  const { eligible, easyFallback, worldNpcs } = await collectAiAgentTargetPool(
    accountId,
    risk,
    hackType,
    preferKind,
  );

  if (eligible.length > 0) {
    return eligible[Math.floor(Math.random() * eligible.length)]!;
  }

  // Easy crawler runs never fall back to a harder NPC.
  if (risk === "easy") {
    if (easyFallback.length === 0) return null;
    return easyFallback[Math.floor(Math.random() * easyFallback.length)]!;
  }

  // Fallback: easy-band NPCs for this action, else any NPC.
  const pool = easyFallback.length > 0 ? easyFallback : worldNpcs;
  if (pool.length === 0) return null;
  return pool[Math.floor(Math.random() * pool.length)]!;
}

function pickUniform(rows: WorldPickRow[]): WorldPickRow | null {
  if (rows.length === 0) return null;
  return rows[Math.floor(Math.random() * rows.length)]!;
}

/**
 * Scam pick: if the owner already holds free usable data on a risk-band
 * target, sample only among those targets so the agent scams instead of
 * stealing. With no usable data, same pool as {@link pickWorldTarget}.
 */
export async function pickScamTarget(
  accountId: string,
  risk: AiAgentRiskBand,
): Promise<WorldPickRow | null> {
  const { eligible, easyFallback, worldNpcs } = await collectAiAgentTargetPool(
    accountId,
    risk,
    "scam",
  );
  const usableRows = await listUsableScamQtyBySubject(accountId);
  const usableKeys = new Set(
    usableRows
      .filter((row) => row.qty >= 1)
      .map((row) => `${row.subjectKind}:${row.subjectId}`),
  );
  const withUsableData = (rows: WorldPickRow[]) =>
    rows.filter((row) => usableKeys.has(`${row.kind}:${row.id}`));

  const eligibleReady = withUsableData(eligible);
  if (eligibleReady.length > 0) return pickUniform(eligibleReady);
  if (eligible.length > 0) return pickUniform(eligible);

  const fallback = easyFallback.length > 0 ? easyFallback : worldNpcs;
  const fallbackReady = withUsableData(fallback);
  if (fallbackReady.length > 0) return pickUniform(fallbackReady);
  return pickUniform(fallback);
}

/**
 * Success-% windows used by the risk picker (for smoke/docs).
 * Contiguous integer percent bands; hard also requires steal &lt; 5 days.
 */
export function riskBandChanceRanges(risk: AiAgentRiskBand): {
  minPercent: number;
  maxPercent: number;
} {
  if (risk === "easy") {
    return {
      minPercent: Math.round(AI_RISK_EASY_MIN_CHANCE * 100),
      maxPercent: 100,
    };
  }
  if (risk === "mid") {
    return {
      minPercent: Math.round(AI_RISK_MID_MIN_CHANCE * 100),
      maxPercent: Math.round(AI_RISK_EASY_MIN_CHANCE * 100) - 1,
    };
  }
  return {
    minPercent: Math.round(AI_RISK_HARD_MIN_CHANCE * 100),
    maxPercent: Math.round(AI_RISK_MID_MIN_CHANCE * 100) - 1,
  };
}
