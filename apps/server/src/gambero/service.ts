import {
  FIRST_SERVER_COST,
  GAMBERO_ACCOUNT_ID,
  GAMBERO_EMAIL,
  GAMBERO_FINAL_MISSION_REWARD,
  GAMBERO_MESSAGE_KEYS,
  GAMBERO_NICK,
  GAMBERO_STEAL_TARGET_ID,
  gamberoTutorialAppUnlocked,
  type GamberoMessageKey,
  type GamberoOnboardingStatus,
  type GamberoOnboardingStep,
  type HackJobView,
  type StoreCatalogId,
} from "@h4ck/shared";
import { randomBytes } from "node:crypto";
import { hashPassword } from "../auth/crypto.js";
import { pool } from "../db/pool.js";
import { applyMoneyDelta } from "../economy/ledger.js";
import { deliverGamberoBody } from "./chat.js";
import { gamberoBackupNeedLine, gamberoMessage } from "./copy.js";
import { ensureDailyJob, onDailyHackFinished } from "./daily.js";
import {
  ensureMissionsUnlocked,
  hookMissionsSafe,
  onMissionHackFinished,
} from "../missions/service.js";

interface ProgressRow {
  account_id: string;
  step: GamberoOnboardingStep;
  messages_sent: unknown;
  mission_target_id: string | null;
  started_at: Date;
  updated_at: Date;
  completed_at: Date | null;
}

const advancing = new Set<string>();

/**
 * Wallet credits tied to first delivery of a keyed nudge.
 * CHOICE 2026-12-14: tutorial Store apps unlock free (no app-price stipend).
 * Only the first server node stipend and the final tutorial reward remain.
 */
const ONBOARDING_CREDITS: Partial<
  Record<GamberoMessageKey, { amount: number; memo: string }>
> = {
  "onb.server.01": {
    amount: FIRST_SERVER_COST,
    memo: "Gambero onboarding: first server node",
  },
  "onb.final.02": {
    amount: GAMBERO_FINAL_MISSION_REWARD,
    memo: "Gambero onboarding: final tutorial reward",
  },
};

function asMessageKeys(raw: unknown): GamberoMessageKey[] {
  if (!Array.isArray(raw)) return [];
  const allowed = new Set<string>(GAMBERO_MESSAGE_KEYS);
  return raw.filter(
    (k): k is GamberoMessageKey => typeof k === "string" && allowed.has(k),
  );
}

function toStatus(row: ProgressRow): GamberoOnboardingStatus {
  return {
    step: row.step,
    messagesSent: asMessageKeys(row.messages_sent),
    missionTargetId: row.mission_target_id,
    startedAt: row.started_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    completedAt: row.completed_at ? row.completed_at.toISOString() : null,
  };
}

export function isGamberoAccount(accountId: string): boolean {
  return accountId === GAMBERO_ACCOUNT_ID;
}

export function isGamberoNick(nick: string): boolean {
  return nick.trim().toLowerCase() === GAMBERO_NICK.toLowerCase();
}

/**
 * Ensure Gambero's chat mailbox row exists. It is an NPC identity
 * (`is_npc`), not a player: unusable password, no sessions, profile only
 * so DM open-by-nick keeps working alongside the `npc-gambero` persona.
 */
export async function ensureGamberoSeeded(): Promise<void> {
  const unusableHash = await hashPassword(
    randomBytes(48).toString("base64url"),
  );
  await pool.query(
    `INSERT INTO accounts (id, email, password_hash, is_npc)
     VALUES ($1, $2, $3, TRUE)
     ON CONFLICT (id) DO UPDATE
       SET password_hash = EXCLUDED.password_hash,
           email = EXCLUDED.email,
           is_npc = TRUE`,
    [GAMBERO_ACCOUNT_ID, GAMBERO_EMAIL, unusableHash],
  );
  await pool.query(`DELETE FROM sessions WHERE account_id = $1`, [
    GAMBERO_ACCOUNT_ID,
  ]);
  await pool.query(
    `INSERT INTO player_state (account_id) VALUES ($1) ON CONFLICT DO NOTHING`,
    [GAMBERO_ACCOUNT_ID],
  );
  await pool.query(
    `INSERT INTO userfaces_profiles (account_id, nick, nick_lower, bio)
     VALUES ($1, $2, lower($2), $3)
     ON CONFLICT (account_id) DO NOTHING`,
    [GAMBERO_ACCOUNT_ID, GAMBERO_NICK, "Don't ask. Or do. I won't answer."],
  );
}

