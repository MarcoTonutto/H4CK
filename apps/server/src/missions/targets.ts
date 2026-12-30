/**
 * Pick Missions attack targets slightly above the player's server peer level.
 * Newbie shield always excludes protected players.
 */
import {
  GAMBERO_ACCOUNT_ID,
  MISSIONS_STRONG_MIN_CHANCE,
  SCAM_PACKETS_FOR_CAP,
  axisStat,
  isMissionsSlightlyAboveChance,
  isFakeNewserHackType,
  isMissionsStrongChance,
  missionTargetHackType,
  missionsFeasibleHackTypes,
  stealSuccessChance,
  type HackType,
  type MissionTargetRef,
  type MissionTradeKind,
  type TargetKind,
} from "@h4ck/shared";
import { query } from "../db/pool.js";
import {
  NEWBIE_SHIELD_COLUMNS,
  isNewbieProtected,
  markNewbieShieldEndedMany,
  newbieShieldInputFromRow,
  type NewbieShieldRow,
} from "../h4ck/newbie.js";
import { newPlayerScamFits } from "../h4ck/newPlayerScamLimit.js";
import { sumCleanScamQtyOnSubject } from "../h4ck/packets.js";
import { listPlayerCompanyTargets } from "../h4ck/playerCompanyTarget.js";
import { resolveTargetSecurity } from "../h4ck/targetSecurity.js";
import { isAppInstalled } from "../economy/store.js";

export interface CandidateTarget {
  kind: TargetKind;
  id: string;
  label: string;
  sec: number;
  chance: number;
}

function shuffleInPlace<T>(rows: T[]): T[] {
  for (let i = rows.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = rows[i]!;
    rows[i] = rows[j]!;
    rows[j] = tmp;
  }
  return rows;
}

