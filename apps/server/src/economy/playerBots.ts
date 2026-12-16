/**
 * Create and toggle the five labeled player bots.
 * Public UserFaces names are created ending in `-bot`; Admin may rename
 * without it.
 * The is_bot flag is admin-only and stays the bot label.
 */
import { randomBytes } from "node:crypto";
import {
  LEGAL_PRIVACY_VERSION,
  LEGAL_TERMS_VERSION,
  PLAYER_AVATAR_GALLERY,
  PLAYER_BOT_NICKS,
  PLAYER_BOT_NICK_SUFFIX,
} from "@h4ck/shared";
import { hashPassword } from "../auth/crypto.js";
import { pool } from "../db/pool.js";
import { ensurePreinstalledApps } from "./store.js";
import {
  ensureOnboardingStarted,
  onPlayerNickReady,
} from "../gambero/service.js";
import { validatePlayerBotNick } from "../social/profile.js";
import { cliRenameNick } from "./admin.js";

export interface PlayerBotStatusRow {
  accountId: string;
  nick: string;
  enabled: boolean;
  created: boolean;
}

function botEmail(nick: string): string {
  return `${nick.toLowerCase()}@player-bots.invalid`;
}

function avatarForIndex(index: number): string {
  const entry = PLAYER_AVATAR_GALLERY[index % PLAYER_AVATAR_GALLERY.length];
  return entry?.id ?? "classic-01";
}

async function writeCliAudit(
  action: "ensure_player_bots" | "enable_player_bot" | "disable_player_bot",
  detail: Record<string, unknown>,
): Promise<void> {
  await pool.query(
    `INSERT INTO admin_audit_log (
       actor_account_id, actor_label, action,
       target_account_id, target_nick, detail
     ) VALUES (NULL, 'cli', $1, NULL, NULL, $2::jsonb)`,
    [action, JSON.stringify(detail)],
  );
}

async function findBotByNick(nick: string): Promise<{
  accountId: string;
  isBot: boolean;
} | null> {
  const { rows } = await pool.query<{ account_id: string; is_bot: boolean }>(
    `SELECT p.account_id, a.is_bot
     FROM userfaces_profiles p
     JOIN accounts a ON a.id = p.account_id
     WHERE p.nick_lower = lower($1)`,
    [nick],
  );
  const row = rows[0];
  if (!row) return null;
  return { accountId: row.account_id, isBot: row.is_bot };
}

/** Official bots keep a stable mailbox even after Admin changes the public name. */
async function findBotByOfficialEmail(officialNick: string): Promise<{
  accountId: string;
  isBot: boolean;
} | null> {
  const { rows } = await pool.query<{ id: string; is_bot: boolean }>(
    `SELECT id, is_bot FROM accounts WHERE email = $1`,
    [botEmail(officialNick)],
  );
  const row = rows[0];
  if (!row) return null;
  return { accountId: row.id, isBot: row.is_bot };
}

async function findExistingLabeledBot(officialNick: string): Promise<{
  accountId: string;
  isBot: boolean;
} | null> {
  return (
    (await findBotByOfficialEmail(officialNick)) ??
    (await findBotByNick(officialNick))
  );
}

