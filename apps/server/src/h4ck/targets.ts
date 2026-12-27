/** Resolve, list, and search H4CK attack targets (world, players, companies). */
import {
  axisStat,
  GAMBERO_ACCOUNT_ID,
  gamberoTutorialInProgress,
  nationIdFromStateTargetId,
  statePowerFromSeed,
  worldCompanyAvailableMoney,
  worldNpcTargetAvailableMoney,
  type HackTarget,
  type HackTargetCategory,
  type H4ckTargetSearchResponse,
  type TargetKind,
  type TemporaryEffectView,
} from "@h4ck/shared";
import { getGlobalClock } from "../clock.js";
import { query } from "../db/pool.js";
import { getOnboardingStepForStore } from "../gambero/service.js";
import {
  isNewbieProtected,
  markNewbieShieldEndedMany,
  resolveNewbieShield,
} from "./newbie.js";
import { listCleanScamPackets } from "./packets.js";
import {
  listPlayerCompanyTargets,
  resolvePlayerCompanyTarget,
} from "./playerCompanyTarget.js";
import { resolveTargetSecurity } from "./targetSecurity.js";
import { estimateForTarget } from "./estimates.js";
import { loadVirusHackMods } from "../economy/virusEffects.js";
import {
  requireAiHelpersInstalled,
  requireFakeNewserInstalled,
  requireH4ckInstalled,
} from "./guards.js";
import {
  listAllActiveTemporaryEffectsGrouped,
  soonestEffectExpiry,
  temporaryEffectSubjectKey,
} from "./temporaryEffects.js";
import type { AttackerPreview, WorldTargetRow } from "./types.js";

function effectsForSubject(
  map: Map<string, TemporaryEffectView[]>,
  kind: TargetKind,
  id: string,
  base: HackTarget,
): TemporaryEffectView[] | undefined {
  const effects = map.get(temporaryEffectSubjectKey(kind, id));
  base.counterHackUntil = soonestEffectExpiry(effects ?? [], "counter_hack");
  return effects;
}

export async function resolveWorldTarget(
  targetId: string,
): Promise<WorldTargetRow | null> {
  const { rows } = await query<WorldTargetRow>(
    `SELECT id, kind, label, difficulty, data_stock, money::text, security
     FROM world_targets WHERE id = $1`,
    [targetId],
  );
  return rows[0] ?? null;
}

export async function resolvePlayerTarget(targetId: string): Promise<{
  accountId: string;
  label: string;
  money: number;
  memoryUsed: number;
  hasServer: boolean;
  securityLevel: number;
  /** ServerHub CPU upgrade level (`power_level`). */
  powerLevel: number;
  /** Permanent newbie-shield end flag. */
  newbieShieldEnded: boolean;
  security: number;
  createdAt: Date;
} | null> {
  // Accept account UUID or UserFaces nick
  const { rows } = await query<{
    account_id: string;
    nick: string | null;
    money: string;
    memory_used: number;
    has_server: boolean;
    security_level: number;
    power_level: number;
    newbie_shield_ended: boolean;
    created_at: Date;
    is_npc: boolean;
    anonymized_at: Date | null;
  }>(
    `SELECT ps.account_id, uf.nick, ps.money::text, ps.memory_used,
            ps.has_server, ps.security_level, ps.power_level,
            ps.newbie_shield_ended, a.created_at,
            a.is_npc, a.anonymized_at
     FROM player_state ps
     JOIN accounts a ON a.id = ps.account_id
     LEFT JOIN userfaces_profiles uf ON uf.account_id = ps.account_id
     WHERE ps.account_id::text = $1
        OR uf.nick_lower = lower($1)`,
    [targetId],
  );
  const row = rows[0];
  if (!row) return null;
  // NPC mailbox identities (Gambero) are never PvP targets.
  if (row.is_npc || row.account_id === GAMBERO_ACCOUNT_ID) return null;
  if (row.anonymized_at) return null;
  return {
    accountId: row.account_id,
    label: row.nick ?? `player:${row.account_id.slice(0, 8)}`,
    money: Number(row.money),
    memoryUsed: row.memory_used,
    hasServer: row.has_server,
    securityLevel: row.security_level,
    powerLevel: row.power_level,
    newbieShieldEnded: row.newbie_shield_ended,
    security: axisStat(row.has_server, row.security_level),
    createdAt: row.created_at,
  };
}