export async function loadAttackerPower(accountId: string): Promise<{
  power: number;
  peerSec: number;
}> {
  const { rows } = await query<{
    has_server: boolean;
    power_level: number;
    security_level: number;
  }>(
    `SELECT has_server, power_level, security_level
     FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  const row = rows[0];
  const hasServer = Boolean(row?.has_server);
  const power = axisStat(hasServer, Number(row?.power_level ?? 0));
  const peerSec = axisStat(hasServer, Number(row?.security_level ?? 0));
  return { power, peerSec };
}

async function listWorldCandidates(
  power: number,
): Promise<CandidateTarget[]> {
  const { rows } = await query<{
    id: string;
    kind: TargetKind;
    label: string;
    sec_rating: number;
  }>(`SELECT id, kind, label, sec_rating FROM world_targets`);
  return rows.map((row) => {
    const sec = Math.max(1, Math.floor(Number(row.sec_rating) || 1));
    return {
      kind: row.kind,
      id: row.id,
      label: row.label,
      sec,
      chance: stealSuccessChance(power, sec),
    };
  });
}

async function listPlayerCandidates(
  accountId: string,
  power: number,
): Promise<CandidateTarget[]> {
  const { rows } = await query<NewbieShieldRow & {
    account_id: string;
    nick: string;
    has_server: boolean;
  }>(
    `SELECT uf.account_id, uf.nick, ps.has_server, ${NEWBIE_SHIELD_COLUMNS}
     FROM userfaces_profiles uf
     JOIN player_state ps ON ps.account_id = uf.account_id
     JOIN accounts a ON a.id = uf.account_id
     WHERE uf.account_id <> $1
       AND a.is_npc = FALSE
       AND a.anonymized_at IS NULL
       AND a.blocked_at IS NULL
       AND uf.account_id <> $2`,
    [accountId, GAMBERO_ACCOUNT_ID],
  );

  const endIds: string[] = [];
  const out: CandidateTarget[] = [];
  for (const p of rows) {
    const shield = isNewbieProtected(newbieShieldInputFromRow(p));
    if (shield.shouldMarkEnded) endIds.push(p.account_id);
    if (shield.protected) continue;
    const sec = await resolveTargetSecurity({
      targetKind: "player",
      targetId: p.account_id,
      playerHasServer: p.has_server,
      playerSecurityLevel: p.security_level,
    });
    out.push({
      kind: "player",
      id: p.account_id,
      label: p.nick,
      sec,
      chance: stealSuccessChance(power, sec),
    });
  }
  if (endIds.length > 0) await markNewbieShieldEndedMany(endIds);
  return out;
}

async function listCompanyCandidates(
  accountId: string,
  power: number,
): Promise<CandidateTarget[]> {
  const companies = await listPlayerCompanyTargets({
    excludeOwnerAccountId: accountId,
    limit: 200,
  });
  return companies.map((c) => ({
    kind: "company" as const,
    id: c.id,
    label: c.label,
    sec: c.secTarget,
    chance: stealSuccessChance(power, c.secTarget),
  }));
}

export async function listAllCandidates(
  accountId: string,
): Promise<{ power: number; peerSec: number; rows: CandidateTarget[] }> {
  const { power, peerSec } = await loadAttackerPower(accountId);
  const [world, players, companies] = await Promise.all([
    listWorldCandidates(power),
    listPlayerCandidates(accountId, power),
    listCompanyCandidates(accountId, power),
  ]);
  return { power, peerSec, rows: [...world, ...players, ...companies] };
}

function slightlyAbovePeer(
  rows: CandidateTarget[],
  peerSec: number,
): CandidateTarget[] {
  return rows.filter(
    (row) => row.sec > peerSec && isMissionsSlightlyAboveChance(row.chance),
  );
}

function strongPool(rows: CandidateTarget[], peerSec: number): CandidateTarget[] {
  const hard = rows.filter(
    (row) => row.sec > peerSec && isMissionsStrongChance(row.chance),
  );
  if (hard.length > 0) return hard;
  return rows.filter(
    (row) =>
      row.sec > peerSec &&
      Math.round(row.chance * 100) >= MISSIONS_STRONG_MIN_CHANCE * 100,
  );
}

function fallbackPool(rows: CandidateTarget[]): CandidateTarget[] {
  const papable = rows.filter(
    (row) => Math.round(row.chance * 100) >= MISSIONS_STRONG_MIN_CHANCE * 100,
  );
  return papable.length > 0 ? papable : rows;
}

function toRef(row: CandidateTarget, hackType: HackType): MissionTargetRef {
  return {
    kind: row.kind,
    id: row.id,
    label: row.label,
    done: false,
    hackType,
  };
}

async function loadMoney(accountId: string): Promise<number> {
  const { rows } = await query<{ money: string }>(
    `SELECT money::text FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  return Math.max(0, Number(rows[0]?.money ?? 0));
}

function pickHackType(types: HackType[]): HackType {
  if (types.length === 0) return "steal_data";
  return types[Math.floor(Math.random() * types.length)]!;
}

async function feasibleHackTypesFor(
  accountId: string,
  row: CandidateTarget,
  money: number,
  fakeNewserInstalled: boolean,
): Promise<HackType[]> {
  let held = await sumCleanScamQtyOnSubject(accountId, row.kind, row.id);
  // H4CK proposes all held data, so skip Scam when that amount is refused.
  if (
    row.kind === "player" &&
    held >= 1 &&
    !(await newPlayerScamFits(row.id, Math.min(held, SCAM_PACKETS_FOR_CAP)))
  ) {
    held = 0;
  }
  return missionsFeasibleHackTypes({
    targetKind: row.kind,
    money,
    heldData: held,
    fakeNewserInstalled,
  });
}

async function assignHackTypes(
  accountId: string,
  rows: CandidateTarget[],
): Promise<MissionTargetRef[]> {
  const money = await loadMoney(accountId);
  const fakeNewserInstalled = await isAppInstalled(accountId, "fakenewser");
  const out: MissionTargetRef[] = [];
  for (const row of rows) {
    const types = await feasibleHackTypesFor(
      accountId,
      row,
      money,
      fakeNewserInstalled,
    );
    out.push(toRef(row, pickHackType(types)));
  }
  return out;
}

/**
 * An offered job that needs FakeNewser is rewritten when the app is missing,
 * so the player is not left with a hack they cannot start.
 */
export async function replaceFakeNewserJobsWithoutApp(
  accountId: string,
  targets: MissionTargetRef[],
): Promise<MissionTargetRef[] | null> {
  const fakeNewserInstalled = await isAppInstalled(accountId, "fakenewser");
  if (fakeNewserInstalled) return null;
  const needsRewrite = targets.some(
    (target) =>
      !target.done && isFakeNewserHackType(missionTargetHackType(target)),
  );
  if (!needsRewrite) return null;
  const money = await loadMoney(accountId);
  const out: MissionTargetRef[] = [];
  for (const target of targets) {
    if (target.done || !isFakeNewserHackType(missionTargetHackType(target))) {
      out.push(target);
      continue;
    }
    const held = await sumCleanScamQtyOnSubject(
      accountId,
      target.kind,
      target.id,
    );
    const hackType = pickHackType(
      missionsFeasibleHackTypes({
        targetKind: target.kind,
        money,
        heldData: held,
        fakeNewserInstalled: false,
      }),
    );
    out.push({ ...target, hackType });
  }
  return out;
}

async function pickDailyCandidate(
  accountId: string,
): Promise<CandidateTarget | null> {
  const { peerSec, rows } = await listAllCandidates(accountId);
  let pool = slightlyAbovePeer(rows, peerSec);
  if (pool.length === 0) pool = fallbackPool(rows);
  if (pool.length === 0) return null;
  shuffleInPlace(pool);
  return pool[0]!;
}

export async function pickDailyTargets(
  accountId: string,
): Promise<MissionTargetRef[]> {
  const row = await pickDailyCandidate(accountId);
  return row ? assignHackTypes(accountId, [row]) : [];
}

export type DailyMissionPick =
  | { targets: MissionTargetRef[]; trade: null }
  | { targets: []; trade: MissionTradeKind };

/**
 * One uniform draw over every daily job type the player can do now:
 * the hacks open on the chosen target plus the given trade jobs.
 */
export async function pickDailyMission(
  accountId: string,
  trades: readonly MissionTradeKind[],
): Promise<DailyMissionPick | null> {
  const row = await pickDailyCandidate(accountId);
  const hacks = row
    ? await feasibleHackTypesFor(
        accountId,
        row,
        await loadMoney(accountId),
        await isAppInstalled(accountId, "fakenewser"),
      )
    : [];
  const total = hacks.length + trades.length;
  if (total === 0) return null;
  const index = Math.floor(Math.random() * total);
  if (row && index < hacks.length) {
    return { targets: [toRef(row, hacks[index]!)], trade: null };
  }
  return { targets: [], trade: trades[index - hacks.length]! };
}

export async function pickWeeklyTargets(
  accountId: string,
  mode: "strong" | "multiple",
  count: number,
): Promise<MissionTargetRef[]> {
  const { peerSec, rows } = await listAllCandidates(accountId);
  let pool =
    mode === "strong"
      ? strongPool(rows, peerSec)
      : slightlyAbovePeer(rows, peerSec);
  if (pool.length === 0) pool = fallbackPool(rows);
  if (pool.length === 0) return [];
  shuffleInPlace(pool);
  const take = mode === "strong" ? 1 : Math.min(count, pool.length);
  return assignHackTypes(accountId, pool.slice(0, take));
}

export async function listSocialPlayers(
  accountId: string,
): Promise<{ id: string; label: string; shielded: boolean }[]> {
  const { rows } = await query<NewbieShieldRow & {
    account_id: string;
    nick: string;
  }>(
    `SELECT uf.account_id, uf.nick, ${NEWBIE_SHIELD_COLUMNS}
     FROM userfaces_profiles uf
     JOIN player_state ps ON ps.account_id = uf.account_id
     JOIN accounts a ON a.id = uf.account_id
     WHERE uf.account_id <> $1
       AND a.is_npc = FALSE
       AND a.anonymized_at IS NULL
       AND a.blocked_at IS NULL`,
    [accountId],
  );
  return rows.map((p) => {
    const shield = isNewbieProtected(newbieShieldInputFromRow(p));
    return { id: p.account_id, label: p.nick, shielded: shield.protected };
  });
}

export async function pickSecretDataSource(
  difficulty: 1 | 2 | 3,
): Promise<{ kind: TargetKind; id: string; label: string } | null> {
  const { rows } = await query<{
    id: string;
    kind: TargetKind;
    label: string;
    sec_rating: number;
  }>(
    `SELECT id, kind, label, sec_rating
     FROM world_targets
     WHERE kind IN ('company', 'state')
     ORDER BY sec_rating ASC, id ASC`,
  );
  if (rows.length === 0) {
    const any = await query<{
      id: string;
      kind: TargetKind;
      label: string;
    }>(`SELECT id, kind, label FROM world_targets ORDER BY id LIMIT 1`);
    const row = any.rows[0];
    return row ? { kind: row.kind, id: row.id, label: row.label } : null;
  }
  const third = Math.max(1, Math.ceil(rows.length / 3));
  let slice = rows.slice(0, third);
  if (difficulty === 2) slice = rows.slice(third, third * 2);
  if (difficulty >= 3) slice = rows.slice(Math.max(0, rows.length - third));
  if (slice.length === 0) slice = rows;
  const pick = slice[Math.floor(Math.random() * slice.length)]!;
  return { kind: pick.kind, id: pick.id, label: pick.label };
}
