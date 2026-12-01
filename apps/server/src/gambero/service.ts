import {
  GAMBERO_ACCOUNT_ID,
  GAMBERO_MESSAGE_KEYS,
  GAMBERO_MISSION_TARGET_ID,
  GAMBERO_NICK,
  GAMBERO_STEAL_TARGET_ID,
  type GamberoMessageKey,
  type GamberoOnboardingStatus,
  type GamberoOnboardingStep,
  type HackJobView,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { notifyChatMessage } from "../notifications/service.js";
import { sendToAccount } from "../realtime/hub.js";
import { gamberoMessage } from "./copy.js";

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

function asMessageKeys(raw: unknown): GamberoMessageKey[] {
  if (!Array.isArray(raw)) return [];
  const allowed = new Set<string>(GAMBERO_MESSAGE_KEYS);
  return raw.filter((k): k is GamberoMessageKey => typeof k === "string" && allowed.has(k));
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

export async function ensureGamberoSeeded(): Promise<void> {
  await pool.query(
    `INSERT INTO accounts (id, email, password_hash)
     VALUES ($1, 'gambero@system.h4ck.local',
       '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy')
     ON CONFLICT (id) DO NOTHING`,
    [GAMBERO_ACCOUNT_ID],
  );
  await pool.query(
    `INSERT INTO player_state (account_id) VALUES ($1) ON CONFLICT DO NOTHING`,
    [GAMBERO_ACCOUNT_ID],
  );
  await pool.query(
    `INSERT INTO userfaces_profiles (account_id, nick, nick_lower, bio)
     VALUES ($1, $2, lower($2), 'Don’t ask. Or do. I won’t answer.')
     ON CONFLICT (account_id) DO NOTHING`,
    [GAMBERO_ACCOUNT_ID, GAMBERO_NICK],
  );
}

async function getProgress(
  accountId: string,
): Promise<ProgressRow | null> {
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
  return row ? toStatus(row) : null;
}

/** Mission target is active only while awaiting Steal on the assigned target. */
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
  if (!row || row.step !== "mission") return null;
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
  if (patch.completed) {
    fields.push(`completed_at = COALESCE(completed_at, now())`);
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

async function findOrCreateDm(playerId: string): Promise<string> {
  const { rows: existing } = await pool.query<{ id: string }>(
    `SELECT c.id
     FROM chat_conversations c
     JOIN chat_participants p1 ON p1.conversation_id = c.id AND p1.account_id = $1
     JOIN chat_participants p2 ON p2.conversation_id = c.id AND p2.account_id = $2
     LIMIT 1`,
    [playerId, GAMBERO_ACCOUNT_ID],
  );
  if (existing[0]) return existing[0].id;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO chat_conversations DEFAULT VALUES RETURNING id`,
    );
    const conversationId = rows[0]!.id;
    await client.query(
      `INSERT INTO chat_participants (conversation_id, account_id)
       VALUES ($1, $2), ($1, $3)`,
      [conversationId, playerId, GAMBERO_ACCOUNT_ID],
    );
    await client.query("COMMIT");
    return conversationId;
  } catch (err) {
    await client.query("ROLLBACK");
    // Race: another writer may have created the DM
    const again = await pool.query<{ id: string }>(
      `SELECT c.id
       FROM chat_conversations c
       JOIN chat_participants p1 ON p1.conversation_id = c.id AND p1.account_id = $1
       JOIN chat_participants p2 ON p2.conversation_id = c.id AND p2.account_id = $2
       LIMIT 1`,
      [playerId, GAMBERO_ACCOUNT_ID],
    );
    if (again.rows[0]) return again.rows[0].id;
    throw err;
  } finally {
    client.release();
  }
}

async function deliverMessage(
  playerId: string,
  key: GamberoMessageKey,
  vars?: { target?: string },
): Promise<boolean> {
  const progress = await getProgress(playerId);
  if (!progress) return false;
  const sent = asMessageKeys(progress.messages_sent);
  if (sent.includes(key)) return false;

  const body = gamberoMessage(key, vars);
  const conversationId = await findOrCreateDm(playerId);

  const { rows } = await pool.query<{
    id: string;
    conversation_id: string;
    sender_id: string;
    body: string;
    created_at: Date;
  }>(
    `INSERT INTO chat_messages (conversation_id, sender_id, body)
     VALUES ($1, $2, $3)
     RETURNING id, conversation_id, sender_id, body, created_at`,
    [conversationId, GAMBERO_ACCOUNT_ID, body],
  );
  const row = rows[0]!;
  const message = {
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
    senderNick: GAMBERO_NICK,
    body: row.body,
    createdAt: row.created_at.toISOString(),
  };

  sendToAccount(playerId, { type: "chat.message", message });
  try {
    await notifyChatMessage(playerId, {
      conversationId,
      senderNick: GAMBERO_NICK,
      body,
      messageId: message.id,
    });
  } catch {
    /* notification must not block onboarding */
  }

  await setProgress(playerId, { messagesSent: [...sent, key] });
  return true;
}

async function hasActiveJob(accountId: string): Promise<boolean> {
  const { rows } = await pool.query<{ active_job_id: string | null }>(
    `SELECT active_job_id FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  return Boolean(rows[0]?.active_job_id);
}

async function hasH4ckInstalled(accountId: string): Promise<boolean> {
  const { rows } = await pool.query(
    `SELECT 1 FROM installed_apps WHERE account_id = $1 AND app_id = 'h4ck'`,
    [accountId],
  );
  return rows.length > 0;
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

  await deliverMessage(accountId, "onb.work.01");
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

/** Reconcile step with world state (job/install/hacks already done). */
async function catchUpProgress(accountId: string): Promise<void> {
  await withAdvanceLock(accountId, async () => {
    let guard = 0;
    while (guard++ < 12) {
      const progress = await getProgress(accountId);
      if (!progress || progress.step === "done") return;

      if (progress.step === "work") {
        if (!(await hasActiveJob(accountId))) return;
        await deliverMessage(accountId, "onb.work.02");
        await deliverMessage(accountId, "onb.hack_app.01");
        await setProgress(accountId, { step: "hack_app" });
        continue;
      }

      if (progress.step === "hack_app") {
        if (!(await hasH4ckInstalled(accountId))) return;
        await deliverMessage(accountId, "onb.hack_app.02");
        await deliverMessage(accountId, "onb.steal.01");
        await setProgress(accountId, { step: "steal" });
        continue;
      }

      if (progress.step === "steal") {
        if (!(await hasSucceededHack(accountId, "steal_data", GAMBERO_STEAL_TARGET_ID))) {
          return;
        }
        await deliverMessage(accountId, "onb.steal.02");
        await deliverMessage(accountId, "onb.scam.01");
        await setProgress(accountId, { step: "scam" });
        continue;
      }

      if (progress.step === "scam") {
        if (!(await hasSucceededHack(accountId, "scam", GAMBERO_STEAL_TARGET_ID))) {
          return;
        }
        await deliverMessage(accountId, "onb.scam.02");
        await deliverMessage(accountId, "onb.mission.01");
        await setProgress(accountId, {
          step: "mission",
          missionTargetId: GAMBERO_MISSION_TARGET_ID,
        });
        continue;
      }

      if (progress.step === "mission") {
        const target = progress.mission_target_id ?? GAMBERO_MISSION_TARGET_ID;
        if (!(await hasSucceededHack(accountId, "steal_data", target))) {
          return;
        }
        await deliverMessage(accountId, "onb.mission.02");
        await deliverMessage(accountId, "onb.server.01");
        await setProgress(accountId, { step: "server" });
        continue;
      }

      if (progress.step === "server") {
        if (!(await hasServer(accountId))) return;
        await deliverMessage(accountId, "onb.server.02");
        await deliverMessage(accountId, "onb.backup.01");
        await setProgress(accountId, { step: "backup" });
        continue;
      }

      if (progress.step === "backup") {
        if (!(await hasBackup(accountId))) return;
        await deliverMessage(accountId, "onb.backup.02");
        await deliverMessage(accountId, "onb.police.01");
        await deliverMessage(accountId, "onb.police.02");
        await setProgress(accountId, { step: "done", completed: true });
        return;
      }

      if (progress.step === "police") {
        await deliverMessage(accountId, "onb.police.01");
        await deliverMessage(accountId, "onb.police.02");
        await setProgress(accountId, { step: "done", completed: true });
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
  if (appId !== "h4ck") return;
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
}

export async function onServerPurchased(accountId: string): Promise<void> {
  await ensureOnboardingStarted(accountId);
  await catchUpProgress(accountId);
}

export async function onBackupCreated(accountId: string): Promise<void> {
  await ensureOnboardingStarted(accountId);
  await catchUpProgress(accountId);
}