async function getProgress(accountId: string): Promise<ProgressRow | null> {
  const { rows } = await pool.query<ProgressRow>(
    `SELECT account_id, step, messages_sent, mission_target_id,
            started_at, updated_at, completed_at
     FROM gambero_onboarding WHERE account_id = $1`,
    [accountId],
  );
  return rows[0] ?? null;
}

export async function getOnboardingStatus(
  accountId: string,
): Promise<GamberoOnboardingStatus | null> {
  const row = await getProgress(accountId);
  if (row?.step === "done") {
    const { offerMailMissionIfReady } = await import("./mailMission.js");
    await offerMailMissionIfReady(accountId);
  }
  return row ? toStatus(row) : null;
}

/** Onboarding step for Store lock/unlock (null = no progress → tutorial apps locked). */
export async function getOnboardingStepForStore(
  accountId: string,
): Promise<GamberoOnboardingStep | null> {
  const row = await getProgress(accountId);
  return row?.step ?? null;
}

/** Whether a Store catalog app is unlocked for this player (Gambero gate). */
export async function isStoreAppUnlockedByGambero(
  accountId: string,
  appId: StoreCatalogId | string,
): Promise<boolean> {
  const step = await getOnboardingStepForStore(accountId);
  return gamberoTutorialAppUnlocked(step, appId);
}

/**
 * Active onboarding mission target for H4CK hints.
 * `final_mission` uses DunaTheDog (last tutorial job). Legacy `mission` is CivicNet Domo.
 */
export async function getActiveMissionTargetId(
  accountId: string,
): Promise<string | null> {
  const { rows } = await pool.query<{
    mission_target_id: string | null;
    step: string;
  }>(
    `SELECT mission_target_id, step FROM gambero_onboarding WHERE account_id = $1`,
    [accountId],
  );
  const row = rows[0];
  if (!row) return null;
  if (row.step === "final_mission") return GAMBERO_STEAL_TARGET_ID;
  if (row.step !== "mission") return null;
  return row.mission_target_id;
}

async function setProgress(
  accountId: string,
  patch: {
    step?: GamberoOnboardingStep;
    messagesSent?: GamberoMessageKey[];
    missionTargetId?: string | null;
    completed?: boolean;
  },
): Promise<ProgressRow> {
  const fields: string[] = ["updated_at = now()"];
  const params: unknown[] = [accountId];
  if (patch.step) {
    params.push(patch.step);
    fields.push(`step = $${params.length}`);
  }
  if (patch.messagesSent) {
    params.push(JSON.stringify(patch.messagesSent));
    fields.push(`messages_sent = $${params.length}::jsonb`);
  }
  if (patch.missionTargetId !== undefined) {
    params.push(patch.missionTargetId);
    fields.push(`mission_target_id = $${params.length}`);
  }
  if (patch.completed === true) {
    fields.push(`completed_at = COALESCE(completed_at, now())`);
  } else if (patch.completed === false) {
    fields.push(`completed_at = NULL`);
  }
  const { rows } = await pool.query<ProgressRow>(
    `UPDATE gambero_onboarding
     SET ${fields.join(", ")}
     WHERE account_id = $1
     RETURNING account_id, step, messages_sent, mission_target_id,
               started_at, updated_at, completed_at`,
    params,
  );
  return rows[0]!;
}

/**
 * Deliver one keyed onboarding nudge at most once.
 * Wallet credit + messages_sent update run in one Postgres transaction with
 * row lock, so concurrent hooks cannot double-pay.
 * Chat is sent after commit (missed chat on crash is better than double credit).
 */
