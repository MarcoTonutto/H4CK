/**
 * UserFaces one-way friends + private attack-target lists.
 * Pattern matches mute/block: direct add, no request/accept.
 * Lists are owner-private (only the owning account can read them).
 */
import {
  findNpcPersonaById,
  findNpcPersonaByNick,
  npcAvatarUrl,
  resolvePlayerAvatarUrl,
  type ProfileSearchHit,
  type ProfileSubjectKind,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { SocialError } from "./errors.js";
import { getProfileByNick, normalizeNick } from "./profile.js";

export type PersonListKind = "friends" | "attack_targets";

interface ResolvedPerson {
  kind: ProfileSubjectKind;
  id: string;
  nick: string;
  bio: string;
  avatarUrl: string;
  fame: number | null;
}

async function resolvePersonByNick(nickRaw: string): Promise<ResolvedPerson> {
  const nick = normalizeNick(nickRaw);
  const npc = findNpcPersonaByNick(nick);
  if (npc) {
    return {
      kind: "npc",
      id: npc.id,
      nick: npc.nick,
      bio: npc.bio,
      avatarUrl: npcAvatarUrl(npc),
      fame: null,
    };
  }
  const profile = await getProfileByNick(nick);
  if (!profile) {
    throw new SocialError("Player not found", 404, "NICK_NOT_FOUND");
  }
  return {
    kind: "player",
    id: profile.accountId,
    nick: profile.nick,
    bio: profile.bio,
    avatarUrl: resolvePlayerAvatarUrl(profile.nick, profile.avatarId),
    fame: profile.fame,
  };
}

function tableFor(list: PersonListKind): string {
  return list === "friends" ? "userfaces_friends" : "userfaces_attack_targets";
}

export async function isOnPersonList(
  accountId: string,
  list: PersonListKind,
  kind: ProfileSubjectKind,
  subjectId: string,
): Promise<boolean> {
  const table = tableFor(list);
  const { rows } = await pool.query(
    `SELECT 1 FROM ${table}
     WHERE account_id = $1 AND subject_kind = $2 AND subject_id = $3`,
    [accountId, kind, subjectId],
  );
  return rows.length > 0;
}

export async function addToPersonList(
  accountId: string,
  list: PersonListKind,
  nick: string,
): Promise<ProfileSearchHit> {
  const person = await resolvePersonByNick(nick);
  if (person.kind === "player" && person.id === accountId) {
    throw new SocialError(
      list === "friends" ? "Cannot friend yourself" : "Cannot target yourself",
      400,
      list === "friends" ? "SELF_FRIEND" : "SELF_ATTACK_TARGET",
    );
  }
  const table = tableFor(list);
  await pool.query(
    `INSERT INTO ${table} (account_id, subject_kind, subject_id)
     VALUES ($1, $2, $3)
     ON CONFLICT DO NOTHING`,
    [accountId, person.kind, person.id],
  );
  return {
    kind: person.kind,
    id: person.id,
    nick: person.nick,
    bio: person.bio,
    avatarUrl: person.avatarUrl,
    fame: person.fame,
  };
}

export async function removeFromPersonList(
  accountId: string,
  list: PersonListKind,
  nick: string,
): Promise<void> {
  const person = await resolvePersonByNick(nick);
  const table = tableFor(list);
  await pool.query(
    `DELETE FROM ${table}
     WHERE account_id = $1 AND subject_kind = $2 AND subject_id = $3`,
    [accountId, person.kind, person.id],
  );
}

async function hydrateHit(
  kind: ProfileSubjectKind,
  subjectId: string,
): Promise<ProfileSearchHit | null> {
  if (kind === "npc") {
    const npc = findNpcPersonaById(subjectId);
    if (!npc) return null;
    return {
      kind: "npc",
      id: npc.id,
      nick: npc.nick,
      bio: npc.bio,
      avatarUrl: npcAvatarUrl(npc),
      fame: null,
    };
  }

  const { rows } = await pool.query<{
    account_id: string;
    nick: string;
    bio: string;
    avatar_id: string | null;
    fame: string;
  }>(
    `SELECT p.account_id, p.nick, p.bio, p.avatar_id,
            COALESCE(ps.fame, 0)::text AS fame
     FROM userfaces_profiles p
     JOIN accounts a ON a.id = p.account_id
       AND a.is_npc = FALSE
       AND a.anonymized_at IS NULL
     LEFT JOIN player_state ps ON ps.account_id = p.account_id
     WHERE p.account_id = $1`,
    [subjectId],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    kind: "player",
    id: row.account_id,
    nick: row.nick,
    bio: row.bio,
    avatarUrl: resolvePlayerAvatarUrl(row.nick, row.avatar_id),
    fame: Number(row.fame),
  };
}

export async function listPersonList(
  accountId: string,
  list: PersonListKind,
): Promise<ProfileSearchHit[]> {
  const table = tableFor(list);
  const { rows } = await pool.query<{
    subject_kind: ProfileSubjectKind;
    subject_id: string;
  }>(
    `SELECT subject_kind, subject_id
     FROM ${table}
     WHERE account_id = $1
     ORDER BY created_at DESC`,
    [accountId],
  );

  const out: ProfileSearchHit[] = [];
  for (const row of rows) {
    const hit = await hydrateHit(row.subject_kind, row.subject_id);
    if (hit) out.push(hit);
  }
  return out;
}
