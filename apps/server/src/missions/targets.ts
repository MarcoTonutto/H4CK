/**
 * Pick Missions attack targets slightly above the player's server peer level.
 * Newbie shield always excludes protected players.
 */
import {
  GAMBERO_ACCOUNT_ID,
  MISSIONS_SLIGHTLY_ABOVE_MAX_CHANCE,
  MISSIONS_SLIGHTLY_ABOVE_MIN_CHANCE,
  MISSIONS_STRONG_MAX_CHANCE,
  MISSIONS_STRONG_MIN_CHANCE,
  SCAM_PACKETS_FOR_CAP,
  axisStat,
  isMissionsSlightlyAboveChance,
  isFakeNewserHackType,
  isMissionsStrongChance,
  missionTargetHackType,
  missionsFeasibleHackTypes,
  missionsStealSuccessPercent,
  stealSuccessChance,
  type HackType,
  type MissionTargetRef,
  type MissionTradeKind,
  type TargetKind,
  type WeeklyMissionMode,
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
import {
  listCleanScamPackets,
  sumCleanScamQtyOnSubject,
} from "../h4ck/packets.js";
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

/**
 * An offered job that needs FakeNewser is rewritten when the app is missing,
 * so the player is not left with a hack they cannot start.
 */
export async function replaceFakeNewserJobsWithoutApp(
  accountId: string,
  targets: MissionTargetRef[],
  avoid: readonly HackType[] = [],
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
    const types = missionsFeasibleHackTypes({
      targetKind: target.kind,
      money,
      heldData: held,
      fakeNewserInstalled: false,
    });
    const fresh = types.filter((type) => !avoid.includes(type));
    const hackType = pickHackType(fresh.length > 0 ? fresh : types);
    out.push({ ...target, hackType });
  }
  return out;
}

type TargetKey = Pick<MissionTargetRef, "kind" | "id">;

function keyOf(target: TargetKey): string {
  return `${target.kind}:${target.id}`;
}

/**
 * Unused candidates in the order they should be taken. The usual band comes
 * first, shuffled. When that band runs out, the nearest targets with at least
 * the strong floor follow, so every job of a period gets its own target.
 */
function rankCandidates(
  rows: CandidateTarget[],
  peerSec: number,
  mode: WeeklyMissionMode,
  used: ReadonlySet<string>,
): { band: CandidateTarget[]; nearby: CandidateTarget[] } {
  let band = mode === "strong" ? strongPool(rows, peerSec) : slightlyAbovePeer(rows, peerSec);
  if (band.length === 0) band = fallbackPool(rows);
  const inBand = new Set(band.map(keyOf));
  const low =
    (mode === "strong"
      ? MISSIONS_STRONG_MIN_CHANCE
      : MISSIONS_SLIGHTLY_ABOVE_MIN_CHANCE) * 100;
  const high =
    (mode === "strong"
      ? MISSIONS_STRONG_MAX_CHANCE
      : MISSIONS_SLIGHTLY_ABOVE_MAX_CHANCE) * 100;
  const distance = (row: CandidateTarget) => {
    const pct = missionsStealSuccessPercent(row.chance);
    return pct < low ? low - pct : pct > high ? pct - high : 0;
  };
  const nearby = shuffleInPlace(
    fallbackPool(rows).filter(
      (row) => !inBand.has(keyOf(row)) && !used.has(keyOf(row)),
    ),
  ).sort((a, b) => distance(a) - distance(b));
  return {
    band: shuffleInPlace(band.filter((row) => !used.has(keyOf(row)))),
    nearby,
  };
}

interface AttackerContext {
  accountId: string;
  money: number;
  fakeNewserInstalled: boolean;
}

async function loadAttackerContext(accountId: string): Promise<AttackerContext> {
  return {
    accountId,
    money: await loadMoney(accountId),
    fakeNewserInstalled: await isAppInstalled(accountId, "fakenewser"),
  };
}

export type DailyMissionPick =
  | { targets: MissionTargetRef[]; trade: null }
  | { targets: []; trade: MissionTradeKind };

/** What the jobs already given for the same day ask for. */
export interface DailyMissionTaken {
  targets: MissionTargetRef[];
  trades: MissionTradeKind[];
}

/**
 * Draw `count` daily jobs on distinct targets. Each draw is uniform over the
 * job types the player can do now: the hacks open on the chosen target plus
 * the given trade jobs. Types already given that day are left out. A hack
 * type repeats, on another target, only when no new type is left.
 */