async function deliverMessage(
  playerId: string,
  key: GamberoMessageKey,
  vars?: { target?: string; backupNeed?: string },
  opts?: { chat?: boolean },
): Promise<boolean> {
  const credit = ONBOARDING_CREDITS[key];
  const sendChat = opts?.chat !== false;
  const client = await pool.connect();
  let delivered = false;
  let moneyAfterCredit: number | null = null;
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<ProgressRow>(
      `SELECT account_id, step, messages_sent, mission_target_id,
              started_at, updated_at, completed_at
       FROM gambero_onboarding
       WHERE account_id = $1
       FOR UPDATE`,
      [playerId],
    );
    const progress = rows[0];
    if (!progress) {
      await client.query("ROLLBACK");
      return false;
    }
    const sent = asMessageKeys(progress.messages_sent);
    if (sent.includes(key)) {
      await client.query("ROLLBACK");
      return false;
    }

    if (credit) {
      await applyMoneyDelta(
        client,
        playerId,
        credit.amount,
        "gambero_onboarding",
        credit.memo,
      );
    }

    if (key === "onb.backup.01") {
      const { rows: moneyRows } = await client.query<{ money: string }>(
        `SELECT money::text FROM player_state WHERE account_id = $1`,
        [playerId],
      );
      moneyAfterCredit = Number(moneyRows[0]?.money ?? 0);
    }

    const nextSent = [...sent, key];
    await client.query(
      `UPDATE gambero_onboarding
       SET messages_sent = $2::jsonb, updated_at = now()
       WHERE account_id = $1`,
      [playerId, JSON.stringify(nextSent)],
    );
    await client.query("COMMIT");
    delivered = true;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  if (delivered && sendChat) {
    const messageVars =
      key === "onb.backup.01"
        ? {
            ...vars,
            backupNeed: gamberoBackupNeedLine(moneyAfterCredit ?? 0),
          }
        : vars;
    await deliverGamberoBody(playerId, gamberoMessage(key, messageVars));
  }
  return delivered;
}

/**
 * Anti-limbo: stuck on server step without a node and without enough money.
 * Tops up the shortfall once (ledger memo), without clawing prior gifts.
 */
