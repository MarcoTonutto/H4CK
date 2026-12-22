/**
 * Privacy-aware UserFaces profile views (players + person NPCs).
 * Spy unlocks expose a frozen snapshot, never live foreign values.
 */
import {
  axisStat,
  findNpcPersonaByNick,
  GAMBERO_ACCOUNT_ID,
  GAMBERO_NICK,
  GAMBERO_NPC_PERSONA_ID,
  gamberoTutorialInProgress,
  npcAvatarUrl,
  NPC_PERSONA_PROFILES,
  resolvePlayerAvatarUrl,
  profileServerUpgradeLevels,
  applyVirusHackMods,
  spySuccessChanceFromSteal,
  worldNpcTargetAvailableMoney,
  type ProfileHiddenIntel,
  type ProfileSearchHit,
  type ProfileSpyOffer,
  type PublicProfileView,
} from "@h4ck/shared";
import { getGlobalClock } from "../clock.js";
import { pool } from "../db/pool.js";
import { getOnboardingStepForStore } from "../gambero/service.js";
import { isAppInstalled } from "../economy/store.js";
import { loadVirusHackMods } from "../economy/virusEffects.js";
import { hackDurationMs, successChance } from "../h4ck/estimates.js";
import { resolveNewbieShield } from "../h4ck/newbie.js";
import { resolveTargetSecurity } from "../h4ck/targetSecurity.js";
import { SocialError } from "./errors.js";
import { getProfileIntelUnlock } from "./intelUnlock.js";
import { isOnPersonList } from "./personLists.js";
import { getProfileByNick, normalizeNick } from "./profile.js";

function lockedIntel(): PublicProfileView["intel"] {
  return { unlocked: false };
}

function openIntel(
  values: ProfileHiddenIntel,
  snappedAt: string | null,
): PublicProfileView["intel"] {
  return { unlocked: true, values, snappedAt };
}

export async function loadPlayerHiddenIntel(
  accountId: string,
): Promise<ProfileHiddenIntel> {
  const { rows } = await pool.query<{
    money: string;
    has_server: boolean;
    memory_used: number;
    memory_level: number;
    power_level: number;
    speed_level: number;
    security_level: number;
    loot_level: number;
    agent_count: string;
  }>(
    `SELECT ps.money::text, ps.has_server, ps.memory_used,
            ps.memory_level, ps.power_level, ps.speed_level, ps.security_level,
            ps.loot_level,
            (SELECT COUNT(*)::text FROM ai_agents a WHERE a.account_id = ps.account_id) AS agent_count
     FROM player_state ps
     WHERE ps.account_id = $1`,
    [accountId],
  );
  const row = rows[0];
  if (!row) {
    return {
      money: "0",
      hasServer: false,
      serverUpgrades: profileServerUpgradeLevels({
        memoryLevel: 0,
        powerLevel: 0,
        speedLevel: 0,
        securityLevel: 0,
        lootLevel: 0,
      }),
      agentCount: 0,
      dataQty: 0,
    };
  }
  return {
    // Keep BIGINT as decimal string (never Number()) so Spy snapshots stay exact.
    money: row.money,
    hasServer: Boolean(row.has_server),
    serverUpgrades: profileServerUpgradeLevels({
      memoryLevel: row.memory_level,
      powerLevel: row.power_level,
      speedLevel: row.speed_level,
      securityLevel: row.security_level,
      lootLevel: row.loot_level ?? 0,
    }),
    agentCount: Number(row.agent_count) || 0,
    dataQty: Math.max(0, Number(row.memory_used) || 0),
  };
}

export async function loadNpcHiddenIntel(
  npcId: string,
): Promise<ProfileHiddenIntel> {
  const { rows } = await pool.query<{
    data_stock: number;
  }>(
    `SELECT data_stock
     FROM world_targets
     WHERE id = $1 AND kind = 'npc'`,
    [npcId],
  );
  const row = rows[0];
  if (!row) {
    return {
      money: "0",
      hasServer: null,
      serverUpgrades: null,
      agentCount: null,
      dataQty: 0,
    };
  }
  const sec = await resolveTargetSecurity({
    targetKind: "npc",
    targetId: npcId,
  });
  return {
    money: String(worldNpcTargetAvailableMoney(npcId, sec)),
    hasServer: null,
    serverUpgrades: null,
    agentCount: null,
    dataQty: Math.max(0, Number(row.data_stock) || 0),
  };
}