export async function pickDailyMissions(
  accountId: string,
  trades: readonly MissionTradeKind[],
  count: number,
  taken: DailyMissionTaken = { targets: [], trades: [] },
): Promise<DailyMissionPick[]> {
  if (count <= 0) return [];
  const { peerSec, rows } = await listAllCandidates(accountId);
  const ctx = await loadAttackerContext(accountId);
  const usedTargets = new Set(taken.targets.map(keyOf));
  const usedHacks = new Set(taken.targets.map(missionTargetHackType));
  const usedTrades = new Set(taken.trades);
  const { band, nearby } = rankCandidates(rows, peerSec, "multiple", usedTargets);

  const known = new Map<string, HackType[]>();
  let heldKeys: Set<string> | null = null;
  const hacksOn = async (row: CandidateTarget): Promise<HackType[]> => {
    const key = keyOf(row);
    const cached = known.get(key);
    if (cached) return cached;
    heldKeys ??= new Set(
      (await listCleanScamPackets(accountId)).map((packet) =>
        keyOf({ kind: packet.subjectKind, id: packet.subjectId }),
      ),
    );
    const types = heldKeys.has(key)
      ? await feasibleHackTypesFor(
          accountId,
          row,
          ctx.money,
          ctx.fakeNewserInstalled,
        )
      : missionsFeasibleHackTypes({
          targetKind: row.kind,
          money: ctx.money,
          heldData: 0,
          fakeNewserInstalled: ctx.fakeNewserInstalled,
        });
    known.set(key, types);
    return types;
  };
  const freshOn = async (row: CandidateTarget) =>
    (await hacksOn(row)).filter((type) => !usedHacks.has(type));

  const picks: DailyMissionPick[] = [];
  const take = (row: CandidateTarget, hackType: HackType) => {
    usedTargets.add(keyOf(row));
    usedHacks.add(hackType);
    picks.push({ targets: [toRef(row, hackType)], trade: null });
  };

  while (picks.length < count) {
    const open = (list: CandidateTarget[]) =>
      list.filter((row) => !usedTargets.has(keyOf(row)));
    let tier = open(band);
    if (tier.length === 0) tier = open(nearby).slice(0, 1);
    const openTrades = trades.filter((kind) => !usedTrades.has(kind));

    let row: CandidateTarget | undefined = tier[0];
    let hacks = row ? await freshOn(row) : [];
    if (row && hacks.length === 0 && openTrades.length === 0) {
      for (const other of tier.slice(1)) {
        const fresh = await freshOn(other);
        if (fresh.length > 0) {
          row = other;
          hacks = fresh;
          break;
        }
      }
      if (hacks.length === 0) {
        take(row, pickHackType(await hacksOn(row)));
        continue;
      }
    }

    const total = hacks.length + openTrades.length;
    if (total === 0) break;
    const index = Math.floor(Math.random() * total);
    if (row && index < hacks.length) {
      take(row, hacks[index]!);
    } else {
      const trade = openTrades[index - hacks.length]!;
      usedTrades.add(trade);
      picks.push({ targets: [], trade });
    }
  }
  return picks;
}

/** One daily job. */
export async function pickDailyMission(
  accountId: string,
  trades: readonly MissionTradeKind[],
): Promise<DailyMissionPick | null> {
  return (await pickDailyMissions(accountId, trades, 1))[0] ?? null;
}

export async function pickDailyTargets(
  accountId: string,
): Promise<MissionTargetRef[]> {
  return (await pickDailyMission(accountId, []))?.targets ?? [];
}

export interface WeeklyMissionPick {
  mode: WeeklyMissionMode;
  targets: MissionTargetRef[];
}

/** Draw `count` weekly jobs, each with its own mode and distinct targets. */
export async function pickWeeklyMissions(
  accountId: string,
  count: number,
  targetsPerJob: number,
  taken: readonly TargetKey[] = [],
  fixedMode?: WeeklyMissionMode,
): Promise<WeeklyMissionPick[]> {
  if (count <= 0) return [];
  const { peerSec, rows } = await listAllCandidates(accountId);
  const ctx = await loadAttackerContext(accountId);
  const used = new Set(taken.map(keyOf));
  const picks: WeeklyMissionPick[] = [];
  for (let i = 0; i < count; i += 1) {
    const mode: WeeklyMissionMode =
      fixedMode ?? (Math.random() < 0.5 ? "strong" : "multiple");
    const { band, nearby } = rankCandidates(rows, peerSec, mode, used);
    const chosen = [...band, ...nearby].slice(
      0,
      mode === "strong" ? 1 : targetsPerJob,
    );
    if (chosen.length === 0) break;
    const targets: MissionTargetRef[] = [];
    for (const row of chosen) {
      used.add(keyOf(row));
      const types = await feasibleHackTypesFor(
        accountId,
        row,
        ctx.money,
        ctx.fakeNewserInstalled,
      );
      targets.push(toRef(row, pickHackType(types)));
    }
    picks.push({ mode, targets });
  }
  return picks;
}

export async function pickWeeklyTargets(
  accountId: string,
  mode: WeeklyMissionMode,
  count: number,
): Promise<MissionTargetRef[]> {
  const picks = await pickWeeklyMissions(accountId, 1, count, [], mode);
  return picks[0]?.targets ?? [];
}
