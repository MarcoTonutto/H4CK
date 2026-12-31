/** Start hack jobs and complete due or forced jobs (finish + notifications). */
import {
  assertSectorId,
  axisStat,
  BLOCK_SERVICES_COST,
  COUNTER_HACK_COOLDOWN_MS,
  COUNTER_HACK_JOB_MS,
  COUNTER_HACK_SUCCESS_CHANCE,
  ELECTORAL_INTERFERENCE_COST,
  HIDDEN_PORT_COST,
  SABOTAGE_COST,
  SABOTAGE_PACKETS_CONSUMED,
  SCAM_PACKETS_FOR_CAP,
  hackStartMoneyCost,
  isAiHelperHackType,
  isFakeNewserHackType,
  isIndustrySectorId,
  nationIdFromStateTargetId,
  purchasePrice,
  type CancelHackResponse,
  type DisinfoDirection,
  type HackJobView,
  type HackType,
  type IndustrySectorId,
  gamberoTutorialInProgress,
  interceptionFailBumpForAttacker,
  formatMoney,
  type LedgerKind,
  type TargetKind,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { pool, query } from "../db/pool.js";
import { levelsFromRow } from "../economy/deadDropDonut.js";
import { applyMoneyDelta } from "../economy/ledger.js";
import { assertMemoryNotFull } from "../economy/memory.js";
import { moneyLessThan } from "../economy/moneySafe.js";
import {
  bumpTrackingOnFail,
  type PoliceRaidResult,
} from "../economy/police.js";
import { resolveTargetSecurity } from "./targetSecurity.js";
import {
  notifyCompanySabotage,
  notifyCounterHackActive,
  notifyHackComplete,
  notifyHiddenPortProbe,
  notifyNationServicesBlocked,
  notifyPoliceLock,
  notifySpyProbe,
} from "../notifications/service.js";
import {
  loadNpcHiddenIntel,
  loadPlayerHiddenIntel,
} from "../social/profileView.js";
import { upsertSpyIntelSnapshot } from "../social/intelUnlock.js";
import {
  getActiveMissionTargetId,
  getOnboardingStepForStore,
  hookOnboardingSafe,
  onHackFinished,
} from "../gambero/service.js";
import {
  getPacketForOwner,
  releasePacketsForJob,
  reservePacketsForJob,
  sumCleanScamQtyOnSubject,
} from "./packets.js";
import { assertPacketUnlocked } from "../economy/itemLock.js";
import { resolvePlayerCompanyTarget } from "./playerCompanyTarget.js";
import { disinfoEffectiveSec, hackDurationMs, successChance } from "./estimates.js";
import { loadVirusHackMods } from "../economy/virusEffects.js";
import { applyVirusHackMods } from "@h4ck/shared";
import {
  assertNotPoliceLocked,
  assertManualHackSlotAvailable,
  getRunningAgentJob,
  getRunningHelperJob,
  getRunningManualJob,
  listRunningManualJobs,
  lockPlayer,
  requireAiHelpersInstalled,
  requireFakeNewserInstalled,
  requireH4ckInstalled,
  requireH4ckOrFakeNewserInstalled,
} from "./guards.js";
import {
  applyLoadedTemporaryEffects,
  hasRecentTemporaryEffectFromSource,
  listActiveTemporaryEffects,
} from "./temporaryEffects.js";
import {
  applyBlockServicesSuccess,
  applyCounterHackSuccess,
  applyDisinfoSuccess,
  applyElectoralInterferenceSuccess,
  applyHiddenPortSuccess,
  applySabotageSuccess,
  applyScamSuccess,
  applyStealSuccess,
} from "./outcomes.js";

async function discountedHackStartCost(
  accountId: string,
  baseCost: number,
  client: PoolClient,
): Promise<number> {
  if (baseCost <= 0) return 0;
  try {
    const { syndicateDiscountFor } = await import(
      "../economy/syndicateUpgrades.js"
    );
    const opSyn = await syndicateDiscountFor(accountId, "op_cashback", client);
    return purchasePrice(baseCost, false, opSyn);
  } catch {
    return baseCost;
  }
}
import { assertTargetAttackable } from "./targets.js";
import { assertNewPlayerScamAllowed } from "./newPlayerScamLimit.js";
import type { FinishJobOutcome, HackJobRow } from "./types.js";
import { jobToView } from "./types.js";

export async function startHack(
  accountId: string,
  opts: {
    hackType: HackType;
    targetId: string;
    targetKind: TargetKind;
    packetId?: string;
    /** Disinfo: industry sector id */
    sectorId?: string;
    /** Disinfo: preference push direction */
    direction?: DisinfoDirection;
    /** Optional Gambero mission hook */
    missionId?: string | null;
    /** When set, job occupies this agent's parallel slot */
    agentId?: string | null;
    /** When set, job occupies this helper's parallel slot */
    helperId?: string | null;
    /** Fail heat multiplier (agents default to 1 = same as manual) */
    heatScale?: number;
    /**
     * Data units to reserve at start (Scam / Sabotage).
     * Scam omitted → min(held, SCAM_PACKETS_FOR_CAP). Sabotage omitted → 100.
     */
    packetQty?: number;
  },
): Promise<HackJobView> {
  const agentStart = Boolean(opts.agentId);
  const helperStart = Boolean(opts.helperId);
  if (agentStart && helperStart) {
    throw Object.assign(new Error("A job cannot belong to two runners"), {
      statusCode: 400,
    });
  }
  if (agentStart && opts.hackType === "disinfo") {
    throw Object.assign(
      new Error("DataCrawlers no longer start Disinformation"),
      { statusCode: 409, code: "AI_DISINFO_REMOVED" },
    );
  }
  if (agentStart && opts.hackType !== "steal_data") {
    throw Object.assign(
      new Error("DataCrawlers only start Steal"),
      { statusCode: 409, code: "CRAWLER_STEAL_ONLY" },
    );
  }
  if (helperStart && !isAiHelperHackType(opts.hackType)) {
    throw Object.assign(
      new Error("AIHelpers cannot start that hack"),
      { statusCode: 409, code: "HELPER_HACK_BLOCKED" },
    );
  }
  if (helperStart) {
    await requireAiHelpersInstalled(accountId);
    if (isFakeNewserHackType(opts.hackType)) {
      await requireFakeNewserInstalled(accountId);
    } else {
      await requireH4ckInstalled(accountId);
    }
  } else if (agentStart || !isFakeNewserHackType(opts.hackType)) {
    await requireH4ckInstalled(accountId);
  } else {
    await requireFakeNewserInstalled(accountId);
  }

  await completeDueJobsForAttacker(accountId);

  const target = await assertTargetAttackable(
    accountId,
    opts.targetKind,
    opts.targetId,
    { hackType: opts.hackType },
  );

  const agentId = opts.agentId ?? null;
  const helperId = opts.helperId ?? null;
  const heatScale =
    typeof opts.heatScale === "number" && opts.heatScale > 0
      ? Math.min(1, opts.heatScale)
      : 1;

  const activeMission = agentId
    ? null
    : await getActiveMissionTargetId(accountId);
  const missionId = agentId
    ? null
    : (opts.missionId ??
      (activeMission && target.resolvedId === activeMission
        ? `gambero-onb-mission`
        : null));

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const player = await lockPlayer(client, accountId);
    assertNotPoliceLocked(player);
    if (helperId && !player.has_server) {
      throw Object.assign(
        new Error("Buy a server in ServerHub before a helper can strike"),
        { statusCode: 409, code: "NO_SERVER" },
      );
    }

    if (agentId) {
      const existingAgent = await getRunningAgentJob(client, agentId);
      if (existingAgent) {
        throw Object.assign(
          new Error("This agent already has a running job"),
          { statusCode: 409, code: "AGENT_HACK_IN_PROGRESS" },
        );
      }
    } else if (helperId) {
      const existingHelper = await getRunningHelperJob(client, helperId);
      if (existingHelper) {
        throw Object.assign(
          new Error("This helper already has a running job"),
          { statusCode: 409, code: "HELPER_HACK_IN_PROGRESS" },
        );
      }
    } else {
      const runningManual = await listRunningManualJobs(client, accountId);
      assertManualHackSlotAvailable(player, runningManual.length);
    }

    let packetId: string | null = null;
    let reservedPacketQty = 0;
    let disinfoSectorId: IndustrySectorId | null = null;
    let disinfoDirection: DisinfoDirection | null = null;

    if (opts.hackType === "steal_data") {
      assertMemoryNotFull(
        player,
        agentId || helperId ? "startAi" : "stealData",
      );
      const free = player.memory_cap - player.memory_used;
      if (free < 1) {
        assertMemoryNotFull(
          player,
          agentId || helperId ? "startAi" : "stealData",
        );
      }
    } else if (opts.hackType === "spy") {
      // No held-data gate: Spy is free, never consumes packets.
      if (opts.targetKind !== "npc" && opts.targetKind !== "player") {
        throw Object.assign(
          new Error("Spy works on players and people for now"),
          { statusCode: 400, code: "SPY_KIND_UNSUPPORTED" },
        );
      }
      packetId = null;
    } else if (opts.hackType === "scam") {
      // Scam: reserve chosen qty at start; consume on success, release on fail.
      if (opts.packetId) {
        const packet = await getPacketForOwner(
          client,
          accountId,
          opts.packetId,
          true,
        );
        if (
          !packet.usable_for_scam_sale ||
          !packet.still_occupies_memory ||
          packet.reserved_by_job_id != null
        ) {
          throw Object.assign(
            new Error("This data cannot be used for Scam"),
            { statusCode: 400, code: "INTEL_UNUSABLE" },
          );
        }
        if (
          packet.subject_kind !== opts.targetKind ||
          packet.subject_id !== target.resolvedId
        ) {
          throw Object.assign(
            new Error("This data is not on that target"),
            { statusCode: 400 },
          );
        }
        await assertPacketUnlocked(accountId, packet, client);
      }
      const held = await sumCleanScamQtyOnSubject(
        accountId,
        opts.targetKind,
        target.resolvedId,
        client,
      );
      if (held < 1) {
        throw Object.assign(
          new Error("Scam needs at least 1 data on that target"),
          { statusCode: 400, code: "SCAM_NEEDS_PACKETS" },
        );
      }
      const maxQty = Math.min(held, SCAM_PACKETS_FOR_CAP);
      if (opts.packetQty == null) {
        reservedPacketQty = maxQty;
      } else {
        const want = Math.floor(opts.packetQty);
        if (!Number.isFinite(want) || want < 1 || want > maxQty) {
          throw Object.assign(
            new Error(
              `Choose between 1 and ${maxQty} data for this Scam`,
            ),
            { statusCode: 400, code: "SCAM_PACKET_QTY_INVALID" },
          );
        }
        reservedPacketQty = want;
      }
      if (opts.targetKind === "player") {
        await assertNewPlayerScamAllowed(
          client,
          target.resolvedId,
          reservedPacketQty,
        );
      }
    } else if (opts.hackType === "disinfo") {
      if (opts.targetKind !== "state") {
        throw Object.assign(new Error("Disinfo only works on nations"), {
          statusCode: 400,
          code: "DISINFO_NATION_ONLY",
        });
      }
      if (!nationIdFromStateTargetId(target.resolvedId)) {
        throw Object.assign(new Error("Unknown nation target"), {
          statusCode: 400,
        });
      }
      if (!opts.sectorId || !isIndustrySectorId(opts.sectorId)) {
        throw Object.assign(new Error("Disinfo needs a product sector"), {
          statusCode: 400,
          code: "DISINFO_SECTOR_REQUIRED",
        });
      }
      if (opts.direction !== "up" && opts.direction !== "down") {
        throw Object.assign(
          new Error("Disinfo needs direction up or down"),
          { statusCode: 400, code: "DISINFO_DIRECTION_REQUIRED" },
        );
      }
      disinfoSectorId = assertSectorId(opts.sectorId);
      disinfoDirection = opts.direction;
    } else if (opts.hackType === "hidden_port") {
      if (agentId || helperId) {
        throw Object.assign(
          new Error("Hidden Port is manual only"),
          { statusCode: 400, code: "HIDDEN_PORT_MANUAL_ONLY" },
        );
      }
      const portCost = await discountedHackStartCost(
        accountId,
        HIDDEN_PORT_COST,
        client,
      );
      if (moneyLessThan(player.money, portCost)) {
        throw Object.assign(
          new Error(`Need ${formatMoney(portCost)} money to plant a Hidden Port`),
          { statusCode: 400, code: "HIDDEN_PORT_NEEDS_MONEY" },
        );
      }
      await applyMoneyDelta(
        client,
        accountId,
        -portCost,
        "hidden_port",
        `Hidden Port vs ${target.label}`,
      );
    } else if (opts.hackType === "sabotage") {
      if (agentId) {
        throw Object.assign(
          new Error("Sabotage is manual only (not DataCrawlers)"),
          { statusCode: 400, code: "SABOTAGE_MANUAL_ONLY" },
        );
      }
      if (opts.targetKind !== "company") {
        throw Object.assign(new Error("Sabotage only works on companies"), {
          statusCode: 400,
          code: "SABOTAGE_COMPANY_ONLY",
        });
      }
      const sabotageCost = await discountedHackStartCost(
        accountId,
        SABOTAGE_COST,
        client,
      );
      if (moneyLessThan(player.money, sabotageCost)) {
        throw Object.assign(
          new Error(`Need ${formatMoney(sabotageCost)} money to start Sabotage`),
          { statusCode: 400, code: "SABOTAGE_NEEDS_MONEY" },
        );
      }
      const held = await sumCleanScamQtyOnSubject(
        accountId,
        "company",
        target.resolvedId,
        client,
      );
      if (held < SABOTAGE_PACKETS_CONSUMED) {
        throw Object.assign(
          new Error(
            `Sabotage needs ${SABOTAGE_PACKETS_CONSUMED} data on that company`,
          ),
          { statusCode: 400, code: "SABOTAGE_NEEDS_PACKETS" },
        );
      }
      const want =
        opts.packetQty == null
          ? SABOTAGE_PACKETS_CONSUMED
          : Math.floor(opts.packetQty);
      if (want !== SABOTAGE_PACKETS_CONSUMED) {
        throw Object.assign(
          new Error(
            `Sabotage uses exactly ${SABOTAGE_PACKETS_CONSUMED} data`,
          ),
          { statusCode: 400, code: "SABOTAGE_PACKET_QTY_INVALID" },
        );
      }
      reservedPacketQty = SABOTAGE_PACKETS_CONSUMED;
      await applyMoneyDelta(
        client,
        accountId,
        -sabotageCost,
        "sabotage",
        `Sabotage vs ${target.label}`,
      );
    } else if (opts.hackType === "block_services") {
      if (agentId) {
        throw Object.assign(
          new Error("Block Services is manual only (not DataCrawlers)"),
          { statusCode: 400, code: "BLOCK_SERVICES_MANUAL_ONLY" },
        );
      }
      if (opts.targetKind !== "state") {
        throw Object.assign(new Error("Block Services only works on nations"), {
          statusCode: 400,
          code: "BLOCK_SERVICES_NATION_ONLY",
        });
      }
      const blockCost = await discountedHackStartCost(
        accountId,
        BLOCK_SERVICES_COST,
        client,
      );
      if (moneyLessThan(player.money, blockCost)) {
        throw Object.assign(
          new Error(`Need ${formatMoney(blockCost)} money to Block Services`),
          { statusCode: 400, code: "BLOCK_SERVICES_NEEDS_MONEY" },
        );
      }
      await applyMoneyDelta(
        client,
        accountId,
        -blockCost,
        "block_services",
        `Block Services vs ${target.label}`,
      );
    } else if (opts.hackType === "electoral_interference") {
      if (agentId) {
        throw Object.assign(
          new Error("Electoral Interference is manual only (not DataCrawlers)"),
          { statusCode: 400, code: "ELECTORAL_INTERFERENCE_MANUAL_ONLY" },
        );
      }
      if (opts.targetKind !== "state") {
        throw Object.assign(
          new Error("Electoral Interference only works on nations"),
          { statusCode: 400, code: "ELECTORAL_INTERFERENCE_NATION_ONLY" },
        );
      }
      const electoralCost = await discountedHackStartCost(
        accountId,
        ELECTORAL_INTERFERENCE_COST,
        client,
      );
      if (moneyLessThan(player.money, electoralCost)) {
        throw Object.assign(
          new Error(
            `Need ${formatMoney(electoralCost)} money for Electoral Interference`,
          ),
          { statusCode: 400, code: "ELECTORAL_INTERFERENCE_NEEDS_MONEY" },
        );
      }
      await applyMoneyDelta(
        client,
        accountId,
        -electoralCost,
        "electoral_interference",
        `Electoral Interference vs ${target.label}`,
      );
    } else if (opts.hackType === "counter_hack") {
      if (agentId) {
        throw Object.assign(
          new Error("Counter-hack is manual only (not DataCrawlers)"),
          { statusCode: 400, code: "COUNTER_HACK_MANUAL_ONLY" },
        );
      }
      if (opts.targetKind === "player") {
        // Self and other players are both allowed.
      } else if (opts.targetKind === "company") {
        const company = await resolvePlayerCompanyTarget(target.resolvedId);
        if (!company || company.ownerAccountId !== accountId) {
          throw Object.assign(
            new Error("Counter-hack on companies only covers your own company"),
            { statusCode: 400, code: "COUNTER_HACK_OWN_COMPANY_ONLY" },
          );
        }
      } else {
        throw Object.assign(
          new Error(
            "Counter-hack only works on yourself, your company, or other players",
          ),
          { statusCode: 400, code: "COUNTER_HACK_TARGET_KIND" },
        );
      }
      const onCooldown = await hasRecentTemporaryEffectFromSource(
        {
          subjectKind: opts.targetKind,
          subjectId: target.resolvedId,
          effectType: "counter_hack",
          sourceAccountId: accountId,
          cooldownMs: COUNTER_HACK_COOLDOWN_MS,
        },
        client,
      );
      if (onCooldown) {
        throw Object.assign(
          new Error(
            "You already placed a Counter-hack on this target in the last 12 hours",
          ),
          { statusCode: 400, code: "COUNTER_HACK_COOLDOWN" },
        );
      }
    } else {
      throw Object.assign(new Error("Unknown hack type"), { statusCode: 400 });
    }

    const speed = axisStat(player.has_server, player.speed_level);
    const power = axisStat(player.has_server, player.power_level);
    let durationMs: number;
    let chance: number;
    if (opts.hackType === "counter_hack") {
      // Fixed service job: 15 minutes / 80%. Not modified by shields.
      durationMs = COUNTER_HACK_JOB_MS;
      chance = COUNTER_HACK_SUCCESS_CHANCE;
    } else {
      let synSuccess = 0;
      let synDuration = 1;
      try {
        const { syndicateCombatBonuses } = await import(
          "../economy/syndicateUpgrades.js"
        );
        const bonuses = await syndicateCombatBonuses(accountId, client);
        synSuccess = bonuses.successBonus;
        synDuration = bonuses.durationMult;
      } catch {
        /* no syndicate */
      }
      // DunaTheDog short Steal only for manual hacks while Gambero tutorial
      // is unfinished. AI Agents and post-tutorial always use the person floor.
      // In-flight jobs keep ends_at from start; this gate is for new jobs only.
      const tutorialInProgress =
        !agentId &&
        gamberoTutorialInProgress(await getOnboardingStepForStore(accountId));
      const baseDurationMs = hackDurationMs({
        hackType: opts.hackType,
        secTarget: target.secTarget,
        speed,
        targetKind: opts.targetKind,
        activeJobId: player.active_job_id,
        targetId: target.resolvedId,
        tutorialInProgress,
        syndicateDurationMult: synDuration,
      });
      const nationPowers =
        opts.hackType === "disinfo" ||
        opts.hackType === "electoral_interference"
          ? await (
              await import("../economy/nationRelations.js")
            ).loadLiveNationPowerMap(client)
          : undefined;
      const chanceSec =
        opts.hackType === "disinfo" ||
        opts.hackType === "electoral_interference"
          ? disinfoEffectiveSec(
              target.resolvedId,
              target.secTarget,
              nationPowers,
            )
          : target.secTarget;
      const baseChance = successChance(
        power,
        chanceSec,
        player.active_job_id,
        opts.hackType,
        synSuccess,
      );
      const effects = await listActiveTemporaryEffects(
        opts.targetKind,
        target.resolvedId,
        client,
      );
      const adjusted = applyLoadedTemporaryEffects({
        successChance: baseChance,
        durationMs: baseDurationMs,
        effects,
        attackerAccountId: accountId,
      });
      durationMs = adjusted.durationMs;
      chance = adjusted.successChance;
    }
    const mods = await loadVirusHackMods(accountId, client);
    const virusAdjusted = applyVirusHackMods(
      { successChance: chance, durationMs },
      mods,
    );
    durationMs = virusAdjusted.durationMs;
    chance = virusAdjusted.successChance;
    const endsAt = new Date(Date.now() + durationMs);

    const { rows } = await client.query<HackJobRow>(
      `INSERT INTO hack_jobs (
         attacker_id, hack_type, target_kind, target_id, target_label,
         status, packet_id, ends_at, success_chance, mission_id,
         agent_id, helper_id, heat_scale, money_cost, reserved_packet_qty,
         disinfo_sector_id, disinfo_direction
       ) VALUES ($1, $2, $3, $4, $5, 'running', $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
       RETURNING *`,
      [
        accountId,
        opts.hackType,
        opts.targetKind,
        target.resolvedId,
        target.label,
        packetId,
        endsAt.toISOString(),
        chance,
        missionId,
        agentId,
        helperId,
        heatScale,
        await discountedHackStartCost(
          accountId,
          hackStartMoneyCost(opts.hackType),
          client,
        ),
        reservedPacketQty,
        disinfoSectorId,
        disinfoDirection,
      ],
    );

    let job = rows[0]!;
    if (reservedPacketQty > 0) {
      const reserved = await reservePacketsForJob(client, {
        accountId,
        subjectKind: opts.targetKind,
        subjectId: target.resolvedId,
        qty: reservedPacketQty,
        jobId: job.id,
      });
      const { rows: updated } = await client.query<HackJobRow>(
        `UPDATE hack_jobs
         SET packet_id = $2
         WHERE id = $1
         RETURNING *`,
        [job.id, reserved.id],
      );
      job = updated[0]!;
    }

    await client.query("COMMIT");
    return jobToView(job);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function finishJob(
  client: PoolClient,
  job: HackJobRow,
  forcedOutcome?: "succeeded" | "failed",
): Promise<FinishJobOutcome> {
  const player = await lockPlayer(client, job.attacker_id);
  const rolled =
    forcedOutcome ??
    (Math.random() < job.success_chance ? "succeeded" : "failed");

  let result: Record<string, unknown> = { ok: false };
  let policeRaid: PoliceRaidResult | null = null;

  if (rolled === "succeeded") {
    if (job.hack_type === "steal_data") {
      result = await applyStealSuccess(client, job, player);
      if (!result.ok) {
        // Treat memory race as soft fail (no heat bump)
        await client.query(
          `UPDATE hack_jobs
           SET status = 'failed', completed_at = now(), result_json = $2::jsonb
           WHERE id = $1`,
          [job.id, JSON.stringify(result)],
        );
        if (job.agent_id) {
          await client.query(
            `UPDATE ai_agents
             SET status = 'idle',
                 stop_reason = 'disk_full',
                 action = NULL,
                 risk_band = NULL,
                 duration_days = NULL,
                 prepaid_cost = NULL,
                 run_started_at = NULL,
                 run_ends_at = NULL,
                 pending_scam_target_kind = NULL,
                 pending_scam_target_id = NULL,
                 pending_scam_target_label = NULL,
                 disinfo_nation_id = NULL,
                 disinfo_sector_id = NULL,
                 disinfo_direction = NULL
             WHERE id = $1 AND status = 'active'`,
            [job.agent_id],
          );
        }
        const { rows } = await client.query<HackJobRow>(
          `SELECT * FROM hack_jobs WHERE id = $1`,
          [job.id],
        );
        return { view: jobToView(rows[0]!), policeRaid: null };
      }
    } else if (job.hack_type === "disinfo") {
      result = await applyDisinfoSuccess(client, job);
    } else if (job.hack_type === "spy") {
      const values =
        job.target_kind === "player"
          ? await loadPlayerHiddenIntel(job.target_id)
          : await loadNpcHiddenIntel(job.target_id);
      await upsertSpyIntelSnapshot(
        job.attacker_id,
        job.target_kind,
        job.target_id,
        values,
        client,
      );
      result = {
        ok: true,
        snappedAt: new Date().toISOString(),
        money: values.money,
        hasServer: values.hasServer,
        serverUpgrades: values.serverUpgrades,
        agentCount: values.agentCount,
        dataQty: values.dataQty,
      };
    } else if (job.hack_type === "hidden_port") {
      result = await applyHiddenPortSuccess(client, job);
    } else if (job.hack_type === "sabotage") {
      result = await applySabotageSuccess(client, job, player);
      if (!result.ok) {
        // Prepaid 10k at start; reserved data should already be held.
        // If reservation is missing, refund money and release any leftover.
        await releasePacketsForJob(client, job.id);
        if (result.refundSabotageCost === true) {
          await applyMoneyDelta(
            client,
            job.attacker_id,
            SABOTAGE_COST,
            "sabotage",
            `Sabotage refund: data unavailable vs ${job.target_label}`,
          );
          result = {
            ...result,
            refunded: SABOTAGE_COST,
          };
        }
        await client.query(
          `UPDATE hack_jobs
           SET status = 'failed', completed_at = now(), result_json = $2::jsonb
           WHERE id = $1`,
          [job.id, JSON.stringify(result)],
        );
        const { rows } = await client.query<HackJobRow>(
          `SELECT * FROM hack_jobs WHERE id = $1`,
          [job.id],
        );
        return { view: jobToView(rows[0]!), policeRaid: null };
      }
    } else if (job.hack_type === "block_services") {
      result = await applyBlockServicesSuccess(client, job);
    } else if (job.hack_type === "electoral_interference") {
      result = await applyElectoralInterferenceSuccess(client, job);
    } else if (job.hack_type === "counter_hack") {
      result = await applyCounterHackSuccess(client, job);
    } else {
      result = await applyScamSuccess(client, job, player.has_server);
      if (result.newPlayerScamLimit === true) {
        // Soft fail: the data returns and Interception stays unchanged.
        await releasePacketsForJob(client, job.id);
        const { rows } = await client.query<HackJobRow>(
          `UPDATE hack_jobs
           SET status = 'failed', completed_at = now(), result_json = $2::jsonb
           WHERE id = $1
           RETURNING *`,
          [job.id, JSON.stringify(result)],
        );
        return { view: jobToView(rows[0]!), policeRaid: null };
      }
      if (job.agent_id && result.ok) {
        await client.query(
          `UPDATE ai_agents
           SET pending_scam_target_kind = NULL,
               pending_scam_target_id = NULL,
               pending_scam_target_label = NULL
           WHERE id = $1`,
          [job.agent_id],
        );
      }
    }
  } else if (job.hack_type === "counter_hack") {
    // Service failure: no heat, no police.
    result = { ok: false, reason: "Counter-hack activation failed" };
  } else {
    const power = axisStat(player.has_server, player.power_level);
    const secTarget = await resolveTargetSecurity({
      targetKind: job.target_kind,
      targetId: job.target_id,
      client,
    });
    const { rows: dropRows } = await client.query<{
      dead_drop_quiet_keys_level: number;
      dead_drop_bot_blanket_level: number;
      dead_drop_quick_cool_level: number;
      dead_drop_soft_restart_level: number;
    }>(
      `SELECT dead_drop_quiet_keys_level, dead_drop_bot_blanket_level,
              dead_drop_quick_cool_level, dead_drop_soft_restart_level
       FROM player_state
       WHERE account_id = $1`,
      [job.attacker_id],
    );
    let scaledBump = interceptionFailBumpForAttacker({
      kind: job.target_kind,
      power,
      secTarget,
      fromAgent: Boolean(job.agent_id || job.helper_id),
      levels: levelsFromRow(dropRows[0] ?? {}),
      heatScale: job.heat_scale ?? 1,
    });
    try {
      const { syndicateCombatBonuses } = await import(
        "../economy/syndicateUpgrades.js"
      );
      const bonuses = await syndicateCombatBonuses(job.attacker_id, client);
      scaledBump *= bonuses.heatKeep;
    } catch {
      /* no syndicate bonus */
    }
    const bump = await bumpTrackingOnFail(
      client,
      job.attacker_id,
      Number(player.tracking),
      player.tracking_updated_at,
      scaledBump,
    );
    if (bump.raided) {
      policeRaid = bump;
      result = {
        ok: false,
        heatBump: scaledBump,
        heatScale: job.heat_scale ?? 1,
        trackingAfter: bump.trackingAfter,
        policeLockUntil: bump.lockUntil,
        confiscatedQty: bump.confiscatedQty,
        confiscatedPackets: bump.confiscatedPackets,
        lockMs: bump.lockMs,
      };
      // Police lock stops all active crawlers and helpers for this account.
      await client.query(
        `UPDATE ai_agents
         SET status = 'idle',
             stop_reason = 'police_lock',
             action = NULL,
             risk_band = NULL,
             duration_days = NULL,
             prepaid_cost = NULL,
             run_started_at = NULL,
             run_ends_at = NULL,
             pending_scam_target_kind = NULL,
             pending_scam_target_id = NULL,
             pending_scam_target_label = NULL,
             disinfo_nation_id = NULL,
             disinfo_sector_id = NULL,
             disinfo_direction = NULL
         WHERE account_id = $1 AND status = 'active'`,
        [job.attacker_id],
      );
      const { rows: helperJobs } = await client.query<{ id: string }>(
        `SELECT id FROM hack_jobs
         WHERE attacker_id = $1 AND helper_id IS NOT NULL AND status = 'running'
           AND id <> $2
         FOR UPDATE`,
        [job.attacker_id, job.id],
      );
      for (const helperJob of helperJobs) {
        await releasePacketsForJob(client, helperJob.id);
      }
      await client.query(
        `UPDATE hack_jobs
         SET status = 'failed',
             completed_at = now(),
             result_json = jsonb_build_object('ok', false, 'reason', 'police_lock')
         WHERE attacker_id = $1 AND helper_id IS NOT NULL AND status = 'running'
           AND id <> $2`,
        [job.attacker_id, job.id],
      );
      await client.query(
        `UPDATE ai_helpers
         SET status = 'idle',
             duration_days = NULL,
             prepaid_cost = NULL,
             run_started_at = NULL,
             run_ends_at = NULL,
             next_attack_at = NULL,
             stop_reason = 'police_lock'
         WHERE account_id = $1 AND status = 'active'`,
        [job.attacker_id],
      );
    } else {
      result = {
        ok: false,
        heatBump: scaledBump,
        heatScale: job.heat_scale ?? 1,
        trackingAfter: bump.trackingAfter,
      };
    }
  }

  if (rolled !== "succeeded") {
    // Fail / police path: reserved data returns to the free pool.
    await releasePacketsForJob(client, job.id);
  }

  await client.query(
    `UPDATE hack_jobs
     SET status = $2, completed_at = now(), result_json = $3::jsonb
     WHERE id = $1`,
    [job.id, rolled, JSON.stringify(result)],
  );

  const { rows } = await client.query<HackJobRow>(
    `SELECT * FROM hack_jobs WHERE id = $1`,
    [job.id],
  );
  return { view: jobToView(rows[0]!), policeRaid };
}

async function pushHackIdleEvents(
  accountId: string,
  outcome: FinishJobOutcome,
): Promise<void> {
  const view = outcome.view;
  try {
    let sendHackComplete = true;
    if (view.agentId) {
      const { rows } = await query<{ notifications_enabled: boolean }>(
        `SELECT notifications_enabled
         FROM ai_agents
         WHERE id = $1`,
        [view.agentId],
      );
      sendHackComplete = Boolean(rows[0]?.notifications_enabled);
    }
    if (sendHackComplete) {
      await notifyHackComplete(accountId, {
        jobId: view.id,
        hackType: view.hackType,
        targetLabel: view.targetLabel,
        status: view.status,
        result: view.result,
      });
    }
  } catch {
    /* notification must not fail the job */
  }

  // Spy: always alert the player target (success or fail). NPCs: no real notice.
  if (
    view.hackType === "spy" &&
    view.targetKind === "player" &&
    (view.status === "succeeded" || view.status === "failed")
  ) {
    try {
      const { rows } = await query<{ nick: string | null }>(
        `SELECT nick FROM userfaces_profiles WHERE account_id = $1`,
        [accountId],
      );
      await notifySpyProbe(view.targetId, {
        observerNick: rows[0]?.nick ?? "Someone",
        succeeded: view.status === "succeeded",
        jobId: view.id,
      });
    } catch {
      /* ignore */
    }
  }

  // Hidden Port: alert the player target only when the plant attempt fails.
  if (
    view.hackType === "hidden_port" &&
    view.targetKind === "player" &&
    view.status === "failed"
  ) {
    try {
      const { rows } = await query<{ nick: string | null }>(
        `SELECT nick FROM userfaces_profiles WHERE account_id = $1`,
        [accountId],
      );
      await notifyHiddenPortProbe(view.targetId, {
        observerNick: rows[0]?.nick ?? "Someone",
        jobId: view.id,
      });
    } catch {
      /* ignore */
    }
  }

  // Sabotage: notify the player-company founder on success or fail.
  if (
    view.hackType === "sabotage" &&
    view.targetKind === "company" &&
    (view.status === "succeeded" || view.status === "failed")
  ) {
    try {
      const company = await resolvePlayerCompanyTarget(view.targetId);
      if (company) {
        const { rows } = await query<{ nick: string | null }>(
          `SELECT nick FROM userfaces_profiles WHERE account_id = $1`,
          [accountId],
        );
        await notifyCompanySabotage(company.ownerAccountId, {
          companyName: company.label,
          observerNick: rows[0]?.nick ?? "Someone",
          succeeded: view.status === "succeeded",
          jobId: view.id,
        });
      }
    } catch {
      /* seed companies have no founder */
    }
  }

  // Counter-hack: confirm activation to the shielded player / company founder.
  if (
    view.hackType === "counter_hack" &&
    view.status === "succeeded" &&
    view.result?.alreadyActive !== true &&
    view.result?.shieldPlaced !== false
  ) {
    try {
      const { rows } = await query<{ nick: string | null }>(
        `SELECT nick FROM userfaces_profiles WHERE account_id = $1`,
        [accountId],
      );
      const planterNick = rows[0]?.nick ?? "Someone";
      const expiresAt =
        typeof view.result?.effectExpiresAt === "string"
          ? view.result.effectExpiresAt
          : null;
      if (view.targetKind === "player") {
        await notifyCounterHackActive(view.targetId, {
          planterNick,
          subjectLabel: view.targetLabel,
          expiresAt,
          jobId: view.id,
        });
      } else if (view.targetKind === "company") {
        const company = await resolvePlayerCompanyTarget(view.targetId);
        if (company) {
          await notifyCounterHackActive(company.ownerAccountId, {
            planterNick,
            subjectLabel: company.label,
            expiresAt,
            jobId: view.id,
          });
        }
      }
    } catch {
      /* ignore */
    }
  }

  // Block Services: notify every founder with a seat in that nation.
  if (
    view.hackType === "block_services" &&
    view.targetKind === "state" &&
    (view.status === "succeeded" || view.status === "failed")
  ) {
    try {
      const nationId = nationIdFromStateTargetId(view.targetId);
      if (nationId) {
        const { rows: nickRows } = await query<{ nick: string | null }>(
          `SELECT nick FROM userfaces_profiles WHERE account_id = $1`,
          [accountId],
        );
        const observerNick = nickRows[0]?.nick ?? "Someone";
        const { rows: founders } = await query<{
          owner_account_id: string;
          name: string;
        }>(
          `SELECT DISTINCT c.owner_account_id::text, c.name
           FROM company_seats s
           JOIN player_companies c ON c.id = s.company_id
           WHERE s.nation_id = $1`,
          [nationId],
        );
        for (const founder of founders) {
          try {
            await notifyNationServicesBlocked(founder.owner_account_id, {
              nationLabel: view.targetLabel,
              companyName: founder.name,
              observerNick,
              succeeded: view.status === "succeeded",
              jobId: view.id,
            });
          } catch {
            /* ignore per-founder */
          }
        }
      }
    } catch {
      /* ignore */
    }
  }

  if (outcome.policeRaid) {
    try {
      await notifyPoliceLock(accountId, {
        lockUntil: outcome.policeRaid.lockUntil,
        minutes: Math.round(outcome.policeRaid.lockMs / 60_000),
        confiscatedQty: outcome.policeRaid.confiscatedQty,
      });
    } catch {
      /* ignore */
    }
  }
  hookOnboardingSafe("hack-finished", accountId, () =>
    onHackFinished(accountId, view),
  );

  if (view.helperId) {
    try {
      const { noteHelperJobFinished } = await import("../economy/aiHelpers.js");
      await noteHelperJobFinished(view.helperId);
    } catch {
      /* helper pause must not fail the job */
    }
  }

  if (view.status === "succeeded" && view.agentId == null && view.helperId == null) {
    try {
      const { maybeGrantAmarketPlayDrop } = await import(
        "../economy/amarket.js"
      );
      await maybeGrantAmarketPlayDrop(accountId, "manual_hack");
    } catch {
      /* Amarket optional / pre-migration */
    }
  }
}

export async function completeDueJobsForAttacker(
  accountId: string,
): Promise<number> {
  const client = await pool.connect();
  let completed = 0;
  const outcomes: FinishJobOutcome[] = [];
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<HackJobRow>(
      `SELECT * FROM hack_jobs
       WHERE attacker_id = $1
         AND status = 'running'
         AND ends_at <= now()
       FOR UPDATE`,
      [accountId],
    );
    for (const job of rows) {
      outcomes.push(await finishJob(client, job));
      completed += 1;
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  for (const outcome of outcomes) {
    await pushHackIdleEvents(accountId, outcome);
  }
  return completed;
}

export async function completeAllDueHackJobs(): Promise<number> {
  const { rows } = await query<{ id: string; attacker_id: string }>(
    `SELECT id, attacker_id FROM hack_jobs
     WHERE status = 'running' AND ends_at <= now()
     ORDER BY ends_at
     LIMIT 100`,
  );
  // CHOICE: 100 due jobs per 15s tick (was 50) so a signup spike drains faster.
  let n = 0;
  for (const row of rows) {
    n += await completeDueJobsForAttacker(row.attacker_id);
  }
  return n;
}

/** Ledger kind used when refunding a paid start cost on player cancel. */
function cancelRefundLedgerKind(hackType: HackType): LedgerKind | null {
  if (hackType === "hidden_port") return "hidden_port";
  if (hackType === "sabotage") return "sabotage";
  if (hackType === "block_services") return "block_services";
  if (hackType === "electoral_interference") {
    return "electoral_interference";
  }
  return null;
}

/**
 * Cancel a running manual hack owned by `accountId`.
 * Full refund of `money_cost`, release reserved packets, no heat / target
 * effects. Idempotent when already `cancelled`. Refuses settled outcomes and
 * races due completion (completes first, then 409).
 */
export async function cancelHack(
  accountId: string,
  jobId: string,
): Promise<CancelHackResponse> {
  await requireH4ckOrFakeNewserInstalled(accountId);

  const client = await pool.connect();
  let dueOutcome: FinishJobOutcome | null = null;
  let response: CancelHackResponse | null = null;
  try {
    await client.query("BEGIN");

    const { rows } = await client.query<HackJobRow>(
      `SELECT * FROM hack_jobs
       WHERE id = $1 AND attacker_id = $2 AND agent_id IS NULL AND helper_id IS NULL
       FOR UPDATE`,
      [jobId, accountId],
    );
    const job = rows[0];
    if (!job) {
      throw Object.assign(new Error("Hack not found"), {
        statusCode: 404,
        code: "HACK_NOT_FOUND",
      });
    }
    if (!isFakeNewserHackType(job.hack_type)) {
      await requireH4ckInstalled(accountId);
    }

    if (job.status === "cancelled") {
      response = {
        ok: true,
        job: jobToView(job),
        alreadyCancelled: true,
        refundedMoney: 0,
        packetsReleased: 0,
      };
      await client.query("COMMIT");
      return response;
    }

    if (job.status !== "running") {
      throw Object.assign(
        new Error("This hack already finished and cannot be cancelled"),
        { statusCode: 409, code: "HACK_ALREADY_FINISHED" },
      );
    }

    // Race with due completion: settle first, then refuse cancel.
    if (new Date(job.ends_at).getTime() <= Date.now()) {
      dueOutcome = await finishJob(client, job);
      await client.query("COMMIT");
    } else {
      await lockPlayer(client, accountId);

      const refundMoney = Math.max(0, Math.floor(job.money_cost ?? 0));
      if (refundMoney > 0) {
        const kind = cancelRefundLedgerKind(job.hack_type);
        if (!kind) {
          throw Object.assign(
            new Error("Cannot refund unknown paid hack type"),
            { statusCode: 500 },
          );
        }
        await applyMoneyDelta(
          client,
          accountId,
          refundMoney,
          kind,
          `Cancel refund: ${job.hack_type} vs ${job.target_label}`,
        );
      }

      const packetsReleased = await releasePacketsForJob(client, job.id);

      const result = {
        ok: false,
        reason: "cancelled",
        refundedMoney: refundMoney,
        packetsReleased,
      };

      const { rows: updated } = await client.query<HackJobRow>(
        `UPDATE hack_jobs
         SET status = 'cancelled',
             completed_at = now(),
             result_json = $2::jsonb
         WHERE id = $1 AND status = 'running'
         RETURNING *`,
        [job.id, JSON.stringify(result)],
      );
      const cancelled = updated[0];
      if (!cancelled) {
        // Concurrent settle flipped status; ROLLBACK undoes any refund.
        throw Object.assign(
          new Error("This hack already finished and cannot be cancelled"),
          { statusCode: 409, code: "HACK_ALREADY_FINISHED" },
        );
      }

      response = {
        ok: true,
        job: jobToView(cancelled),
        alreadyCancelled: false,
        refundedMoney: refundMoney,
        packetsReleased,
      };
      await client.query("COMMIT");
    }
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  if (dueOutcome) {
    await pushHackIdleEvents(accountId, dueOutcome);
    throw Object.assign(
      new Error("This hack already finished and cannot be cancelled"),
      { statusCode: 409, code: "HACK_ALREADY_FINISHED" },
    );
  }

  if (!response) {
    throw Object.assign(new Error("Cancel failed"), { statusCode: 500 });
  }
  return response;
}

/**
 * Cancel every running manual hack for an account inside the caller's
 * transaction. Same refund as cancelHack. A job that has already reached
 * its end is settled instead.
 */
export async function cancelRunningManualHacksInTransaction(
  client: PoolClient,
  accountId: string,
): Promise<{ cancelled: number; refundedMoney: number; settledDue: number }> {
  const { rows } = await client.query<HackJobRow>(
    `SELECT * FROM hack_jobs
     WHERE attacker_id = $1 AND agent_id IS NULL AND helper_id IS NULL AND status = 'running'
     ORDER BY ends_at
     FOR UPDATE`,
    [accountId],
  );
  let cancelled = 0;
  let refundedMoney = 0;
  let settledDue = 0;
  for (const job of rows) {
    if (new Date(job.ends_at).getTime() <= Date.now()) {
      await finishJob(client, job);
      settledDue += 1;
      continue;
    }
    await lockPlayer(client, accountId);
    const refundMoney = Math.max(0, Math.floor(job.money_cost ?? 0));
    if (refundMoney > 0) {
      const kind = cancelRefundLedgerKind(job.hack_type);
      if (!kind) {
        throw Object.assign(
          new Error("Cannot refund unknown paid hack type"),
          { statusCode: 500 },
        );
      }
      await applyMoneyDelta(
        client,
        accountId,
        refundMoney,
        kind,
        `Cancel refund: ${job.hack_type} vs ${job.target_label}`,
      );
      refundedMoney += refundMoney;
    }
    const packetsReleased = await releasePacketsForJob(client, job.id);
    await client.query(
      `UPDATE hack_jobs
       SET status = 'cancelled',
           completed_at = now(),
           result_json = $2::jsonb
       WHERE id = $1 AND status = 'running'`,
      [
        job.id,
        JSON.stringify({
          ok: false,
          reason: "cancelled",
          refundedMoney: refundMoney,
          packetsReleased,
        }),
      ],
    );
    cancelled += 1;
  }
  return { cancelled, refundedMoney, settledDue };
}

/**
 * Test helper: force-complete a running manual job now (optionally force
 * outcome). When `jobId` is omitted, completes the oldest running manual job.
 */
export async function forceCompleteJob(
  accountId: string,
  outcome?: "succeeded" | "failed",
  jobId?: string,
): Promise<HackJobView> {
  const client = await pool.connect();
  let finished: FinishJobOutcome | null = null;
  try {
    await client.query("BEGIN");
    let job: HackJobRow | null = null;
    if (jobId) {
      const { rows } = await client.query<HackJobRow>(
        `SELECT * FROM hack_jobs
         WHERE id = $1 AND attacker_id = $2 AND status = 'running'
           AND agent_id IS NULL AND helper_id IS NULL
         FOR UPDATE`,
        [jobId, accountId],
      );
      job = rows[0] ?? null;
    } else {
      job = await getRunningManualJob(client, accountId);
    }
    if (!job) {
      throw Object.assign(new Error("No running hack"), { statusCode: 404 });
    }
    // Move ends_at into the past for consistency
    await client.query(
      `UPDATE hack_jobs SET ends_at = now() - interval '1 second' WHERE id = $1`,
      [job.id],
    );
    job.ends_at = new Date(Date.now() - 1000);
    finished = await finishJob(client, job, outcome);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  if (finished) {
    await pushHackIdleEvents(accountId, finished);
    return finished.view;
  }
  throw Object.assign(new Error("No running hack"), { statusCode: 404 });
}