async function buildSpyOffer(
  viewerAccountId: string,
  opts: {
    isSelf: boolean;
    kind: "player" | "npc";
    targetId: string;
  },
): Promise<ProfileSpyOffer> {
  if (opts.isSelf) {
    return { available: false, reason: "Cannot spy on yourself" };
  }
  // Gambero is a world NPC persona, not a spy / attack target.
  if (opts.kind === "npc" && opts.targetId === GAMBERO_NPC_PERSONA_ID) {
    return {
      available: false,
      reason: "Spy is not available on this profile yet",
    };
  }
  if (opts.kind === "player" && opts.targetId === GAMBERO_ACCOUNT_ID) {
    return {
      available: false,
      reason: "NPC guide is not attackable",
    };
  }

  const installed = await isAppInstalled(viewerAccountId, "h4ck");
  if (!installed) {
    return { available: false, reason: "Install H4CK from Store first" };
  }

  if (opts.kind === "player") {
    const { rows: shieldRows } = await pool.query<{
      memory_used: number;
      power_level: number;
      newbie_shield_ended: boolean;
      created_at: Date;
    }>(
      `SELECT ps.memory_used, ps.power_level, ps.newbie_shield_ended, a.created_at
       FROM player_state ps
       JOIN accounts a ON a.id = ps.account_id
       WHERE ps.account_id = $1`,
      [opts.targetId],
    );
    const shieldRow = shieldRows[0];
    if (shieldRow) {
      const shield = await resolveNewbieShield(opts.targetId, {
        totalData: shieldRow.memory_used,
        accountCreatedAt: shieldRow.created_at,
        powerLevel: shieldRow.power_level,
        shieldEnded: shieldRow.newbie_shield_ended,
        now: new Date(getGlobalClock().nowUtc),
      });
      if (shield.protected) {
        return {
          available: false,
          reason: shield.reason ?? "Target is under newbie protection",
        };
      }
    }
  }

  const { rows: jobRows } = await pool.query<{ id: string }>(
    `SELECT id FROM hack_jobs
     WHERE attacker_id = $1 AND status = 'running' AND hack_type = 'spy'
       AND target_kind = $2 AND target_id = $3
     LIMIT 1`,
    [viewerAccountId, opts.kind, opts.targetId],
  );
  if (jobRows[0]) {
    return {
      available: false,
      reason: "Spy already running on this target",
      activeJobId: jobRows[0].id,
    };
  }

  const { rows: attackerRows } = await pool.query<{
    has_server: boolean;
    power_level: number;
    speed_level: number;
    active_job_id: string | null;
  }>(
    `SELECT has_server, power_level, speed_level, active_job_id
     FROM player_state WHERE account_id = $1`,
    [viewerAccountId],
  );
  const attacker = attackerRows[0];
  if (!attacker) {
    return { available: false, reason: "Player state missing" };
  }

  let secTarget: number;
  try {
    if (opts.kind === "player") {
      const { rows } = await pool.query<{
        has_server: boolean;
        security_level: number;
      }>(
        `SELECT has_server, security_level FROM player_state WHERE account_id = $1`,
        [opts.targetId],
      );
      const t = rows[0];
      secTarget = await resolveTargetSecurity({
        targetKind: "player",
        targetId: opts.targetId,
        playerHasServer: t?.has_server,
        playerSecurityLevel: t?.security_level,
      });
    } else {
      secTarget = await resolveTargetSecurity({
        targetKind: "npc",
        targetId: opts.targetId,
      });
    }
  } catch {
    return { available: false, reason: "Target not attackable" };
  }

  const power = axisStat(attacker.has_server, attacker.power_level);
  const speed = axisStat(attacker.has_server, attacker.speed_level);
  const stealChance = successChance(
    power,
    secTarget,
    attacker.active_job_id,
    "steal_data",
  );
  const chance = spySuccessChanceFromSteal(stealChance);
  const tutorialInProgress = gamberoTutorialInProgress(
    await getOnboardingStepForStore(viewerAccountId),
  );
  const durationMs = hackDurationMs({
    hackType: "spy",
    secTarget,
    speed,
    targetKind: opts.kind,
    activeJobId: attacker.active_job_id,
    targetId: opts.targetId,
    tutorialInProgress,
  });
  const virusAdjusted = applyVirusHackMods(
    { successChance: chance, durationMs },
    await loadVirusHackMods(viewerAccountId),
  );

  return {
    available: true,
    reason: null,
    successChance: virusAdjusted.successChance,
    durationMs: virusAdjusted.durationMs,
    activeJobId: null,
  };
}

