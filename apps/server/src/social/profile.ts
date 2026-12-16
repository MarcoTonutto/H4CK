import {
  isPlayerAvatarGalleryId,
  sanitizeProfileBio,
  USERFACES_BIO_MAX,
  USERFACES_NICK_INVALID_MESSAGE,
  USERFACES_NICK_MAX,
  USERFACES_NICK_MIN,
  USERFACES_NICK_PATTERN,
  isPlayerBotNick,
  type UserFacesMeResponse,
  type UserFacesProfile,
  resolvePlayerAvatarUrl,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";
import { SocialError } from "./errors.js";
import { isGamberoNick } from "../gambero/service.js";
import { listBlockedNicks, listMutedNicks } from "./relationLists.js";
import { PUBLIC_PLAYER_ACCOUNT_SQL } from "./publicPlayers.js";

interface ProfileRow {
  account_id: string;
  nick: string;
  bio: string;
  avatar_id: string | null;
  fame: string | number;
  created_at: Date;
  updated_at: Date;
}

function toProfile(row: ProfileRow): UserFacesProfile {
  const avatarId = row.avatar_id ?? null;
  return {
    accountId: row.account_id,
    nick: row.nick,
    bio: row.bio,
    fame: Number(row.fame),
    avatarId,
    avatarUrl: resolvePlayerAvatarUrl(row.nick, avatarId),
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

const PROFILE_SELECT = `SELECT p.account_id, p.nick, p.bio, p.avatar_id, p.created_at, p.updated_at,
            COALESCE(ps.fame, 0) AS fame
     FROM userfaces_profiles p
     LEFT JOIN player_state ps ON ps.account_id = p.account_id`;

const PUBLIC_PROFILE_SELECT = `SELECT p.account_id, p.nick, p.bio, p.avatar_id, p.created_at, p.updated_at,
            COALESCE(ps.fame, 0) AS fame
     FROM userfaces_profiles p
     JOIN accounts a ON a.id = p.account_id
       AND ${PUBLIC_PLAYER_ACCOUNT_SQL}
     LEFT JOIN player_state ps ON ps.account_id = p.account_id`;

export function normalizeNick(raw: string): string {
  return raw.trim();
}

export function validateNick(nick: string): string {
  const value = normalizeNick(nick);
  if (
    value.length < USERFACES_NICK_MIN ||
    value.length > USERFACES_NICK_MAX ||
    !USERFACES_NICK_PATTERN.test(value)
  ) {
    throw new SocialError(USERFACES_NICK_INVALID_MESSAGE, 400, "INVALID_NICK");
  }
  if (
    isGamberoNick(value) ||
    /^deleted\d*$/i.test(value) ||
    isPlayerBotNick(value) ||
    /-bot$/i.test(value)
  ) {
    throw new SocialError("Nick already taken", 409, "NICK_TAKEN");
  }
  return value;
}

/** Labeled bot public name: same length as a normal name, suffix `-bot` required. */
export function validatePlayerBotNick(nick: string): string {
  const value = normalizeNick(nick);
  if (!isPlayerBotNick(value)) {
    throw new SocialError(
      `Bot public name must be ${USERFACES_NICK_MIN} to ${USERFACES_NICK_MAX} characters, letters, numbers, or underscore, and end with -bot.`,
      400,
      "INVALID_NICK",
    );
  }
  if (isGamberoNick(value) || /^deleted\d*$/i.test(value)) {
    throw new SocialError("Nick already taken", 409, "NICK_TAKEN");
  }
  return value;
}

export function validateBio(bio: string | undefined): string {
  const value = sanitizeProfileBio(bio);
  if (value.length > USERFACES_BIO_MAX) {
    throw new SocialError(
      `Bio max ${USERFACES_BIO_MAX} characters`,
      400,
      "INVALID_BIO",
    );
  }
  return value;
}

export function validateAvatarId(
  avatarId: string | null | undefined,
): string | null | undefined {
  if (avatarId === undefined) return undefined;
  if (avatarId === null || avatarId === "") return null;
  if (!isPlayerAvatarGalleryId(avatarId)) {
    throw new SocialError("Unknown avatar", 400, "INVALID_AVATAR");
  }
  return avatarId;
}

export async function getProfileByAccountId(
  accountId: string,
): Promise<UserFacesProfile | null> {
  const { rows } = await pool.query<ProfileRow>(
    `${PROFILE_SELECT}
     WHERE p.account_id = $1`,
    [accountId],
  );
  return rows[0] ? toProfile(rows[0]) : null;
}

export async function getProfileByNick(
  nick: string,
): Promise<UserFacesProfile | null> {
  const { rows } = await pool.query<ProfileRow>(
    `${PUBLIC_PROFILE_SELECT}
     WHERE p.nick_lower = lower($1)`,
    [normalizeNick(nick)],
  );
  return rows[0] ? toProfile(rows[0]) : null;
}

export async function requireProfileByNick(
  nick: string,
): Promise<UserFacesProfile> {
  const profile = await getProfileByNick(nick);
  if (!profile) {
    throw new SocialError("Player not found", 404, "NICK_NOT_FOUND");
  }
  return profile;
}

/**
 * Insert or update a UserFaces profile inside an open transaction.
 * Used by first-run register so account + profile commit together.
 */
export async function upsertProfileWithClient(
  client: PoolClient,
  accountId: string,
  nickRaw: string,
  bioRaw?: string,
  avatarIdRaw?: string | null,
): Promise<{ nick: string; bio: string; avatarId: string | null }> {
  const nick = validateNick(nickRaw);
  const bio = validateBio(bioRaw);
  const avatarId = validateAvatarId(avatarIdRaw);
  const nickLower = nick.toLowerCase();
  const resolvedAvatar = avatarId === undefined ? null : avatarId;

  try {
    if (avatarId === undefined) {
      await client.query(
        `INSERT INTO userfaces_profiles (account_id, nick, nick_lower, bio)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (account_id) DO UPDATE
           SET nick = EXCLUDED.nick,
               nick_lower = EXCLUDED.nick_lower,
               bio = EXCLUDED.bio,
               updated_at = now()`,
        [accountId, nick, nickLower, bio],
      );
    } else {
      await client.query(
        `INSERT INTO userfaces_profiles (account_id, nick, nick_lower, bio, avatar_id)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (account_id) DO UPDATE
           SET nick = EXCLUDED.nick,
               nick_lower = EXCLUDED.nick_lower,
               bio = EXCLUDED.bio,
               avatar_id = EXCLUDED.avatar_id,
               updated_at = now()`,
        [accountId, nick, nickLower, bio, avatarId],
      );
    }
    return { nick, bio, avatarId: resolvedAvatar };
  } catch (err: unknown) {
    const code =
      err && typeof err === "object" && "code" in err
        ? String((err as { code: string }).code)
        : "";
    if (code === "23505") {
      throw new SocialError("Nick already taken", 409, "NICK_TAKEN");
    }
    if (err instanceof SocialError) throw err;
    throw err;
  }
}

export async function upsertMyProfile(
  accountId: string,
  nickRaw: string,
  bioRaw?: string,
  avatarIdRaw?: string | null,
): Promise<UserFacesProfile> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await upsertProfileWithClient(
      client,
      accountId,
      nickRaw,
      bioRaw,
      avatarIdRaw,
    );
    // Marks first-access profile setup complete (idempotent for later edits).
    await client.query(
      `UPDATE accounts
       SET os_first_install_completed_at = COALESCE(os_first_install_completed_at, now()),
           updated_at = now()
       WHERE id = $1`,
      [accountId],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  const full = await getProfileByAccountId(accountId);
  if (!full) {
    throw new SocialError("Failed to load profile", 500, "PROFILE_LOAD");
  }
  return full;
}

export async function getMeStatus(
  accountId: string,
): Promise<UserFacesMeResponse> {
  const [profile, mutedNicks, blockedNicks] = await Promise.all([
    getProfileByAccountId(accountId),
    listMutedNicks(accountId),
    listBlockedNicks(accountId),
  ]);
  return {
    profile,
    mutedNicks,
    blockedNicks,
    feedAvailable: false,
  };
}

export async function searchProfiles(
  query: string,
  limit = 10,
): Promise<Array<Pick<UserFacesProfile, "nick" | "bio" | "fame">>> {
  const q = normalizeNick(query);
  if (q.length < 1) return [];
  const { rows } = await pool.query<{
    nick: string;
    bio: string;
    fame: string | number;
  }>(
    `SELECT p.nick, p.bio, COALESCE(ps.fame, 0) AS fame
     FROM userfaces_profiles p
     JOIN accounts a ON a.id = p.account_id
       AND ${PUBLIC_PLAYER_ACCOUNT_SQL}
     LEFT JOIN player_state ps ON ps.account_id = p.account_id
     WHERE p.nick_lower LIKE '%' || lower($1) || '%'
     ORDER BY p.nick_lower
     LIMIT $2`,
    [q, Math.min(Math.max(limit, 1), 20)],
  );
  return rows.map((row) => ({
    nick: row.nick,
    bio: row.bio,
    fame: Number(row.fame),
  }));
}
