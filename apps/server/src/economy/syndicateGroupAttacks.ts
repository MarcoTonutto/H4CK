/**
 * Syndicate group attacks: recruiting → snapshot/prep → start → settle.
 * Does not consume Parallel Threads. Failures never add heat / Interception.
 */
import {
  actionSuccessChance,
  axisStat,
  bigBlackMarketFee,
  bigBlackMarketSellerPayout,
  hackDurationMinutes,
  isSyndicateGroupAttackHackType,
  isSyndicateGroupAttackHackTypeAvailable,
  npcSalePrice,
  rollSyndicateGroupStealQty,
  scamPacketsConsumed,
  splitGroupAttackMoney,
  SYNDICATE_GROUP_ATTACK_AVAILABLE_HACK_TYPES,
  SYNDICATE_MAX_CONCURRENT_GROUP_ATTACKS,
  syndicateGroupAttackHackTypesForTarget,
  syndicateGroupAttackSlotsForTarget,
  syndicatePrepDurationMs,
  type SyndicateGroupAttackHackType,
  type SyndicateGroupAttackStatus,
  type SyndicateGroupAttackTargetKind,
  type SyndicateGroupAttackView,
  type SyndicateVaultLootShare,
  isSyndicateVaultLootShare,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";
import { debitCompanyOrNationScam } from "../h4ck/outcomes.js";
import { assertTargetAttackable } from "../h4ck/targets.js";
import { createNotification } from "../notifications/service.js";
import { applyMoneyDelta } from "./ledger.js";
import { syndicateInternal } from "./syndicate.js";

const {
  membershipOf,
  loadSyndicate,
  applyVaultDelta,
  countOpenGroupAttacks,
  requireInstalled,
} = syndicateInternal;

function fail(message: string, statusCode: number, code: string): never {
  throw Object.assign(new Error(message), { statusCode, code });
}

function assertHackTypeAvailable(hackType: string): void {
  if (!isSyndicateGroupAttackHackTypeAvailable(hackType)) {
    fail(
      "This group attack type is not available",
      400,
      "GROUP_ATTACK_TYPE_UNAVAILABLE",
    );
  }
}

interface AttackRow {
  id: string;
  syndicate_id: string;
  created_by_account_id: string;
  target_kind: SyndicateGroupAttackTargetKind;
  target_id: string;
  target_label: string;
  hack_type: string;
  status: SyndicateGroupAttackStatus;
  slot_capacity: number;
  snapshot_power: number | null;
  snapshot_speed: number | null;
  snapshot_success_chance: number | null;
  snapshot_duration_min: number | null;
  prep_started_at: Date | null;
  prep_ends_at: Date | null;
  started_at: Date | null;
  ends_at: Date | null;
  settled_at: Date | null;
  money_take: string | null;
  vault_share_pct: number | null;
  data_qty: number | null;
  cancel_reason: string | null;
  created_at: Date;
}

interface SlotRow {
  attack_id: string;
  account_id: string;
  slot_index: number;
  power: number;
  speed: number;
  nick: string | null;
}

async function loadAttack(
  client: PoolClient,
  attackId: string,
): Promise<AttackRow> {
  const { rows } = await client.query<AttackRow>(
    `SELECT id, syndicate_id, created_by_account_id, target_kind, target_id,
            target_label, hack_type, status, slot_capacity,
            snapshot_power, snapshot_speed, snapshot_success_chance,
            snapshot_duration_min, prep_started_at, prep_ends_at,
            started_at, ends_at, settled_at, money_take::text AS money_take,
            vault_share_pct, data_qty, cancel_reason, created_at
     FROM syndicate_group_attacks
     WHERE id = $1`,
    [attackId],
  );
  const row = rows[0];
  if (!row) fail("Group attack not found", 404, "GROUP_ATTACK_NOT_FOUND");
  return row;
}

async function loadSlots(
  client: PoolClient,
  attackId: string,
): Promise<SlotRow[]> {
  const { rows } = await client.query<SlotRow>(
    `SELECT s.attack_id, s.account_id, s.slot_index, s.power, s.speed, p.nick
     FROM syndicate_group_attack_slots s
     LEFT JOIN userfaces_profiles p ON p.account_id = s.account_id
     JOIN accounts a ON a.id = s.account_id
       AND a.anonymized_at IS NULL
     WHERE s.attack_id = $1
     ORDER BY s.slot_index ASC`,
    [attackId],
  );
  return rows;
}

function sumSlotAxes(slots: SlotRow[]): { power: number; speed: number } {
  let power = 0;
  let speed = 0;
  for (const s of slots) {
    power += Number(s.power);
    speed += Number(s.speed);
  }
  return { power, speed };
}

function groupOddsAgainstTarget(opts: {
  power: number;
  speed: number;
  secTarget: number;
  hackType: SyndicateGroupAttackHackType;
  targetKind: SyndicateGroupAttackTargetKind;
}): { successChance: number; durationMin: number } {
  const successChance = actionSuccessChance(
    opts.power,
    opts.secTarget,
    opts.hackType,
  );
  const durationMin = Math.max(
    1,
    Math.ceil(
      hackDurationMinutes({
        hackType: opts.hackType,
        secTarget: opts.secTarget,
        speed: opts.speed,
        targetKind: opts.targetKind,
      }),
    ),
  );
  return { successChance, durationMin };
}

async function toView(
  client: PoolClient,
  attack: AttackRow,
  slots: SlotRow[],
  viewerId: string,
): Promise<SyndicateGroupAttackView> {
  const share = attack.vault_share_pct;
  const vaultSharePct: SyndicateVaultLootShare | null =
    share != null && isSyndicateVaultLootShare(share) ? share : null;

  let groupSuccessChance = attack.snapshot_success_chance;
  let groupDurationMin = attack.snapshot_duration_min;

  // Recruiting: live aggregate from current slots (no personal axes on wire).
  if (attack.status === "recruiting" && slots.length > 0) {
    const { power, speed } = sumSlotAxes(slots);
    try {
      const identity = await assertTargetAttackable(
        attack.created_by_account_id,
        attack.target_kind,
        attack.target_id,
        { hackType: attack.hack_type },
      );
      const odds = groupOddsAgainstTarget({
        power,
        speed,
        secTarget: identity.secTarget,
        hackType: attack.hack_type as SyndicateGroupAttackHackType,
        targetKind: attack.target_kind,
      });
      groupSuccessChance = odds.successChance;
      groupDurationMin = odds.durationMin;
    } catch {
      groupSuccessChance = null;
      groupDurationMin = null;
    }
  }

  return {
    id: attack.id,
    targetKind: attack.target_kind,
    targetId: attack.target_id,
    targetLabel: attack.target_label,
    hackType: attack.hack_type as SyndicateGroupAttackHackType,
    status: attack.status,
    slotCapacity: attack.slot_capacity,
    slotsFilled: slots.length,
    slots: slots.map((s) => ({
      accountId: s.account_id,
      nick: s.nick ?? "unknown",
      slotIndex: s.slot_index,
    })),
    groupSuccessChance,
    groupDurationMin,
    snapshotPower: attack.snapshot_power,
    snapshotSpeed: attack.snapshot_speed,
    snapshotSuccessChance: attack.snapshot_success_chance,
    snapshotDurationMin: attack.snapshot_duration_min,
    prepStartedAt: attack.prep_started_at?.toISOString() ?? null,
    prepEndsAt: attack.prep_ends_at?.toISOString() ?? null,
    startedAt: attack.started_at?.toISOString() ?? null,
    endsAt: attack.ends_at?.toISOString() ?? null,
    settledAt: attack.settled_at?.toISOString() ?? null,
    moneyTake: attack.money_take != null ? Number(attack.money_take) : null,
    vaultSharePct,
    dataQty: attack.data_qty,
    cancelReason: attack.cancel_reason,
    createdByAccountId: attack.created_by_account_id,
    iAmJoined: slots.some((s) => s.account_id === viewerId),
    createdAt: attack.created_at.toISOString(),
  };
}

async function participantAxes(
  client: PoolClient,
  accountId: string,
): Promise<{ power: number; speed: number }> {
  const { rows } = await client.query<{
    has_server: boolean;
    power_level: number;
    speed_level: number;
  }>(
    `SELECT has_server, power_level, speed_level
     FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  const row = rows[0];
  return {
    power: axisStat(Boolean(row?.has_server), Number(row?.power_level ?? 0)),
    speed: axisStat(Boolean(row?.has_server), Number(row?.speed_level ?? 0)),
  };
}

async function accountInOpenAttack(
  client: PoolClient,
  accountId: string,
): Promise<boolean> {
  const { rows } = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n
     FROM syndicate_group_attack_slots s
     JOIN syndicate_group_attacks a ON a.id = s.attack_id
     WHERE s.account_id = $1
       AND a.status IN ('recruiting', 'preparing', 'running')`,
    [accountId],
  );
  return Number(rows[0]?.n ?? 0) > 0;
}

async function rallyLevel(
  client: PoolClient,
  syndicateId: string,
): Promise<number> {
  const { rows } = await client.query<{ level: number }>(
    `SELECT level FROM syndicate_upgrades
     WHERE syndicate_id = $1 AND upgrade_id = 'rally_slot'`,
    [syndicateId],
  );
  return rows[0]?.level ?? 0;
}

async function snapshotAndPrepare(
  client: PoolClient,
  attack: AttackRow,
): Promise<void> {
  const slots = await loadSlots(client, attack.id);
  if (slots.length < attack.slot_capacity) return;

  const { power, speed } = sumSlotAxes(slots);

  const identity = await assertTargetAttackable(
    attack.created_by_account_id,
    attack.target_kind,
    attack.target_id,
    { hackType: attack.hack_type },
  );
  const { successChance: chance, durationMin } = groupOddsAgainstTarget({
    power,
    speed,
    secTarget: identity.secTarget,
    hackType: attack.hack_type as SyndicateGroupAttackHackType,
    targetKind: attack.target_kind,
  });

  const prepMs = syndicatePrepDurationMs(await rallyLevel(client, attack.syndicate_id));
  const prepEnds = new Date(Date.now() + prepMs);

  await client.query(
    `UPDATE syndicate_group_attacks
     SET status = 'preparing',
         snapshot_power = $2,
         snapshot_speed = $3,
         snapshot_success_chance = $4,
         snapshot_duration_min = $5,
         prep_started_at = now(),
         prep_ends_at = $6,
         updated_at = now()
     WHERE id = $1 AND status = 'recruiting'`,
    [attack.id, power, speed, chance, durationMin, prepEnds.toISOString()],
  );
}

async function inventoryQty(
  client: PoolClient,
  syndicateId: string,
  kind: string,
  subjectId: string,
): Promise<number> {
  const { rows } = await client.query<{ qty: number }>(
    `SELECT qty FROM syndicate_data_inventory
     WHERE syndicate_id = $1 AND subject_kind = $2 AND subject_id = $3`,
    [syndicateId, kind, subjectId],
  );
  return rows[0]?.qty ?? 0;
}

async function addInventory(
  client: PoolClient,
  syndicateId: string,
  kind: string,
  subjectId: string,
  label: string,
  qty: number,
): Promise<void> {
  await client.query(
    `INSERT INTO syndicate_data_inventory
       (syndicate_id, subject_kind, subject_id, subject_label, qty)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (syndicate_id, subject_kind, subject_id)
     DO UPDATE SET
       qty = syndicate_data_inventory.qty + EXCLUDED.qty,
       subject_label = EXCLUDED.subject_label,
       updated_at = now()`,
    [syndicateId, kind, subjectId, label, qty],
  );
}

async function consumeInventory(
  client: PoolClient,
  syndicateId: string,
  kind: string,
  subjectId: string,
  qty: number,
): Promise<boolean> {
  const { rows } = await client.query<{ qty: number }>(
    `UPDATE syndicate_data_inventory
     SET qty = qty - $4, updated_at = now()
     WHERE syndicate_id = $1
       AND subject_kind = $2
       AND subject_id = $3
       AND qty >= $4
     RETURNING qty`,
    [syndicateId, kind, subjectId, qty],
  );
  return rows.length > 0;
}

async function notifyLeader(
  client: PoolClient,
  syndicateId: string,
  title: string,
  body: string,
  meta: Record<string, unknown>,
): Promise<void> {
  const syn = await loadSyndicate(client, syndicateId);
  await client.query("SAVEPOINT syndicate_ga_notify");
  try {
    await createNotification(syn.leader_account_id, {
      kind: "syndicate_group_attack",
      title,
      body,
      href: { app: "syndicatecoordinator" },
      meta,
    });
    await client.query("RELEASE SAVEPOINT syndicate_ga_notify");
  } catch {
    await client.query("ROLLBACK TO SAVEPOINT syndicate_ga_notify");
  }
}

async function cancelAttack(
  client: PoolClient,
  attackId: string,
  reason: string,
): Promise<void> {
  await client.query(
    `UPDATE syndicate_group_attacks
     SET status = 'cancelled',
         cancel_reason = $2,
         settled_at = now(),
         updated_at = now()
     WHERE id = $1
       AND status IN ('recruiting', 'preparing')`,
    [attackId, reason],
  );
  await client.query(
    `DELETE FROM syndicate_group_attack_slots WHERE attack_id = $1`,
    [attackId],
  );
}

/** Attacks opened before their type was blocked stop before any charge. */
async function cancelUnavailableAttack(
  client: PoolClient,
  attack: { id: string; syndicate_id: string; target_label: string },
): Promise<void> {
  await cancelAttack(client, attack.id, "hack_type_unavailable");
  await notifyLeader(
    client,
    attack.syndicate_id,
    "Group attack cancelled",
    `This group attack type is no longer available. The attack on ${attack.target_label} was cancelled at no cost.`,
    { attackId: attack.id, reason: "hack_type_unavailable" },
  );
}

export async function listSyndicateGroupAttacks(
  accountId: string,
): Promise<SyndicateGroupAttackView[]> {
  await requireInstalled(accountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const me = await membershipOf(client, accountId);
    if (!me) fail("Not in a syndicate", 404, "NOT_IN_SYNDICATE");
    const { rows } = await client.query<AttackRow>(
      `SELECT id, syndicate_id, created_by_account_id, target_kind, target_id,
              target_label, hack_type, status, slot_capacity,
              snapshot_power, snapshot_speed, snapshot_success_chance,
              snapshot_duration_min, prep_started_at, prep_ends_at,
              started_at, ends_at, settled_at, money_take::text AS money_take,
              vault_share_pct, data_qty, cancel_reason, created_at
       FROM syndicate_group_attacks
       WHERE syndicate_id = $1
         AND status <> 'cancelled'
         AND (hack_type = ANY($2::text[]) OR status = 'running')
         AND (
           status IN ('recruiting', 'preparing', 'running')
           OR settled_at > now() - interval '7 days'
         )
       ORDER BY created_at DESC
       LIMIT 40`,
      [me.syndicate_id, [...SYNDICATE_GROUP_ATTACK_AVAILABLE_HACK_TYPES]],
    );
    const views: SyndicateGroupAttackView[] = [];
    for (const row of rows) {
      const slots = await loadSlots(client, row.id);
      views.push(await toView(client, row, slots, accountId));
    }
    await client.query("COMMIT");
    return views;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function createSyndicateGroupAttack(
  accountId: string,
  input: {
    targetKind: SyndicateGroupAttackTargetKind;
    targetId: string;
    hackType: string;
  },
): Promise<SyndicateGroupAttackView> {
  await requireInstalled(accountId);
  if (
    input.targetKind !== "company" &&
    input.targetKind !== "state"
  ) {
    fail("Group attacks only target companies or nations", 400, "BAD_TARGET_KIND");
  }
  if (!isSyndicateGroupAttackHackType(input.hackType)) {
    fail("Hack type not allowed for group attacks", 400, "BAD_HACK_TYPE");
  }
  assertHackTypeAvailable(input.hackType);
  const hackType: SyndicateGroupAttackHackType = input.hackType;
  const allowed = syndicateGroupAttackHackTypesForTarget(input.targetKind);
  if (!allowed.includes(hackType)) {
    fail(
      "Hack type not valid for this target kind",
      400,
      "HACK_TYPE_TARGET_MISMATCH",
    );
  }

  const slotsNeeded = syndicateGroupAttackSlotsForTarget(input.targetKind);
  if (slotsNeeded == null) {
    fail("Unsupported target kind", 400, "BAD_TARGET_KIND");
  }

  const identity = await assertTargetAttackable(
    accountId,
    input.targetKind,
    input.targetId,
    { hackType },
  );

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const me = await membershipOf(client, accountId);
    if (!me || (me.role !== "leader" && me.role !== "vice")) {
      fail(
        "Only the leader or Vice can open a group attack",
        403,
        "SYNDICATE_FORBIDDEN",
      );
    }

    const open = await countOpenGroupAttacks(client, me.syndicate_id);
    if (open >= SYNDICATE_MAX_CONCURRENT_GROUP_ATTACKS) {
      fail("Too many open group attacks", 409, "GROUP_ATTACK_CAP");
    }

    // Same target may have multiple open group attacks (each settles alone).
    // Cap and one-attack-per-member still apply.

    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO syndicate_group_attacks (
         syndicate_id, created_by_account_id, target_kind, target_id,
         target_label, hack_type, status, slot_capacity
       ) VALUES ($1, $2, $3, $4, $5, $6, 'recruiting', $7)
       RETURNING id`,
      [
        me.syndicate_id,
        accountId,
        input.targetKind,
        identity.resolvedId,
        identity.label,
        hackType,
        slotsNeeded,
      ],
    );
    const attackId = rows[0]!.id;
    const attack = await loadAttack(client, attackId);
    const view = await toView(client, attack, [], accountId);
    await client.query("COMMIT");
    return view;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function joinSyndicateGroupAttack(
  accountId: string,
  attackId: string,
): Promise<SyndicateGroupAttackView> {
  await requireInstalled(accountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const me = await membershipOf(client, accountId);
    if (!me) fail("Not in a syndicate", 404, "NOT_IN_SYNDICATE");
    if (await accountInOpenAttack(client, accountId)) {
      fail(
        "Already in another group attack",
        409,
        "ALREADY_IN_GROUP_ATTACK",
      );
    }

    const attack = await loadAttack(client, attackId);
    if (attack.syndicate_id !== me.syndicate_id) {
      fail("Group attack not found", 404, "GROUP_ATTACK_NOT_FOUND");
    }
    if (attack.status !== "recruiting") {
      fail("Attack is not recruiting", 409, "NOT_RECRUITING");
    }
    assertHackTypeAvailable(attack.hack_type);

    const slots = await loadSlots(client, attackId);
    if (slots.length >= attack.slot_capacity) {
      fail("Attack slots are full", 409, "SLOTS_FULL");
    }

    const axes = await participantAxes(client, accountId);
    await client.query(
      `INSERT INTO syndicate_group_attack_slots
         (attack_id, account_id, slot_index, power, speed)
       VALUES ($1, $2, $3, $4, $5)`,
      [attackId, accountId, slots.length, axes.power, axes.speed],
    );

    const refreshed = await loadAttack(client, attackId);
    await snapshotAndPrepare(client, refreshed);
    const finalAttack = await loadAttack(client, attackId);
    const finalSlots = await loadSlots(client, attackId);
    const view = await toView(client, finalAttack, finalSlots, accountId);
    await client.query("COMMIT");
    return view;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function leaveSyndicateGroupAttack(
  accountId: string,
  attackId: string,
): Promise<SyndicateGroupAttackView> {
  await requireInstalled(accountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const attack = await loadAttack(client, attackId);
    if (attack.status !== "recruiting") {
      fail(
        "Cannot leave after preparation starts",
        409,
        "SYNDICATE_PREP_LOCK",
      );
    }
    const me = await membershipOf(client, accountId);
    if (!me || me.syndicate_id !== attack.syndicate_id) {
      fail("Not in this syndicate", 404, "NOT_IN_SYNDICATE");
    }

    const remainingBefore = await loadSlots(client, attackId);
    const keep = remainingBefore.filter((s) => s.account_id !== accountId);
    await client.query(
      `DELETE FROM syndicate_group_attack_slots WHERE attack_id = $1`,
      [attackId],
    );
    for (let i = 0; i < keep.length; i++) {
      const s = keep[i]!;
      await client.query(
        `INSERT INTO syndicate_group_attack_slots
           (attack_id, account_id, slot_index, power, speed)
         VALUES ($1, $2, $3, $4, $5)`,
        [attackId, s.account_id, i, s.power, s.speed],
      );
    }

    const finalAttack = await loadAttack(client, attackId);
    const finalSlots = await loadSlots(client, attackId);
    const view = await toView(client, finalAttack, finalSlots, accountId);
    await client.query("COMMIT");
    return view;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function cancelSyndicateGroupAttack(
  accountId: string,
  attackId: string,
): Promise<{ ok: true }> {
  await requireInstalled(accountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const me = await membershipOf(client, accountId);
    if (!me || (me.role !== "leader" && me.role !== "vice")) {
      fail(
        "Only the leader or Vice can cancel a group attack",
        403,
        "SYNDICATE_FORBIDDEN",
      );
    }
    const attack = await loadAttack(client, attackId);
    if (attack.syndicate_id !== me.syndicate_id) {
      fail("Group attack not found", 404, "GROUP_ATTACK_NOT_FOUND");
    }
    if (
      attack.status !== "recruiting" &&
      attack.status !== "preparing"
    ) {
      fail("Cannot cancel a running or finished attack", 409, "NOT_CANCELLABLE");
    }
    await cancelAttack(client, attackId, "cancelled_by_officer");
    await client.query("COMMIT");
    return { ok: true };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function startPreparedAttack(
  client: PoolClient,
  attack: AttackRow,
): Promise<void> {
  if (!isSyndicateGroupAttackHackTypeAvailable(attack.hack_type)) {
    await cancelUnavailableAttack(client, attack);
    return;
  }
  await loadSyndicate(client, attack.syndicate_id);
  const needsScamData = attack.hack_type === "scam";

  let scamReservedQty = 0;
  if (needsScamData) {
    const have = await inventoryQty(
      client,
      attack.syndicate_id,
      attack.target_kind,
      attack.target_id,
    );
    scamReservedQty = scamPacketsConsumed(have);
    if (scamReservedQty < 1) {
      await cancelAttack(client, attack.id, "insufficient_data");
      await notifyLeader(
        client,
        attack.syndicate_id,
        "Group attack cancelled",
        `Not enough shared data to start the scam on ${attack.target_label}.`,
        { attackId: attack.id, reason: "insufficient_data" },
      );
      return;
    }
  }

  if (needsScamData) {
    const ok = await consumeInventory(
      client,
      attack.syndicate_id,
      attack.target_kind,
      attack.target_id,
      scamReservedQty,
    );
    if (!ok) {
      await cancelAttack(client, attack.id, "insufficient_data");
      await notifyLeader(
        client,
        attack.syndicate_id,
        "Group attack cancelled",
        `Not enough shared data to start the scam on ${attack.target_label}.`,
        { attackId: attack.id, reason: "insufficient_data" },
      );
      return;
    }
  }

  const durationMin = attack.snapshot_duration_min ?? 120;
  const ends = new Date(Date.now() + durationMin * 60_000);
  await client.query(
    `UPDATE syndicate_group_attacks
     SET status = 'running',
         started_at = now(),
         ends_at = $2,
         data_qty = CASE WHEN $3::int > 0 THEN $3 ELSE data_qty END,
         updated_at = now()
     WHERE id = $1 AND status = 'preparing'`,
    [attack.id, ends.toISOString(), scamReservedQty],
  );
}

async function settleRunningAttack(
  client: PoolClient,
  attack: AttackRow,
): Promise<boolean> {
  const chance = Number(attack.snapshot_success_chance ?? 0);
  const success = Math.random() < chance;
  const slots = await loadSlots(client, attack.id);
  const syn = await loadSyndicate(client, attack.syndicate_id);
  const sharePct: SyndicateVaultLootShare = isSyndicateVaultLootShare(
    syn.vault_loot_share_pct,
  )
    ? syn.vault_loot_share_pct
    : 0;

  if (!success) {
    // No heat / Interception on group-attack failure.
    // Scam data reserved at start returns to shared inventory.
    if (
      attack.hack_type === "scam" &&
      attack.data_qty != null &&
      attack.data_qty > 0
    ) {
      await addInventory(
        client,
        attack.syndicate_id,
        attack.target_kind,
        attack.target_id,
        attack.target_label,
        attack.data_qty,
      );
    }
    await client.query(
      `UPDATE syndicate_group_attacks
       SET status = 'failed',
           settled_at = now(),
           vault_share_pct = $2,
           updated_at = now()
       WHERE id = $1`,
      [attack.id, sharePct],
    );
    return false;
  }

  let moneyTake = 0;
  let dataQty: number | null = null;

  if (attack.hack_type === "steal_data") {
    dataQty = rollSyndicateGroupStealQty();
    await addInventory(
      client,
      attack.syndicate_id,
      attack.target_kind,
      attack.target_id,
      attack.target_label,
      dataQty,
    );
  } else if (attack.hack_type === "scam") {
    // Use every shared packet on this subject, up to the Scam cap.
    // Reserved at start (data_qty). Fallback for attacks already running
    // before reservation: consume live inventory at settle.
    const reservedQty =
      attack.data_qty != null && attack.data_qty > 0
        ? scamPacketsConsumed(attack.data_qty)
        : 0;
    let packetQty = reservedQty;
    if (packetQty < 1) {
      const have = await inventoryQty(
        client,
        attack.syndicate_id,
        attack.target_kind,
        attack.target_id,
      );
      packetQty = scamPacketsConsumed(have);
    }

    // Personal hacks lock the wallet before the target; keep that order.
    if (slots.length > 0) {
      await client.query(
        `SELECT 1 FROM player_state
         WHERE account_id = ANY($1::uuid[])
         ORDER BY account_id
         FOR UPDATE`,
        [slots.map((s) => s.account_id)],
      );
    }
    const debit = await debitCompanyOrNationScam(
      client,
      attack.target_kind,
      attack.target_id,
      packetQty,
      `Scammed by group attack ${attack.id.slice(0, 8)}`,
    );
    if (!debit) {
      // The target is gone, so the reserved data goes back to the vault.
      if (reservedQty > 0) {
        await addInventory(
          client,
          attack.syndicate_id,
          attack.target_kind,
          attack.target_id,
          attack.target_label,
          reservedQty,
        );
      }
      packetQty = 0;
    } else if (reservedQty < 1 && packetQty >= 1) {
      await consumeInventory(
        client,
        attack.syndicate_id,
        attack.target_kind,
        attack.target_id,
        packetQty,
      );
    }
    dataQty = packetQty > 0 ? packetQty : null;
    moneyTake = debit?.take ?? 0;
    if (moneyTake > 0) {
      const split = splitGroupAttackMoney(
        moneyTake,
        sharePct,
        Math.max(1, slots.length),
      );
      if (split.vault > 0) {
        await applyVaultDelta(
          client,
          attack.syndicate_id,
          split.vault,
          "group_attack_loot",
          `Group scam vault share on ${attack.target_label}`,
          null,
        );
      }
      // Remainder coins stay burned (not assigned) to keep split fair.
      for (const s of slots) {
        if (split.each > 0) {
          await applyMoneyDelta(
            client,
            s.account_id,
            split.each,
            "syndicate_group_loot",
            `Group scam share: ${attack.target_label}`,
          );
        }
      }
    }
  } else {
    // Only attacks that were already running when their type was blocked.
    moneyTake = 0;
  }

  await client.query(
    `UPDATE syndicate_group_attacks
     SET status = 'succeeded',
         settled_at = now(),
         money_take = $2,
         vault_share_pct = $3,
         data_qty = $4,
         updated_at = now()
     WHERE id = $1`,
    [attack.id, moneyTake, sharePct, dataQty],
  );
  return true;
}

/** Advance preparing → running and running → settled. */
export async function tickSyndicateGroupAttacks(): Promise<{
  started: number;
  settled: number;
  cancelled: number;
}> {
  let started = 0;
  let settled = 0;
  let cancelled = 0;
  const succeededAttackIds: string[] = [];
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: unavailable } = await client.query<{
      id: string;
      syndicate_id: string;
      target_label: string;
    }>(
      `SELECT id, syndicate_id, target_label
       FROM syndicate_group_attacks
       WHERE status IN ('recruiting', 'preparing')
         AND hack_type <> ALL($1::text[])
       FOR UPDATE SKIP LOCKED`,
      [[...SYNDICATE_GROUP_ATTACK_AVAILABLE_HACK_TYPES]],
    );
    for (const row of unavailable) {
      await cancelUnavailableAttack(client, row);
      cancelled += 1;
    }

    const { rows: prep } = await client.query<AttackRow>(
      `SELECT id, syndicate_id, created_by_account_id, target_kind, target_id,
              target_label, hack_type, status, slot_capacity,
              snapshot_power, snapshot_speed, snapshot_success_chance,
              snapshot_duration_min, prep_started_at, prep_ends_at,
              started_at, ends_at, settled_at, money_take::text AS money_take,
              vault_share_pct, data_qty, cancel_reason, created_at
       FROM syndicate_group_attacks
       WHERE status = 'preparing' AND prep_ends_at <= now()
       FOR UPDATE SKIP LOCKED`,
    );
    for (const row of prep) {
      const before = row.status;
      await startPreparedAttack(client, row);
      const after = await loadAttack(client, row.id);
      if (after.status === "running") started += 1;
      else if (after.status === "cancelled" && before === "preparing") {
        cancelled += 1;
      }
    }

    const { rows: running } = await client.query<AttackRow>(
      `SELECT id, syndicate_id, created_by_account_id, target_kind, target_id,
              target_label, hack_type, status, slot_capacity,
              snapshot_power, snapshot_speed, snapshot_success_chance,
              snapshot_duration_min, prep_started_at, prep_ends_at,
              started_at, ends_at, settled_at, money_take::text AS money_take,
              vault_share_pct, data_qty, cancel_reason, created_at
       FROM syndicate_group_attacks
       WHERE status = 'running' AND ends_at <= now()
       FOR UPDATE SKIP LOCKED`,
    );
    for (const row of running) {
      const ok = await settleRunningAttack(client, row);
      settled += 1;
      if (ok) succeededAttackIds.push(row.id);
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  if (succeededAttackIds.length > 0) {
    try {
      const { maybeGrantAmarketPlayDrop } = await import("./amarket.js");
      const { rows } = await pool.query<{ account_id: string }>(
        `SELECT DISTINCT account_id
         FROM syndicate_group_attack_slots
         WHERE attack_id = ANY($1::uuid[])`,
        [succeededAttackIds],
      );
      for (const row of rows) {
        try {
          await maybeGrantAmarketPlayDrop(row.account_id, "group_hack");
        } catch {
          /* Amarket optional / pre-migration */
        }
      }
    } catch {
      /* slot table or Amarket missing */
    }
  }

  return { started, settled, cancelled };
}

/** Leader sells shared inventory on BigBlackMarket (NPC price); proceeds to vault. */
export async function sellSyndicateInventory(
  accountId: string,
  input: { subjectKind: string; subjectId: string; qty: number },
): Promise<{ ok: true; gross: number; fee: number; net: number; vaultMoney: number }> {
  await requireInstalled(accountId);
  if (!Number.isInteger(input.qty) || input.qty < 1) {
    fail("qty must be a positive integer", 400, "INVALID_QTY");
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const me = await membershipOf(client, accountId);
    if (!me || me.role !== "leader") {
      fail("Only the leader can sell shared data", 403, "SYNDICATE_FORBIDDEN");
    }
    const installedMarket = await client.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM installed_apps
       WHERE account_id = $1 AND app_id = 'bigblackmarket'`,
      [accountId],
    );
    if (Number(installedMarket.rows[0]?.n ?? 0) === 0) {
      fail(
        "Install BigBlackMarket to sell syndicate data",
        403,
        "MARKET_NOT_INSTALLED",
      );
    }

    const ok = await consumeInventory(
      client,
      me.syndicate_id,
      input.subjectKind,
      input.subjectId,
      input.qty,
    );
    if (!ok) {
      fail("Not enough shared data", 400, "INSUFFICIENT_DATA");
    }

    const gross = npcSalePrice(input.qty);
    const fee = bigBlackMarketFee(gross);
    const net = bigBlackMarketSellerPayout(gross);
    const vaultMoney = await applyVaultDelta(
      client,
      me.syndicate_id,
      net,
      "inventory_sale",
      `Sold ${input.qty} shared data (fee ${fee})`,
      accountId,
    );
    await client.query("COMMIT");
    return { ok: true, gross, fee, net, vaultMoney };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