export async function getPublicProfileForViewer(
  viewerAccountId: string,
  nickRaw: string,
): Promise<PublicProfileView> {
  const nick = normalizeNick(nickRaw);
  const npc = findNpcPersonaByNick(nick);
  if (npc) {
    const unlock = await getProfileIntelUnlock(
      viewerAccountId,
      "npc",
      npc.id,
    );
    const spy = await buildSpyOffer(viewerAccountId, {
      isSelf: false,
      kind: "npc",
      targetId: npc.id,
    });
    const [isFriend, isAttackTarget] = await Promise.all([
      isOnPersonList(viewerAccountId, "friends", "npc", npc.id),
      isOnPersonList(viewerAccountId, "attack_targets", "npc", npc.id),
    ]);
    const view: PublicProfileView = {
      kind: "npc",
      id: npc.id,
      nick: npc.nick,
      bio: npc.bio,
      avatarUrl: npcAvatarUrl(npc),
      fame: null,
      isSelf: false,
      canMessage: npc.nick.toLowerCase() === GAMBERO_NICK.toLowerCase(),
      intel: lockedIntel(),
      spy,
      isFriend,
      isAttackTarget,
    };
    if (unlock?.values) {
      view.intel = openIntel(unlock.values, unlock.snappedAt);
    }
    return view;
  }

  const profile = await getProfileByNick(nick);
  if (!profile) {
    throw new SocialError("Player not found", 404, "NICK_NOT_FOUND");
  }

  const isSelf = profile.accountId === viewerAccountId;
  const unlock = isSelf
    ? null
    : await getProfileIntelUnlock(
        viewerAccountId,
        "player",
        profile.accountId,
      );

  const spy = await buildSpyOffer(viewerAccountId, {
    isSelf,
    kind: "player",
    targetId: profile.accountId,
  });

  const [isFriend, isAttackTarget] = isSelf
    ? [false, false]
    : await Promise.all([
        isOnPersonList(
          viewerAccountId,
          "friends",
          "player",
          profile.accountId,
        ),
        isOnPersonList(
          viewerAccountId,
          "attack_targets",
          "player",
          profile.accountId,
        ),
      ]);

  const view: PublicProfileView = {
    kind: "player",
    id: profile.accountId,
    nick: profile.nick,
    bio: profile.bio,
    avatarUrl: resolvePlayerAvatarUrl(profile.nick, profile.avatarId),
    fame: profile.fame,
    isSelf,
    canMessage: !isSelf,
    intel: lockedIntel(),
    spy,
    isFriend,
    isAttackTarget,
  };

  if (isSelf) {
    view.intel = openIntel(
      await loadPlayerHiddenIntel(profile.accountId),
      null,
    );
  } else if (unlock?.values) {
    view.intel = openIntel(unlock.values, unlock.snappedAt);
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
    avatar_id: string | null;
    fame: string | number;
  }>(
    `SELECT p.account_id, p.nick, p.bio, p.avatar_id, COALESCE(ps.fame, 0) AS fame
     FROM userfaces_profiles p
     JOIN accounts a ON a.id = p.account_id
       AND a.is_npc = FALSE
       AND a.anonymized_at IS NULL
     LEFT JOIN player_state ps ON ps.account_id = p.account_id
     WHERE p.nick_lower LIKE '%' || lower($1) || '%'
     ORDER BY p.nick_lower
     LIMIT $2`,
    [q, remaining],
  );

  const playerHits: ProfileSearchHit[] = rows.map((row) => ({
    kind: "player" as const,
    id: row.account_id,
    nick: row.nick,
    bio: row.bio,
    avatarUrl: resolvePlayerAvatarUrl(row.nick, row.avatar_id),
    fame: Number(row.fame),
  }));

  return [...npcHits, ...playerHits];
}