async function createLabeledBot(
  nickRaw: string,
  avatarId: string,
): Promise<string> {
  const nick = validatePlayerBotNick(nickRaw);
  const existing = await findExistingLabeledBot(nick);
  if (existing) {
    if (!existing.isBot) {
      throw new Error(`Nick ${nick} is already used by a non-bot account`);
    }
    return existing.accountId;
  }

  const passwordHash = await hashPassword(randomBytes(24).toString("base64url"));
  const client = await pool.connect();
  let accountId = "";
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO accounts (
         email, password_hash, is_npc, is_bot,
         terms_accepted_at, terms_version, privacy_version,
         os_first_install_completed_at, alpha_welcome_dismissed_at
       )
       VALUES ($1, $2, FALSE, TRUE, now(), $3, $4, now(), now())
       RETURNING id`,
      [botEmail(nick), passwordHash, LEGAL_TERMS_VERSION, LEGAL_PRIVACY_VERSION],
    );
    accountId = rows[0]?.id ?? "";
    if (!accountId) {
      throw new Error(`Failed to create bot ${nick}`);
    }
    await client.query(
      `INSERT INTO player_state (account_id) VALUES ($1)
       ON CONFLICT DO NOTHING`,
      [accountId],
    );
    await client.query(
      `INSERT INTO userfaces_profiles (account_id, nick, nick_lower, bio, avatar_id)
       VALUES ($1, $2, lower($2), '', $3)`,
      [accountId, nick, avatarId],
    );
    await client.query(
      `INSERT INTO player_bots (account_id, enabled)
       VALUES ($1, TRUE)
       ON CONFLICT (account_id) DO NOTHING`,
      [accountId],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  await ensurePreinstalledApps(accountId);
  await onPlayerNickReady(accountId);
  await ensureOnboardingStarted(accountId);
  return accountId;
}

/** Idempotent: create the official five labeled bots if missing. */
export async function ensurePlayerBots(): Promise<PlayerBotStatusRow[]> {
  const out: PlayerBotStatusRow[] = [];
  for (let i = 0; i < PLAYER_BOT_NICKS.length; i++) {
    const nick = PLAYER_BOT_NICKS[i]!;
    const before = await findExistingLabeledBot(nick);
    const accountId = await createLabeledBot(nick, avatarForIndex(i));
    await pool.query(
      `UPDATE accounts SET is_bot = TRUE, updated_at = now() WHERE id = $1`,
      [accountId],
    );
    await pool.query(
      `INSERT INTO player_bots (account_id, enabled)
       VALUES ($1, TRUE)
       ON CONFLICT (account_id) DO NOTHING`,
      [accountId],
    );
    const { rows } = await pool.query<{ enabled: boolean; nick: string }>(
      `SELECT b.enabled, p.nick
       FROM player_bots b
       JOIN userfaces_profiles p ON p.account_id = b.account_id
       WHERE b.account_id = $1`,
      [accountId],
    );
    out.push({
      accountId,
      nick: rows[0]?.nick ?? nick,
      enabled: rows[0]?.enabled ?? true,
      created: before == null,
    });
  }
  await writeCliAudit("ensure_player_bots", {
    nicks: out.map((row) => row.nick),
  });
  return out;
}

export interface PlayerBotRenameRow {
  officialNick: string;
  previousNick: string | null;
  nick: string | null;
  /** Set when the bot was left unchanged. */
  skipped: string | null;
}

/**
 * Drop the `-bot` suffix from the official roster's public names.
 * Accounts stay labeled bots; names already without the suffix are left as is.
 */
export async function stripPlayerBotSuffixes(): Promise<PlayerBotRenameRow[]> {
  const out: PlayerBotRenameRow[] = [];
  for (const officialNick of PLAYER_BOT_NICKS) {
    const bot = await findExistingLabeledBot(officialNick);
    if (!bot || !bot.isBot) {
      out.push({
        officialNick,
        previousNick: null,
        nick: null,
        skipped: "labeled bot not found",
      });
      continue;
    }
    const { rows } = await pool.query<{ nick: string }>(
      `SELECT nick FROM userfaces_profiles WHERE account_id = $1`,
      [bot.accountId],
    );
    const current = rows[0]?.nick ?? null;
    if (
      !current ||
      !current.toLowerCase().endsWith(PLAYER_BOT_NICK_SUFFIX)
    ) {
      out.push({
        officialNick,
        previousNick: current,
        nick: current,
        skipped: "no -bot suffix",
      });
      continue;
    }
    const target = current.slice(0, -PLAYER_BOT_NICK_SUFFIX.length);
    try {
      const renamed = await cliRenameNick(bot.accountId, target);
      out.push({
        officialNick,
        previousNick: current,
        nick: renamed.nick,
        skipped: null,
      });
    } catch (err) {
      out.push({
        officialNick,
        previousNick: current,
        nick: current,
        skipped: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return out;
}

export async function setPlayerBotsEnabled(
  enabled: boolean,
): Promise<PlayerBotStatusRow[]> {
  await pool.query(
    `UPDATE player_bots b
     SET enabled = $1, updated_at = now()
     FROM accounts a
     WHERE a.id = b.account_id
       AND a.is_bot = TRUE
       AND a.anonymized_at IS NULL`,
    [enabled],
  );
  await writeCliAudit(enabled ? "enable_player_bot" : "disable_player_bot", {
    enabled,
    scope: "all",
  });
  return listPlayerBots();
}

export async function setPlayerBotEnabledByAccount(
  accountId: string,
  enabled: boolean,
  actorAccountId: string,
): Promise<void> {
  const { rows } = await pool.query<{ is_bot: boolean; nick: string | null }>(
    `SELECT a.is_bot, p.nick
     FROM accounts a
     LEFT JOIN userfaces_profiles p ON p.account_id = a.id
     WHERE a.id = $1`,
    [accountId],
  );
  const row = rows[0];
  if (!row) {
    throw Object.assign(new Error("Player not found"), { statusCode: 404 });
  }
  if (!row.is_bot) {
    throw Object.assign(new Error("Account is not a labeled bot"), {
      statusCode: 400,
    });
  }
  await pool.query(
    `INSERT INTO player_bots (account_id, enabled)
     VALUES ($1, $2)
     ON CONFLICT (account_id) DO UPDATE
       SET enabled = EXCLUDED.enabled, updated_at = now()`,
    [accountId, enabled],
  );
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO admin_audit_log (
         actor_account_id, actor_label, action,
         target_account_id, target_nick, detail
       ) VALUES ($1, 'admin', $2, $3, $4, $5::jsonb)`,
      [
        actorAccountId,
        enabled ? "enable_player_bot" : "disable_player_bot",
        accountId,
        row.nick,
        JSON.stringify({ enabled }),
      ],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function listPlayerBots(): Promise<PlayerBotStatusRow[]> {
  const { rows } = await pool.query<{
    account_id: string;
    nick: string;
    enabled: boolean;
  }>(
    `SELECT a.id AS account_id, p.nick, COALESCE(b.enabled, FALSE) AS enabled
     FROM accounts a
     JOIN userfaces_profiles p ON p.account_id = a.id
     LEFT JOIN player_bots b ON b.account_id = a.id
     WHERE a.is_bot = TRUE
       AND a.anonymized_at IS NULL
     ORDER BY p.nick_lower`,
  );
  return rows.map((row) => ({
    accountId: row.account_id,
    nick: row.nick,
    enabled: row.enabled,
    created: false,
  }));
}