async function ensureFirstServerAffordable(accountId: string): Promise<void> {
  const progress = await getProgress(accountId);
  if (!progress || progress.step !== "server") return;
  if (await hasServer(accountId)) return;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    const money = Number(rows[0]?.money ?? 0);
    if (money >= FIRST_SERVER_COST) {
      await client.query("ROLLBACK");
      return;
    }
    const { rows: prior } = await client.query<{ n: number }>(
      `SELECT COUNT(*)::int AS n FROM money_ledger
       WHERE account_id = $1
         AND kind = 'gambero_onboarding'
         AND memo = 'Gambero onboarding: first server top-up'`,
      [accountId],
    );
    if ((prior[0]?.n ?? 0) > 0) {
      await client.query("ROLLBACK");
      return;
    }
    const shortfall = FIRST_SERVER_COST - money;
    await applyMoneyDelta(
      client,
      accountId,
      shortfall,
      "gambero_onboarding",
      "Gambero onboarding: first server top-up",
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/**
 * True when the player currently holds any job: a public NPC listing
 * (`player_state.active_job_id`) or player-company employment
 * (`company_employees`, including founder). Joining a player company
 * clears the NPC job, so the tutorial work step must accept either.
 */
async function hasActiveJob(accountId: string): Promise<boolean> {
  const { rows } = await pool.query(
    `SELECT 1
     FROM player_state ps
     WHERE ps.account_id = $1
       AND (
         ps.active_job_id IS NOT NULL
         OR EXISTS (
           SELECT 1 FROM company_employees ce
           WHERE ce.account_id = $1
         )
       )
     LIMIT 1`,
    [accountId],
  );
  return rows.length > 0;
}

async function hasH4ckInstalled(accountId: string): Promise<boolean> {
  const { rows } = await pool.query(
    `SELECT 1 FROM installed_apps WHERE account_id = $1 AND app_id = 'h4ck'`,
    [accountId],
  );
  return rows.length > 0;
}

async function hasBigBlackMarketInstalled(accountId: string): Promise<boolean> {
  const { rows } = await pool.query(
    `SELECT 1 FROM installed_apps
     WHERE account_id = $1 AND app_id = 'bigblackmarket'`,
    [accountId],
  );
  return rows.length > 0;
}

/**
 * Mid-onboarding / completed players who already passed Steal before the
 * BigBlackMarket step existed still get the keyed market nudge once.
 * Does not force them back onto the market step.
 */
async function deliverMarketCatchUp(accountId: string): Promise<void> {
  const progress = await getProgress(accountId);
  if (!progress) return;
  if (
    progress.step === "work" ||
    progress.step === "server" ||
    progress.step === "hack_app"
  ) {
    return;
  }
  if (progress.step === "steal") {
    if (
      !(await hasSucceededHack(
        accountId,
        "steal_data",
        GAMBERO_STEAL_TARGET_ID,
      ))
    ) {
      return;
    }
  }
  await deliverMessage(accountId, "onb.market.01");
}

async function hasSucceededHack(
  accountId: string,
  hackType: "steal_data" | "scam",
  targetId?: string,
): Promise<boolean> {
  const params: unknown[] = [accountId, hackType];
  let targetClause = "";
  if (targetId) {
    params.push(targetId);
    targetClause = `AND target_id = $${params.length}`;
  }
  const { rows } = await pool.query(
    `SELECT 1 FROM hack_jobs
     WHERE attacker_id = $1
       AND hack_type = $2
       AND status = 'succeeded'
       ${targetClause}
     LIMIT 1`,
    params,
  );
  return rows.length > 0;
}

/**
 * True when a succeeded hack finished after `since` (used for the final tutorial
 * job, so the earlier tutorial Steal on the same target does not auto-complete it).
 */
async function hasSucceededHackSince(
  accountId: string,
  hackType: "steal_data" | "scam",
  targetId: string,
  since: Date,
): Promise<boolean> {
  const { rows } = await pool.query(
    `SELECT 1 FROM hack_jobs
     WHERE attacker_id = $1
       AND hack_type = $2
       AND target_id = $3
       AND status = 'succeeded'
       AND completed_at > $4
     LIMIT 1`,
    [accountId, hackType, targetId, since],
  );
  return rows.length > 0;
}

async function hasServer(accountId: string): Promise<boolean> {
  const { rows } = await pool.query<{ has_server: boolean }>(
    `SELECT has_server FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  return Boolean(rows[0]?.has_server);
}

async function hasBackup(accountId: string): Promise<boolean> {
  const { rows } = await pool.query(
    `SELECT 1 FROM data_backups WHERE account_id = $1 LIMIT 1`,
    [accountId],
  );
  return rows.length > 0;
}

/**
 * Idempotent: start onboarding after nick claim / me refresh.
 * Does not reset progress on later logins.
 */
export async function ensureOnboardingStarted(
  accountId: string,
): Promise<GamberoOnboardingStatus | null> {
  if (isGamberoAccount(accountId)) return null;
  await ensureGamberoSeeded();

  // Player must have a UserFaces profile to receive chat
  const { rows: profile } = await pool.query(
    `SELECT 1 FROM userfaces_profiles WHERE account_id = $1`,
    [accountId],
  );
  if (profile.length === 0) return null;

  let progress = await getProgress(accountId);
  if (!progress) {
    const { rows } = await pool.query<ProgressRow>(
      `INSERT INTO gambero_onboarding (account_id, step)
       VALUES ($1, 'work')
       ON CONFLICT (account_id) DO NOTHING
       RETURNING account_id, step, messages_sent, mission_target_id,
                 started_at, updated_at, completed_at`,
      [accountId],
    );
    progress = rows[0] ?? (await getProgress(accountId));
  }
  if (!progress) return null;

  await withAdvanceLock(accountId, async () => {
    await deliverMessage(accountId, "onb.work.01");
  });
  await catchUpProgress(accountId);
  const latest = await getProgress(accountId);
  return latest ? toStatus(latest) : null;
}

async function withAdvanceLock(
  accountId: string,
  fn: () => Promise<void>,
): Promise<void> {
  if (advancing.has(accountId)) return;
  advancing.add(accountId);
  try {
    await fn();
  } finally {
    advancing.delete(accountId);
  }
}

/**
 * Reconcile step with world state (job/install/hacks already done).
 * One chat message per advance: congrats + next task in the next step's .01.
 */
async function catchUpProgress(accountId: string): Promise<void> {
  await withAdvanceLock(accountId, async () => {
    let guard = 0;
    while (guard++ < 16) {
      const progress = await getProgress(accountId);
      if (!progress) return;

      // Existing players past Steal (incl. done) get BigBlackMarket nudge once.
      if (
        progress.step !== "work" &&
        progress.step !== "server" &&
        progress.step !== "hack_app"
      ) {
        await deliverMarketCatchUp(accountId);
      }

      const sent = asMessageKeys(progress.messages_sent);

      // Players who finished before the final tutorial job still see it once.
      if (progress.step === "done" && !sent.includes("onb.final.02")) {
        await setProgress(accountId, {
          step: "final_mission",
          missionTargetId: GAMBERO_STEAL_TARGET_ID,
          completed: false,
        });
        continue;
      }

      if (progress.step === "done") {
        await ensureMissionsUnlocked(accountId);
        await deliverMessage(accountId, "onb.missions.01");
        return;
      }

      if (progress.step === "work") {
        if (!(await hasActiveJob(accountId))) return;
        // Mark legacy congrats key without a second chat bubble.
        await deliverMessage(accountId, "onb.work.02", undefined, {
          chat: false,
        });
        await deliverMessage(accountId, "onb.server.01");
        await setProgress(accountId, { step: "server" });
        continue;
      }

      if (progress.step === "server") {
        await ensureFirstServerAffordable(accountId);
        if (!(await hasServer(accountId))) return;
        await deliverMessage(accountId, "onb.server.02", undefined, {
          chat: false,
        });
        await deliverMessage(accountId, "onb.hack_app.01");
        await setProgress(accountId, { step: "hack_app" });
        continue;
      }

      if (progress.step === "hack_app") {
        if (!(await hasH4ckInstalled(accountId))) return;
        await deliverMessage(accountId, "onb.hack_app.02", undefined, {
          chat: false,
        });
        await deliverMessage(accountId, "onb.steal.01");
        await setProgress(accountId, { step: "steal" });
        continue;
      }

      if (progress.step === "steal") {
        if (
          !(await hasSucceededHack(
            accountId,
            "steal_data",
            GAMBERO_STEAL_TARGET_ID,
          ))
        ) {
          return;
        }
        await deliverMessage(accountId, "onb.steal.02", undefined, {
          chat: false,
        });
        await deliverMessage(accountId, "onb.market.01");
        await setProgress(accountId, { step: "market" });
        continue;
      }

      if (progress.step === "market") {
        if (!(await hasBigBlackMarketInstalled(accountId))) return;
        await deliverMessage(accountId, "onb.market.02", undefined, {
          chat: false,
        });
        await deliverMessage(accountId, "onb.scam.01");
        await setProgress(accountId, { step: "scam" });
        continue;
      }

      if (progress.step === "scam") {
        if (
          !(await hasSucceededHack(accountId, "scam", GAMBERO_STEAL_TARGET_ID))
        ) {
          return;
        }
        await deliverMessage(accountId, "onb.scam.02", undefined, {
          chat: false,
        });
        await deliverMessage(accountId, "onb.backup.01");
        await setProgress(accountId, {
          step: "backup",
          missionTargetId: null,
        });
        continue;
      }

      // Legacy gate: CivicNet Domo was mandatory; skip without requiring that steal.
      if (progress.step === "mission") {
        await deliverMessage(accountId, "onb.mission.02", undefined, {
          chat: false,
        });
        await deliverMessage(accountId, "onb.backup.01");
        await setProgress(accountId, {
          step: "backup",
          missionTargetId: null,
        });
        continue;
      }

      if (progress.step === "backup") {
        if (!(await hasBackup(accountId))) return;
        await deliverMessage(accountId, "onb.backup.02", undefined, {
          chat: false,
        });
        await deliverMessage(accountId, "onb.police.01", undefined, {
          chat: false,
        });
        await deliverMessage(accountId, "onb.police.02", undefined, {
          chat: false,
        });
        await setProgress(accountId, {
          step: "final_mission",
          missionTargetId: GAMBERO_STEAL_TARGET_ID,
        });
        continue;
      }

      if (progress.step === "police") {
        await deliverMessage(accountId, "onb.police.01", undefined, {
          chat: false,
        });
        await deliverMessage(accountId, "onb.police.02", undefined, {
          chat: false,
        });
        await setProgress(accountId, {
          step: "final_mission",
          missionTargetId: GAMBERO_STEAL_TARGET_ID,
        });
        continue;
      }

      if (progress.step === "final_mission") {
        if (!sent.includes("onb.final.01")) {
          await deliverMessage(accountId, "onb.final.01");
          // Refresh updated_at so the sample Steal must finish after this offer.
          await setProgress(accountId, {
            step: "final_mission",
            missionTargetId: GAMBERO_STEAL_TARGET_ID,
          });
          return;
        }
        const offeredAt = progress.updated_at;
        if (
          !(await hasSucceededHackSince(
            accountId,
            "steal_data",
            GAMBERO_STEAL_TARGET_ID,
            offeredAt,
          ))
        ) {
          return;
        }
        await deliverMessage(accountId, "onb.final.02");
        await setProgress(accountId, {
          step: "done",
          missionTargetId: null,
          completed: true,
        });
        await ensureMissionsUnlocked(accountId);
        await deliverMessage(accountId, "onb.missions.01");
        return;
      }

      return;
    }
  });
}

/** Fire-and-forget wrappers used by route/economy hooks */
export function hookOnboardingSafe(
  label: string,
  accountId: string,
  run: () => Promise<void>,
): void {
  void (async () => {
    try {
      await run();
    } catch (err) {
      console.warn(`[gambero] ${label} failed for ${accountId}`, err);
    }
  })();
}

export async function onPlayerNickReady(accountId: string): Promise<void> {
  await ensureOnboardingStarted(accountId);
}

export async function onJobTaken(accountId: string): Promise<void> {
  await ensureOnboardingStarted(accountId);
  await catchUpProgress(accountId);
}

export async function onAppInstalled(
  accountId: string,
  appId: string,
): Promise<void> {
  if (appId === "mail") {
    const { markMailMissionInstalled } = await import("./mailMission.js");
    await markMailMissionInstalled(accountId);
    return;
  }
  if (
    appId !== "h4ck" &&
    appId !== "serverhub" &&
    appId !== "workworkwork" &&
    appId !== "bigblackmarket"
  ) {
    return;
  }
  await ensureOnboardingStarted(accountId);
  await catchUpProgress(accountId);
}

export async function onHackFinished(
  accountId: string,
  job: HackJobView,
): Promise<void> {
  if (job.status !== "succeeded") return;
  await ensureOnboardingStarted(accountId);
  await catchUpProgress(accountId);
  await onDailyHackFinished(accountId, job);
  hookMissionsSafe("hack-finished", accountId, () =>
    onMissionHackFinished(accountId, job),
  );
}

export async function onServerPurchased(accountId: string): Promise<void> {
  await ensureOnboardingStarted(accountId);
  await catchUpProgress(accountId);
}

export async function onBackupCreated(accountId: string): Promise<void> {
  await ensureOnboardingStarted(accountId);
  await catchUpProgress(accountId);
}

export {
  ensureDailyJob,
  getActiveDailyJob,
  getActiveDailyTargetId,
} from "./daily.js";