function usablePacketQtyMap(
  packets: Awaited<ReturnType<typeof listCleanScamPackets>>,
): Map<string, number> {
  const map = new Map<string, number>();
  for (const p of packets) {
    if (!p.usableForScamSale || !p.stillOccupiesMemory) continue;
    if (p.reservedByJobId != null) continue;
    if (p.locked) continue;
    const key = `${p.subjectKind}:${p.subjectId}`;
    map.set(key, (map.get(key) ?? 0) + p.qty);
  }
  return map;
}

export async function listTargetsFor(
  accountId: string,
  attacker?: AttackerPreview,
): Promise<HackTarget[]> {
  if (attacker && attacker.virusMods == null) {
    attacker = {
      ...attacker,
      virusMods: await loadVirusHackMods(accountId),
    };
  }
  const now = new Date(getGlobalClock().nowUtc);
  const { rows: world } = await query<WorldTargetRow>(
    `SELECT id, kind, label, difficulty, data_stock, money::text, security
     FROM world_targets
     ORDER BY kind, label`,
  );

  const packets = await listCleanScamPackets(accountId);
  const usableSubjects = new Set(
    packets
      .filter(
        (p) => p.usableForScamSale && p.reservedByJobId == null && !p.locked,
      )
      .map((p) => `${p.subjectKind}:${p.subjectId}`),
  );
  const packetQty = usablePacketQtyMap(packets);
  const effectsBySubject = attacker
    ? await listAllActiveTemporaryEffectsGrouped()
    : new Map();

  const targets: HackTarget[] = [];
  for (const t of world) {
    const base: HackTarget = {
      id: t.id,
      kind: t.kind,
      label: t.label,
      difficulty: t.difficulty,
      protected: false,
      protectionReason: null,
      ...(t.kind === "company" ? { ownedByViewer: false } : {}),
      hasUsableIntel: usableSubjects.has(`${t.kind}:${t.id}`),
    };
    if (attacker) {
      const secTarget = await resolveTargetSecurity({
        targetKind: t.kind,
        targetId: t.id,
      });
      const balance =
        t.kind === "npc"
          ? worldNpcTargetAvailableMoney(t.id, secTarget)
          : t.kind === "company"
            ? worldCompanyAvailableMoney(secTarget)
            : Number(t.money);
      base.estimates = estimateForTarget(attacker, t.kind, secTarget, {
        targetId: t.id,
        packetsHeld: packetQty.get(`${t.kind}:${t.id}`) ?? 0,
        victimBalance: balance,
        effects: effectsForSubject(effectsBySubject, t.kind, t.id, base),
      });
    }
    targets.push(base);
  }

  // Player-founded companies: same kind as NPC companies, Sec live from DB.
  // Own company is included with ownedByViewer so Counter-hack can be offered;
  // offensive types stay gated in the client (and refused by the server).
  const playerCompanies = await listPlayerCompanyTargets({});
  for (const c of playerCompanies) {
    const ownedByViewer = c.ownerAccountId === accountId;
    const base: HackTarget = {
      id: c.id,
      kind: "company",
      label: c.label,
      protected: false,
      protectionReason: null,
      ownedByViewer,
      hasUsableIntel: usableSubjects.has(`company:${c.id}`),
    };
    if (attacker) {
      base.estimates = estimateForTarget(attacker, "company", c.secTarget, {
        packetsHeld: packetQty.get(`company:${c.id}`) ?? 0,
        victimBalance: c.cash,
        effects: effectsForSubject(effectsBySubject, "company", c.id, base),
      });
    }
    targets.push(base);
  }

  const { rows: players } = await query<{
    account_id: string;
    nick: string;
    memory_used: number;
    money: string;
    created_at: Date;
    has_server: boolean;
    security_level: number;
    power_level: number;
    newbie_shield_ended: boolean;
  }>(
    `SELECT uf.account_id, uf.nick, ps.memory_used, ps.money::text, a.created_at,
            ps.has_server, ps.security_level, ps.power_level,
            ps.newbie_shield_ended
     FROM userfaces_profiles uf
     JOIN player_state ps ON ps.account_id = uf.account_id
     JOIN accounts a ON a.id = uf.account_id
     WHERE uf.account_id <> $1
       AND a.is_npc = FALSE
       AND a.anonymized_at IS NULL
     ORDER BY uf.nick_lower
     LIMIT 40`,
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
    const base: HackTarget = {
      id: p.account_id,
      kind: "player",
      label: p.nick,
      protected: shield.protected,
      protectionReason: shield.reason,
      hasUsableIntel: usableSubjects.has(`player:${p.account_id}`),
    };
    if (attacker) {
      const secTarget = await resolveTargetSecurity({
        targetKind: "player",
        targetId: p.account_id,
        playerHasServer: p.has_server,
        playerSecurityLevel: p.security_level,
      });
      base.estimates = estimateForTarget(attacker, "player", secTarget, {
        packetsHeld: packetQty.get(`player:${p.account_id}`) ?? 0,
        victimBalance: Number(p.money),
        effects: effectsForSubject(effectsBySubject, "player", p.account_id, base),
      });
    }
    targets.push(base);
  }
  await markNewbieShieldEndedMany(endShieldIds);

  return targets;
}

