/** Apply steal, scam, disinfo, and hidden-port success outcomes inside an open transaction. */
import {
  assertSectorId,
  computeScamTake,
  HIDDEN_PORT_DURATION_MULT,
  HIDDEN_PORT_EFFECT_MS,
  HIDDEN_PORT_SUCCESS_CHANCE_CAP,
  HIDDEN_PORT_SUCCESS_DELTA_PP,
  BLOCK_SERVICES_EFFECT_MS,
  BLOCK_SERVICES_INCOME_REDUCTION_PCT,
  COUNTER_HACK_DURATION_ADD,
  COUNTER_HACK_EFFECT_MS,
  COUNTER_HACK_SUCCESS_DELTA_PP,
  COUNTER_HACK_SUCCESS_FLOOR,
  ELECTORAL_DISINFO_SHIFT_MULT,
  ELECTORAL_INTERFERENCE_EFFECT_MS,
  SABOTAGE_EFFECT_MS,
  SABOTAGE_INCOME_REDUCTION_PCT,
  SABOTAGE_PACKETS_CONSUMED,
  electoralDisinfoShiftMultiplier,
  isIndustrySectorId,
  nationIdFromStateTargetId,
  clampCrawlerDataYieldLevel,
  rollStealPacketQty,
  scamPctFromPackets,
  worldCompanyAvailableMoney,
  worldNpcTargetAvailableMoney,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { applyCompanyCashDelta } from "../economy/entrepeniour.js";
import { applyThinLootToStealQty } from "../economy/virusEffects.js";
import { applyMoneyDelta } from "../economy/ledger.js";
import { applyDisinfoPreferenceShift } from "../economy/nationPrefs.js";
import type { MemoryRow } from "../economy/memory.js";
import {
  consumeReservedPacketsForJob,
  insertStolenPacket,
  lockReservedPacketsForJob,
  sumHeldDataQtyOnSubject,
} from "./packets.js";
import {
  cancelActiveTemporaryEffectsOfType,
  findActiveCounterHack,
  insertTemporaryEffect,
  listActiveTemporaryEffects,
  lockCounterHackSubject,
} from "./temporaryEffects.js";
import { newPlayerScamExceedsAtSettle } from "./newPlayerScamLimit.js";
import type { HackJobRow } from "./types.js";

/**
 * Plant one Counter-hack shield on a player or company subject.
 * If a shield is already active, the new success does not add a second
 * shield and does not refresh the existing expiry.
 */
export async function applyCounterHackSuccess(
  client: PoolClient,
  job: HackJobRow,
): Promise<Record<string, unknown>> {
  if (job.target_kind !== "player" && job.target_kind !== "company") {
    return {
      ok: false,
      reason: "Counter-hack only works on players or companies",
    };
  }
  await lockCounterHackSubject(client, job.target_kind, job.target_id);
  const existing = await findActiveCounterHack(
    job.target_kind,
    job.target_id,
    client,
  );
  if (existing) {
    return {
      ok: true,
      shieldPlaced: false,
      alreadyActive: true,
      reason: "This target already has an active Counter-hack shield",
      effectExpiresAt: existing.expiresAt,
      successChanceDeltaPp: COUNTER_HACK_SUCCESS_DELTA_PP,
      successChanceFloor: COUNTER_HACK_SUCCESS_FLOOR,
      durationAdd: COUNTER_HACK_DURATION_ADD,
    };
  }
  const expiresAt = new Date(Date.now() + COUNTER_HACK_EFFECT_MS);
  try {
    const effect = await insertTemporaryEffect(
      {
        subjectKind: job.target_kind,
        subjectId: job.target_id,
        effectType: "counter_hack",
        sourceAccountId: job.attacker_id,
        sourceJobId: job.id,
        payload: {
          successChanceDeltaPp: COUNTER_HACK_SUCCESS_DELTA_PP,
          successChanceFloor: COUNTER_HACK_SUCCESS_FLOOR,
          durationAdd: COUNTER_HACK_DURATION_ADD,
        },
        expiresAt,
      },
      client,
    );
    return {
      ok: true,
      shieldPlaced: true,
      alreadyActive: false,
      effectId: effect.id,
      effectExpiresAt: effect.expiresAt,
      successChanceDeltaPp: COUNTER_HACK_SUCCESS_DELTA_PP,
      successChanceFloor: COUNTER_HACK_SUCCESS_FLOOR,
      durationAdd: COUNTER_HACK_DURATION_ADD,
    };
  } catch (err) {
    const code =
      err && typeof err === "object" && "code" in err
        ? String((err as { code?: unknown }).code)
        : "";
    if (code !== "23505") throw err;
    const raced = await findActiveCounterHack(
      job.target_kind,
      job.target_id,
      client,
    );
    return {
      ok: true,
      shieldPlaced: false,
      alreadyActive: true,
      reason: "This target already has an active Counter-hack shield",
      effectExpiresAt: raced?.expiresAt ?? null,
      successChanceDeltaPp: COUNTER_HACK_SUCCESS_DELTA_PP,
      successChanceFloor: COUNTER_HACK_SUCCESS_FLOOR,
      durationAdd: COUNTER_HACK_DURATION_ADD,
    };
  }
}

/** Plant / refresh an attacker-scoped Electoral Interference buff on a nation. */
export async function applyElectoralInterferenceSuccess(
  client: PoolClient,
  job: HackJobRow,
): Promise<Record<string, unknown>> {
  if (job.target_kind !== "state") {
    return {
      ok: false,
      reason: "Electoral Interference only works on nations",
    };
  }
  await cancelActiveTemporaryEffectsOfType(
    {
      subjectKind: "state",
      subjectId: job.target_id,
      effectType: "electoral_interference",
      sourceAccountId: job.attacker_id,
    },
    client,
  );
  const expiresAt = new Date(Date.now() + ELECTORAL_INTERFERENCE_EFFECT_MS);
  const effect = await insertTemporaryEffect(
    {
      subjectKind: "state",
      subjectId: job.target_id,
      effectType: "electoral_interference",
      sourceAccountId: job.attacker_id,
      sourceJobId: job.id,
      payload: {
        disinfoShiftMult: ELECTORAL_DISINFO_SHIFT_MULT,
        attackerScoped: true,
      },
      expiresAt,
    },
    client,
  );
  return {
    ok: true,
    effectId: effect.id,
    effectExpiresAt: effect.expiresAt,
    disinfoShiftMult: ELECTORAL_DISINFO_SHIFT_MULT,
  };
}

/** Stack a Block Services effect on a nation (state target). */
export async function applyBlockServicesSuccess(
  client: PoolClient,
  job: HackJobRow,
): Promise<Record<string, unknown>> {
  if (job.target_kind !== "state") {
    return { ok: false, reason: "Block Services only works on nations" };
  }
  const expiresAt = new Date(Date.now() + BLOCK_SERVICES_EFFECT_MS);
  const effect = await insertTemporaryEffect(
    {
      subjectKind: "state",
      subjectId: job.target_id,
      effectType: "block_services",
      sourceAccountId: job.attacker_id,
      sourceJobId: job.id,
      payload: {
        incomeReductionPct: BLOCK_SERVICES_INCOME_REDUCTION_PCT,
      },
      expiresAt,
    },
    client,
  );
  return {
    ok: true,
    effectId: effect.id,
    effectExpiresAt: effect.expiresAt,
    incomeReductionPct: BLOCK_SERVICES_INCOME_REDUCTION_PCT,
  };
}

/** Plant / refresh an attacker-scoped Hidden Port buff on the subject. */
export async function applyHiddenPortSuccess(
  client: PoolClient,
  job: HackJobRow,
): Promise<Record<string, unknown>> {
  await cancelActiveTemporaryEffectsOfType(
    {
      subjectKind: job.target_kind,
      subjectId: job.target_id,
      effectType: "hidden_port",
      sourceAccountId: job.attacker_id,
    },
    client,
  );
  const expiresAt = new Date(Date.now() + HIDDEN_PORT_EFFECT_MS);
  const effect = await insertTemporaryEffect(
    {
      subjectKind: job.target_kind,
      subjectId: job.target_id,
      effectType: "hidden_port",
      sourceAccountId: job.attacker_id,
      sourceJobId: job.id,
      payload: {
        successChanceDeltaPp: HIDDEN_PORT_SUCCESS_DELTA_PP,
        durationMult: HIDDEN_PORT_DURATION_MULT,
        attackerScoped: true,
        successChanceCap: HIDDEN_PORT_SUCCESS_CHANCE_CAP,
      },
      expiresAt,
    },
    client,
  );
  return {
    ok: true,
    effectId: effect.id,
    effectExpiresAt: effect.expiresAt,
    successChanceDeltaPp: HIDDEN_PORT_SUCCESS_DELTA_PP,
    durationMult: HIDDEN_PORT_DURATION_MULT,
    successChanceCap: HIDDEN_PORT_SUCCESS_CHANCE_CAP,
  };
}

/**
 * Stack a production sabotage effect on a company (player or seed).
 * Consumes the data reserved at job start ({@link SABOTAGE_PACKETS_CONSUMED}).
 */
export async function applySabotageSuccess(
  client: PoolClient,
  job: HackJobRow,
  attacker: MemoryRow,
): Promise<Record<string, unknown>> {
  if (job.target_kind !== "company") {
    return { ok: false, reason: "Sabotage only works on companies" };
  }

  const reservedQty = Math.max(0, Math.floor(job.reserved_packet_qty ?? 0));
  const lockedPackets = await lockReservedPacketsForJob(client, job.id);
  const packetsHeld = lockedPackets.reduce((sum, p) => sum + p.qty, 0);
  if (
    reservedQty < SABOTAGE_PACKETS_CONSUMED ||
    packetsHeld < SABOTAGE_PACKETS_CONSUMED
  ) {
    // Soft-fail after a successful roll: prepaid money is refunded in finishJob.
    return {
      ok: false,
      reason: `Need ${SABOTAGE_PACKETS_CONSUMED} data on this company`,
      packetsHeld,
      reservedPacketQty: reservedQty,
      refundSabotageCost: true,
    };
  }

  const packetsConsumed = await consumeReservedPacketsForJob(
    client,
    job.attacker_id,
    job.id,
  );

  // Keep attacker memory row roughly in sync for callers that reuse it.
  attacker.memory_used = Math.max(
    0,
    Number(attacker.memory_used) - packetsConsumed,
  );

  const expiresAt = new Date(Date.now() + SABOTAGE_EFFECT_MS);
  const effect = await insertTemporaryEffect(
    {
      subjectKind: "company",
      subjectId: job.target_id,
      effectType: "sabotage",
      sourceAccountId: job.attacker_id,
      sourceJobId: job.id,
      payload: {
        incomeReductionPct: SABOTAGE_INCOME_REDUCTION_PCT,
      },
      expiresAt,
    },
    client,
  );

  return {
    ok: true,
    effectId: effect.id,
    effectExpiresAt: effect.expiresAt,
    incomeReductionPct: SABOTAGE_INCOME_REDUCTION_PCT,
    packetsConsumed,
    packetsHeld: reservedQty,
  };
}

export async function applyDisinfoSuccess(
  client: PoolClient,
  job: HackJobRow,
): Promise<Record<string, unknown>> {
  const nationId = nationIdFromStateTargetId(job.target_id);
  if (!nationId) {
    return { ok: false, reason: "Unknown nation", shiftPct: 0 };
  }
  if (
    !job.disinfo_sector_id ||
    !isIndustrySectorId(job.disinfo_sector_id) ||
    (job.disinfo_direction !== "up" && job.disinfo_direction !== "down")
  ) {
    return { ok: false, reason: "Disinfo payload missing", shiftPct: 0 };
  }
  const sectorId = assertSectorId(job.disinfo_sector_id);
  const direction = job.disinfo_direction;
  // Only state-subject packets on this nation count (not company/player loot).
  const dataQty = await sumHeldDataQtyOnSubject(
    job.attacker_id,
    "state",
    job.target_id,
  );
  const effects = await listActiveTemporaryEffects(
    "state",
    job.target_id,
    client,
  );
  const shiftMult = electoralDisinfoShiftMultiplier(effects, job.attacker_id);
  const shifted = await applyDisinfoPreferenceShift(client, {
    nationId,
    sectorId,
    direction,
    dataQty,
    shiftMult,
  });
  return {
    ok: true,
    nationId,
    sectorId,
    direction,
    dataQty: shifted.dataQty,
    shiftPct: shifted.shiftPct,
    shiftMult,
    preferenceBefore: shifted.before,
    preferenceAfter: shifted.after,
    packetsConsumed: false,
  };
}

export async function applyStealSuccess(
  client: PoolClient,
  job: HackJobRow,
  mem: MemoryRow,
): Promise<Record<string, unknown>> {
  const free = mem.memory_cap - mem.memory_used;
  if (free < 1) {
    return {
      ok: false,
      reason: "Disk filled before completion. No data copied",
      qty: 0,
    };
  }

  // Personal steal uses ServerHub Data Yield. A crawler steal uses that
  // crawler's Data Yield and never reads the server level.
  // Syndicate group steal uses its own roll and never calls this path.
  let lootLevel = 0;
  if (job.helper_id) {
    const { rows: helperRows } = await client.query<{
      data_yield_level: number;
    }>(`SELECT data_yield_level FROM ai_helpers WHERE id = $1`, [job.helper_id]);
    lootLevel = clampCrawlerDataYieldLevel(
      Number(helperRows[0]?.data_yield_level ?? 1),
    );
  } else if (job.agent_id) {
    const { rows: crawlerRows } = await client.query<{
      data_yield_level: number;
    }>(`SELECT data_yield_level FROM ai_agents WHERE id = $1`, [job.agent_id]);
    lootLevel = clampCrawlerDataYieldLevel(
      Number(crawlerRows[0]?.data_yield_level ?? 1),
    );
  } else {
    const { rows: lootRows } = await client.query<{ loot_level: number }>(
      `SELECT loot_level FROM player_state WHERE account_id = $1`,
      [job.attacker_id],
    );
    lootLevel = Number(lootRows[0]?.loot_level ?? 0);
  }
  const rolledQty = rollStealPacketQty(lootLevel);
  const desiredQty = await applyThinLootToStealQty(
    job.attacker_id,
    rolledQty,
    client,
  );
  const qty = Math.min(desiredQty, free);

  const packet = await insertStolenPacket(client, {
    ownerAccountId: job.attacker_id,
    subjectKind: job.target_kind,
    subjectId: job.target_id,
    subjectLabel: job.target_label,
    qty,
    missionId: job.mission_id,
  });

  await client.query(
    `UPDATE player_state
     SET memory_used = memory_used + $2,
         updated_at = now()
     WHERE account_id = $1`,
    [job.attacker_id, qty],
  );

  // Victim stock is NOT reduced (architecture D8).
  return {
    ok: true,
    qty,
    packetId: packet.id,
    subjectLabel: job.target_label,
  };
}

/**
 * Compute a Scam take on a company or nation and remove it from the target.
 * Shared by personal and Syndicate Coordinator group Scams.
 * Returns null when the target no longer exists.
 */
export async function debitCompanyOrNationScam(
  client: PoolClient,
  targetKind: "company" | "state",
  targetId: string,
  packetsHeld: number,
  memo: string,
): Promise<{
  take: number;
  victimBalanceBefore: number;
  infiniteBalance: boolean;
} | null> {
  if (targetKind === "company") {
    const { rows: worldRows } = await client.query<{
      money: string;
      sec_rating: number;
    }>(
      `SELECT money::text, sec_rating FROM world_targets
       WHERE id = $1 FOR UPDATE`,
      [targetId],
    );
    const world = worldRows[0];
    if (world) {
      // Seeded world company: available money from security; never depleted.
      const victimBalanceBefore = worldCompanyAvailableMoney(world.sec_rating);
      return {
        take: computeScamTake(victimBalanceBefore, packetsHeld),
        victimBalanceBefore,
        infiniteBalance: true,
      };
    }
    const { rows: coRows } = await client.query<{ cash: string }>(
      `SELECT cash::text FROM player_companies
       WHERE id = $1::uuid FOR UPDATE`,
      [targetId],
    );
    const company = coRows[0];
    if (!company) return null;
    // Player company: available cash (still depletes).
    const victimBalanceBefore = Number(company.cash);
    const take = computeScamTake(victimBalanceBefore, packetsHeld);
    if (take > 0) {
      await applyCompanyCashDelta(client, targetId, -take, "scam_loss", memo);
    }
    return { take, victimBalanceBefore, infiniteBalance: false };
  }

  // Nation/state: available money depletes; daily recharge restores.
  const { rows } = await client.query<{ money: string }>(
    `SELECT money::text FROM world_targets WHERE id = $1 FOR UPDATE`,
    [targetId],
  );
  const world = rows[0];
  if (!world) return null;
  const victimBalanceBefore = Number(world.money);
  const take = computeScamTake(victimBalanceBefore, packetsHeld);
  if (take > 0) {
    await client.query(
      `UPDATE world_targets SET money = money - $2 WHERE id = $1`,
      [targetId, take],
    );
  }
  return { take, victimBalanceBefore, infiniteBalance: false };
}

export async function applyScamSuccess(
  client: PoolClient,
  job: HackJobRow,
  _attackerHasServer: boolean,
): Promise<Record<string, unknown>> {
  void _attackerHasServer;

  // Quantity frozen at start (reserved). Do not re-sum free inventory at settle.
  const packetsHeld = Math.max(0, Math.floor(job.reserved_packet_qty ?? 0));

  let take = 0;
  let victimBalanceBefore = 0;
  /** Seeded NPC / NPC-company balances never drop on scam (like steal stock). */
  let infiniteBalance = false;

  if (job.target_kind === "player") {
    const { rows } = await client.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1 FOR UPDATE`,
      [job.target_id],
    );
    const victim = rows[0];
    if (!victim) {
      return { ok: false, reason: "Victim gone", amount: 0 };
    }
    victimBalanceBefore = Number(victim.money);
    take = computeScamTake(victimBalanceBefore, packetsHeld);
    if (
      take > 0 &&
      (await newPlayerScamExceedsAtSettle(client, job.target_id, take))
    ) {
      return {
        ok: false,
        newPlayerScamLimit: true,
        reason: "Over today's Scam limit for this new player. Data returned.",
      };
    }
    if (take > 0) {
      await applyMoneyDelta(
        client,
        job.target_id,
        -take,
        "scam_loss",
        `Scammed by hack job ${job.id.slice(0, 8)}`,
      );
    }
  } else if (job.target_kind === "company") {
    const debit = await debitCompanyOrNationScam(
      client,
      "company",
      job.target_id,
      packetsHeld,
      `Scammed by hack job ${job.id.slice(0, 8)}`,
    );
    if (!debit) {
      return { ok: false, reason: "Target gone", amount: 0 };
    }
    ({ take, victimBalanceBefore, infiniteBalance } = debit);
  } else if (job.target_kind === "npc") {
    const { rows } = await client.query<{
      money: string;
      sec_rating: number;
    }>(
      `SELECT money::text, sec_rating FROM world_targets
       WHERE id = $1 FOR UPDATE`,
      [job.target_id],
    );
    const world = rows[0];
    if (!world) {
      return { ok: false, reason: "Target gone", amount: 0 };
    }
    infiniteBalance = true;
    victimBalanceBefore = worldNpcTargetAvailableMoney(
      job.target_id,
      world.sec_rating,
    );
    take = computeScamTake(victimBalanceBefore, packetsHeld);
  } else {
    const debit = await debitCompanyOrNationScam(
      client,
      "state",
      job.target_id,
      packetsHeld,
      `Scammed by hack job ${job.id.slice(0, 8)}`,
    );
    if (!debit) {
      return { ok: false, reason: "Target gone", amount: 0 };
    }
    ({ take, victimBalanceBefore, infiniteBalance } = debit);
  }

  // Success always consumes the reserved qty (even when take=0 / victim broke).
  const packetsConsumed =
    packetsHeld > 0
      ? await consumeReservedPacketsForJob(client, job.attacker_id, job.id)
      : 0;

  if (take > 0) {
    await applyMoneyDelta(
      client,
      job.attacker_id,
      take,
      "scam_loot",
      `Scam vs ${job.target_label}`,
    );
  }

  const victimBalanceAfter = infiniteBalance
    ? victimBalanceBefore
    : Math.max(0, victimBalanceBefore - take);

  return {
    ok: true,
    amount: take,
    note: take <= 0 ? "Victim had no money" : undefined,
    victimBalanceBefore,
    victimBalanceAfter,
    infiniteBalance,
    packetsHeld,
    scamSoftcap: 0,
    scamPct: scamPctFromPackets(packetsHeld),
    packetsConsumed,
    packetConsumed: packetsConsumed > 0,
  };
}
