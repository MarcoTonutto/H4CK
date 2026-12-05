/**
 * Privacy-aware UserFaces profile views (players + person NPCs).
 * Hidden intel values are omitted unless viewer is self or has spy unlock.
 */
import {
  findNpcPersonaByNick,
  GAMBERO_NICK,
  npcAvatarUrl,
  NPC_PERSONA_PROFILES,
  playerAvatarUrl,
  type ProfileHiddenIntel,
  type ProfileSearchHit,
  type PublicProfileView,
  worldNpcTargetAvailableMoney,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { SocialError } from "./errors.js";
import { hasProfileIntelUnlock } from "./intelUnlock.js";
import { getProfileByNick, normalizeNick } from "./profile.js";
import { resolveTargetSecurity } from "../h4ck/targetSecurity.js";

function lockedIntel(): PublicProfileView["intel"] {
  return { unlocked: false };
}

function openIntel(values: ProfileHiddenIntel): PublicProfileView["intel"] {
  return { unlocked: true, values };
}

async function loadPlayerHiddenIntel(
  accountId: string,
): Promise<ProfileHiddenIntel> {
  const { rows } = await pool.query<{
    money: string;
    has_server: boolean;
    memory_used: number;
    agent_count: string;
  }>(
    `SELECT ps.money::text, ps.has_server, ps.memory_used,
            (SELECT COUNT(*)::text FROM ai_agents a WHERE a.account_id = ps.account_id) AS agent_count
     FROM player_state ps
     WHERE ps.account_id = $1`,
    [accountId],
  );
  const row = rows[0];
  if (!row) {
    return {
      money: 0,
      hasServer: false,
      agentCount: 0,
      dataQty: 0,
    };
  }
  return {
    money: Number(row.money),
    hasServer: Boolean(row.has_server),
    agentCount: Number(row.agent_count) || 0,
    dataQty: Math.max(0, Number(row.memory_used) || 0),
  };
}

async function loadNpcHiddenIntel(
  npcId: string,
): Promise<ProfileHiddenIntel> {
  const { rows } = await pool.query<{
    money: string;
    data_stock: number;
    sec_rating: number | null;
  }>(
    `SELECT money::text, data_stock, sec_rating
     FROM world_targets
     WHERE id = $1 AND kind = 'npc'`,
    [npcId],
  );
  const row = rows[0];
  if (!row) {
    return {
      money: 0,
      hasServer: null,
      agentCount: null,
      dataQty: 0,
    };
  }
  const sec = await resolveTargetSecurity({
    targetKind: "npc",
    targetId: npcId,
  });
  return {
    money: worldNpcTargetAvailableMoney(npcId, sec),
    hasServer: null,
    agentCount: null,
    dataQty: Math.max(0, Number(row.data_stock) || 0),
  };
}

export async function getPublicProfileForViewer(
  viewerAccountId: string,
  nickRaw: string,
): Promise<PublicProfileView> {
  const nick = normalizeNick(nickRaw);
  const npc = findNpcPersonaByNick(nick);
  if (npc) {
    const unlocked =
      (await hasProfileIntelUnlock(viewerAccountId, "npc", npc.id)) === true;
    const view: PublicProfileView = {
      kind: "npc",
      id: npc.id,
      nick: npc.nick,
      bio: npc.bio,
      avatarUrl: npcAvatarUrl(npc),
      fame: null,
      isSelf: false,
      canMessage:
        npc.nick.toLowerCase() === GAMBERO_NICK.toLowerCase(),
      intel: lockedIntel(),
    };
    if (unlocked) {
      view.intel = openIntel(await loadNpcHiddenIntel(npc.id));
    }
    return view;
  }

  const profile = await getProfileByNick(nick);
  if (!profile) {
    throw new SocialError("Player not found", 404, "NICK_NOT_FOUND");
  }

  const isSelf = profile.accountId === viewerAccountId;
  const unlocked =
    isSelf ||
    (await hasProfileIntelUnlock(
      viewerAccountId,
      "player",
      profile.accountId,
    ));

  const view: PublicProfileView = {
    kind: "player",
    id: profile.accountId,
    nick: profile.nick,
    bio: profile.bio,
    avatarUrl: playerAvatarUrl(profile.nick),
    fame: profile.fame,
    isSelf,
    canMessage: !isSelf,
    intel: lockedIntel(),
  };
  if (unlocked) {
    view.intel = openIntel(await loadPlayerHiddenIntel(profile.accountId));
  }
  return view;
}

export async function searchPublicProfiles(
  query: string,
  limit = 10,
): Promise<ProfileSearchHit[]> {
  const q = normalizeNick(query);
  if (q.length < 1) return [];
  const max = Math.min(Math.max(limit, 1), 20);
  const qLower = q.toLowerCase();

  const npcHits: ProfileSearchHit[] = NPC_PERSONA_PROFILES.filter((p) =>
    p.nick.toLowerCase().includes(qLower),
  )
    .slice(0, max)
    .map((p) => ({
      kind: "npc" as const,
      id: p.id,
      nick: p.nick,
      bio: p.bio,
      avatarUrl: npcAvatarUrl(p),
      fame: null,
    }));

  const remaining = Math.max(0, max - npcHits.length);
  if (remaining === 0) return npcHits;

  const { rows } = await pool.query<{
    account_id: string;
    nick: string;
    bio: string;
    fame: string | number;
  }>(
    `SELECT p.account_id, p.nick, p.bio, COALESCE(ps.fame, 0) AS fame
     FROM userfaces_profiles p
     LEFT JOIN player_state ps ON ps.account_id = p.account_id
     WHERE p.nick_lower LIKE lower($1) || '%'
     ORDER BY p.nick_lower
     LIMIT $2`,
    [q, remaining],
  );

  const playerHits: ProfileSearchHit[] = rows.map((row) => ({
    kind: "player" as const,
    id: row.account_id,
    nick: row.nick,
    bio: row.bio,
    avatarUrl: playerAvatarUrl(row.nick),
    fame: Number(row.fame),
  }));

  return [...npcHits, ...playerHits];
}