async function loadAttackerPreview(
  accountId: string,
): Promise<AttackerPreview> {
  const { rows } = await query<{
    has_server: boolean;
    power_level: number;
    speed_level: number;
    active_job_id: string | null;
  }>(
    `SELECT has_server, power_level, speed_level, active_job_id
     FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  const row = rows[0];
  if (!row) {
    throw Object.assign(new Error("Player state missing"), { statusCode: 500 });
  }
  const step = await getOnboardingStepForStore(accountId);
  return {
    accountId,
    power: axisStat(row.has_server, row.power_level),
    speed: axisStat(row.has_server, row.speed_level),
    activeJobId: row.active_job_id,
    hasServer: row.has_server,
    tutorialInProgress: gamberoTutorialInProgress(step),
    virusMods: await loadVirusHackMods(accountId),
  };
}

/** Held-data target rows for the picker (sorted by quantity desc, then key). */
async function buildHeldDataTargets(opts: {
  accountId: string;
  attacker: AttackerPreview;
  packetQty: Map<string, number>;
  effectsBySubject: Map<string, TemporaryEffectView[]>;
  now: Date;
  limit: number;
  kinds: Array<"npc" | "player" | "company" | "state">;
}): Promise<HackTarget[]> {
  const kindSet = new Set(opts.kinds);
  const heldKeys = [...opts.packetQty.entries()]
    .filter(([key, qty]) => {
      if (qty <= 0) return false;
      const sep = key.indexOf(":");
      if (sep < 0) return false;
      const kind = key.slice(0, sep) as TargetKind;
      return kindSet.has(kind as "npc" | "player" | "company" | "state");
    })
    .sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      return a[0].localeCompare(b[0]);
    })
    .slice(0, opts.limit);

  const results: HackTarget[] = [];
  for (const [key] of heldKeys) {
    const sep = key.indexOf(":");
    const kind = key.slice(0, sep) as TargetKind;
    const id = key.slice(sep + 1);

    if (kind === "npc" || kind === "state") {
      const world = await resolveWorldTarget(id);
      if (!world || world.kind !== kind) continue;
      const secTarget = await resolveTargetSecurity({
        targetKind: kind,
        targetId: id,
      });
      const base: HackTarget = {
        id,
        kind,
        label: world.label,
        difficulty: world.difficulty,
        protected: false,
        protectionReason: null,
        hasUsableIntel: true,
      };
      if (kind === "state") {
        const nationId = nationIdFromStateTargetId(id);
        base.power = nationId
          ? statePowerFromSeed(nationId)
          : Math.max(1, Number(world.difficulty) || 1);
      }
      base.estimates = estimateForTarget(opts.attacker, kind, secTarget, {
        targetId: id,
        packetsHeld: opts.packetQty.get(key) ?? 0,
        victimBalance:
          kind === "npc"
            ? worldNpcTargetAvailableMoney(id, secTarget)
            : Number(world.money),
        effects: effectsForSubject(opts.effectsBySubject, kind, id, base),
      });
      results.push(base);
      continue;
    }

    if (kind === "player") {
      const player = await resolvePlayerTarget(id);
      if (!player || player.accountId === opts.accountId) continue;
      const shield = await resolveNewbieShield(player.accountId, {
        totalData: player.memoryUsed,
        accountCreatedAt: player.createdAt,
        powerLevel: player.powerLevel,
        shieldEnded: player.newbieShieldEnded,
        now: opts.now,
      });
      const secTarget = await resolveTargetSecurity({
        targetKind: "player",
        targetId: player.accountId,
        playerHasServer: player.hasServer,
        playerSecurityLevel: player.securityLevel,
      });
      const base: HackTarget = {
        id: player.accountId,
        kind: "player",
        label: player.label,
        protected: shield.protected,
        protectionReason: shield.reason,
        hasUsableIntel: true,
      };
      base.estimates = estimateForTarget(opts.attacker, "player", secTarget, {
        packetsHeld: opts.packetQty.get(key) ?? 0,
        victimBalance: player.money,
        effects: effectsForSubject(
          opts.effectsBySubject,
          "player",
          player.accountId,
          base,
        ),
      });
      results.push(base);
      continue;
    }

    if (kind === "company") {
      const world = await resolveWorldTarget(id);
      if (world && world.kind === "company") {
        const secTarget = await resolveTargetSecurity({
          targetKind: "company",
          targetId: id,
        });
        const base: HackTarget = {
          id,
          kind: "company",
          label: world.label,
          difficulty: world.difficulty,
          protected: false,
          protectionReason: null,
          ownedByViewer: false,
          hasUsableIntel: true,
        };
        base.estimates = estimateForTarget(
          opts.attacker,
          "company",
          secTarget,
          {
            packetsHeld: opts.packetQty.get(key) ?? 0,
            victimBalance: worldCompanyAvailableMoney(secTarget),
            effects: effectsForSubject(
              opts.effectsBySubject,
              "company",
              id,
              base,
            ),
          },
        );
        results.push(base);
        continue;
      }
      const playerCo = await resolvePlayerCompanyTarget(id);
      if (!playerCo) continue;
      const ownedByViewer = playerCo.ownerAccountId === opts.accountId;
      const base: HackTarget = {
        id: playerCo.id,
        kind: "company",
        label: playerCo.label,
        protected: false,
        protectionReason: null,
        ownedByViewer,
        hasUsableIntel: true,
      };
      base.estimates = estimateForTarget(
        opts.attacker,
        "company",
        playerCo.secTarget,
        {
          packetsHeld: opts.packetQty.get(key) ?? 0,
          victimBalance: playerCo.cash,
          effects: effectsForSubject(
            opts.effectsBySubject,
            "company",
            playerCo.id,
            base,
          ),
        },
      );
      results.push(base);
    }
  }
  return results;
}

/**
 * Target picker search / list.
 * - person: players + NPCs matching `q` (substring contains on label/nick);
 *   with usableOnly and empty `q`, every person subject you hold data on
 * - company: NPC + player companies matching `q` (required non-empty unless
 *   usableOnly held-data list); usableOnly + empty `q` → held company data
 * - nation: all states sorted by geopolitics power (strongest first); `q`
 *   optional; usableOnly + empty `q` → held nation data
 */
export async function searchTargetsFor(
  accountId: string,
  opts: {
    category: HackTargetCategory;
    q?: string;
    /** When true, only subjects with usable intel (Scam held-data list). */
    usableOnly?: boolean;
    limit?: number;
    /** FakeNewser reuses nation search without requiring H4CK. */
    appGate?: "h4ck" | "fakenewser" | "aihelpers";
  },
): Promise<H4ckTargetSearchResponse> {
  if (opts.appGate === "fakenewser") {
    await requireFakeNewserInstalled(accountId);
  } else if (opts.appGate === "aihelpers") {
    await requireAiHelpersInstalled(accountId);
  } else {
    await requireH4ckInstalled(accountId);
  }

  const q = (opts.q ?? "").trim();
  const limit = Math.max(1, Math.min(40, opts.limit ?? 20));
  const attacker = await loadAttackerPreview(accountId);
  const packets = await listCleanScamPackets(accountId);
  const usableSubjects = new Set(
    packets
      .filter(
        (p) => p.usableForScamSale && p.reservedByJobId == null && !p.locked,
      )
      .map((p) => `${p.subjectKind}:${p.subjectId}`),
  );
  const packetQty = usablePacketQtyMap(packets);
  const effectsBySubject = await listAllActiveTemporaryEffectsGrouped();
  const now = new Date(getGlobalClock().nowUtc);
  const results: HackTarget[] = [];

  const pushIfAllowed = (t: HackTarget) => {
    if (opts.usableOnly && !t.hasUsableIntel) return;
    results.push(t);
  };

  if (opts.category === "person") {
    // Held-data list: players + NPCs only (empty q + usableOnly).
    if (q.length < 1 && opts.usableOnly) {
      return {
        category: opts.category,
        query: q,
        results: await buildHeldDataTargets({
          accountId,
          attacker,
          packetQty,
          effectsBySubject,
          now,
          limit,
          kinds: ["npc", "player"],
        }),
      };
    }

    if (q.length < 1) {
      return { category: opts.category, query: q, results: [] };
    }

    const { rows: npcs } = await query<WorldTargetRow>(
      `SELECT id, kind, label, difficulty, data_stock, money::text, security
       FROM world_targets
       WHERE kind = 'npc' AND label ILIKE '%' || $1 || '%'
       ORDER BY lower(label), id
       LIMIT $2`,
      [q, limit],
    );
    for (const t of npcs) {
      const base: HackTarget = {
        id: t.id,
        kind: "npc",
        label: t.label,
        difficulty: t.difficulty,
        protected: false,
        protectionReason: null,
        hasUsableIntel: usableSubjects.has(`npc:${t.id}`),
      };
      const secTarget = await resolveTargetSecurity({
        targetKind: "npc",
        targetId: t.id,
      });
      base.estimates = estimateForTarget(attacker, "npc", secTarget, {
        targetId: t.id,
        packetsHeld: packetQty.get(`npc:${t.id}`) ?? 0,
        victimBalance: worldNpcTargetAvailableMoney(t.id, secTarget),
        effects: effectsForSubject(effectsBySubject, "npc", t.id, base),
      });
      pushIfAllowed(base);
    }

    const remaining = Math.max(0, limit - results.length);
    if (remaining > 0) {
      const { rows: players } = await query<{
        account_id: string;
        nick: string;
        memory_used: number;
        money: string;
        created_at: Date;
        has_server: boolean;
        security_level: number;
        power_level: number;
        newbie_shield_ended: boolean;
      }>(
        `SELECT uf.account_id, uf.nick, ps.memory_used, ps.money::text, a.created_at,
                ps.has_server, ps.security_level, ps.power_level,
                ps.newbie_shield_ended
         FROM userfaces_profiles uf
         JOIN player_state ps ON ps.account_id = uf.account_id
         JOIN accounts a ON a.id = uf.account_id
         WHERE uf.account_id <> $1
           AND a.is_npc = FALSE
           AND a.anonymized_at IS NULL
           AND uf.nick_lower LIKE '%' || lower($2) || '%'
         ORDER BY uf.nick_lower
         LIMIT $3`,
        [accountId, q, remaining],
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
        const base: HackTarget = {
          id: p.account_id,
          kind: "player",
          label: p.nick,
          protected: shield.protected,
          protectionReason: shield.reason,
          hasUsableIntel: usableSubjects.has(`player:${p.account_id}`),
        };
        const secTarget = await resolveTargetSecurity({
          targetKind: "player",
          targetId: p.account_id,
          playerHasServer: p.has_server,
          playerSecurityLevel: p.security_level,
        });
        base.estimates = estimateForTarget(attacker, "player", secTarget, {
          packetsHeld: packetQty.get(`player:${p.account_id}`) ?? 0,
          victimBalance: Number(p.money),
          effects: effectsForSubject(effectsBySubject, "player", p.account_id, base),
        });
        pushIfAllowed(base);
      }
      await markNewbieShieldEndedMany(endShieldIds);
    }
  } else if (opts.category === "company") {
    if (q.length < 1 && opts.usableOnly) {
      return {
        category: opts.category,
        query: q,
        results: await buildHeldDataTargets({
          accountId,
          attacker,
          packetQty,
          effectsBySubject,
          now,
          limit,
          kinds: ["company"],
        }),
      };
    }
    if (q.length < 1) {
      return { category: opts.category, query: q, results: [] };
    }

    const { rows: worldCos } = await query<WorldTargetRow>(
      `SELECT id, kind, label, difficulty, data_stock, money::text, security
       FROM world_targets
       WHERE kind = 'company' AND label ILIKE '%' || $1 || '%'
       ORDER BY lower(label), id
       LIMIT $2`,
      [q, limit],
    );
    for (const t of worldCos) {
      const base: HackTarget = {
        id: t.id,
        kind: "company",
        label: t.label,
        difficulty: t.difficulty,
        protected: false,
        protectionReason: null,
        ownedByViewer: false,
        hasUsableIntel: usableSubjects.has(`company:${t.id}`),
      };
      const secTarget = await resolveTargetSecurity({
        targetKind: "company",
        targetId: t.id,
      });
      base.estimates = estimateForTarget(attacker, "company", secTarget, {
        packetsHeld: packetQty.get(`company:${t.id}`) ?? 0,
        victimBalance: worldCompanyAvailableMoney(secTarget),
        effects: effectsForSubject(effectsBySubject, "company", t.id, base),
      });
      pushIfAllowed(base);
    }

    const remaining = Math.max(0, limit - results.length);
    if (remaining > 0) {
      // Include own company (ownedByViewer) so Counter-hack is selectable.
      const playerCos = await listPlayerCompanyTargets({
        q,
        limit: remaining,
      });
      for (const c of playerCos) {
        const ownedByViewer = c.ownerAccountId === accountId;
        const base: HackTarget = {
          id: c.id,
          kind: "company",
          label: c.label,
          protected: false,
          protectionReason: null,
          ownedByViewer,
          hasUsableIntel: usableSubjects.has(`company:${c.id}`),
        };
        base.estimates = estimateForTarget(attacker, "company", c.secTarget, {
          packetsHeld: packetQty.get(`company:${c.id}`) ?? 0,
          victimBalance: c.cash,
          effects: effectsForSubject(effectsBySubject, "company", c.id, base),
        });
        pushIfAllowed(base);
      }
    }
  } else {
    // nation — held-data list when usableOnly + empty q
    if (q.length < 1 && opts.usableOnly) {
      return {
        category: opts.category,
        query: q,
        results: await buildHeldDataTargets({
          accountId,
          attacker,
          packetQty,
          effectsBySubject,
          now,
          limit,
          kinds: ["state"],
        }),
      };
    }

    // nation — full list strongest-first; optional soft filter on label
    const { rows: states } = await query<WorldTargetRow>(
      `SELECT id, kind, label, difficulty, data_stock, money::text, security
       FROM world_targets
       WHERE kind = 'state'
         AND ($1 = '' OR label ILIKE '%' || $1 || '%')
       ORDER BY label`,
      [q],
    );
    const scored = states.map((t) => {
      const nationId = nationIdFromStateTargetId(t.id);
      const power = nationId
        ? statePowerFromSeed(nationId)
        : Math.max(1, Number(t.difficulty) || 1);
      return { t, power };
    });
    scored.sort((a, b) => {
      if (b.power !== a.power) return b.power - a.power;
      return a.t.label.localeCompare(b.t.label);
    });
    for (const { t, power } of scored) {
      const base: HackTarget = {
        id: t.id,
        kind: "state",
        label: t.label,
        difficulty: t.difficulty,
        power,
        protected: false,
        protectionReason: null,
        hasUsableIntel: usableSubjects.has(`state:${t.id}`),
      };
      const secTarget = await resolveTargetSecurity({
        targetKind: "state",
        targetId: t.id,
      });
      base.estimates = estimateForTarget(attacker, "state", secTarget, {
        targetId: t.id,
        packetsHeld: packetQty.get(`state:${t.id}`) ?? 0,
        victimBalance: Number(t.money),
        effects: effectsForSubject(effectsBySubject, "state", t.id, base),
      });
      pushIfAllowed(base);
    }
  }

  return { category: opts.category, query: q, results };
}

export async function assertTargetAttackable(
  attackerId: string,
  targetKind: TargetKind,
  targetId: string,
  opts?: { hackType?: string },
): Promise<{
  label: string;
  secTarget: number;
  dataStock: number;
  money: number;
  resolvedId: string;
}> {
  const isCounterHack = opts?.hackType === "counter_hack";
  if (targetKind === "player") {
    // Self-target is only legal for Counter-hack (shield yourself).
    if (targetId === attackerId) {
      if (!isCounterHack) {
        throw Object.assign(new Error("Cannot target yourself"), {
          statusCode: 400,
        });
      }
      const self = await resolvePlayerTarget(attackerId);
      if (!self) {
        throw Object.assign(new Error("Player target not found"), {
          statusCode: 404,
        });
      }
      return {
        label: self.label,
        secTarget: self.security,
        dataStock: Math.max(
          1,
          Math.min(10, Math.ceil(self.memoryUsed / 10) || 3),
        ),
        money: self.money,
        resolvedId: self.accountId,
      };
    }
    const player = await resolvePlayerTarget(targetId);
    // resolvePlayerTarget already excludes the Gambero system account.
    if (!player) {
      throw Object.assign(new Error("Player target not found"), {
        statusCode: 404,
      });
    }
    const shield = await resolveNewbieShield(player.accountId, {
      totalData: player.memoryUsed,
      accountCreatedAt: player.createdAt,
      powerLevel: player.powerLevel,
      shieldEnded: player.newbieShieldEnded,
      now: new Date(getGlobalClock().nowUtc),
    });
    // Counter-hack may shield a newbie; other attacks stay blocked.
    if (shield.protected && !isCounterHack) {
      throw Object.assign(
        new Error(shield.reason ?? "Target is under newbie protection"),
        { statusCode: 403, code: "NEWBIE_PROTECTED" },
      );
    }
    return {
      label: player.label,
      secTarget: player.security,
      dataStock: Math.max(1, Math.min(10, Math.ceil(player.memoryUsed / 10) || 3)),
      money: player.money,
      resolvedId: player.accountId,
    };
  }

  if (targetKind === "company") {
    const world = await resolveWorldTarget(targetId);
    if (world && world.kind === "company") {
      if (isCounterHack) {
        throw Object.assign(
          new Error("Counter-hack on companies only covers your own company"),
          { statusCode: 400, code: "COUNTER_HACK_OWN_COMPANY_ONLY" },
        );
      }
      const secTarget = await resolveTargetSecurity({
        targetKind: "company",
        targetId: world.id,
      });
      return {
        label: world.label,
        secTarget,
        dataStock: world.data_stock,
        money: Number(world.money),
        resolvedId: world.id,
      };
    }
    const playerCo = await resolvePlayerCompanyTarget(targetId);
    if (!playerCo) {
      throw Object.assign(new Error("Target not found"), { statusCode: 404 });
    }
    if (playerCo.ownerAccountId === attackerId) {
      if (!isCounterHack) {
        throw Object.assign(new Error("Cannot target your own company"), {
          statusCode: 400,
        });
      }
    } else if (isCounterHack) {
      throw Object.assign(
        new Error("Counter-hack on companies only covers your own company"),
        { statusCode: 400, code: "COUNTER_HACK_OWN_COMPANY_ONLY" },
      );
    }
    return {
      label: playerCo.label,
      secTarget: playerCo.secTarget,
      dataStock: playerCo.dataStock,
      money: playerCo.cash,
      resolvedId: playerCo.id,
    };
  }

  const world = await resolveWorldTarget(targetId);
  if (!world || world.kind !== targetKind) {
    throw Object.assign(new Error("Target not found"), { statusCode: 404 });
  }
  const secTarget = await resolveTargetSecurity({
    targetKind,
    targetId: world.id,
  });
  return {
    label: world.label,
    secTarget,
    dataStock: world.data_stock,
    money: Number(world.money),
    resolvedId: world.id,
  };
}
