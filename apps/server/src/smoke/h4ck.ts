/**
 * Local smoke for H4CK: Steal data, Scam, NPC sale, memory cap, newbie shield.
 */
import "dotenv/config";
import {
  BIG_BLACK_MARKET_PRICE,
  GAMBERO_ACCOUNT_ID,
  GAMBERO_NICK,
  MEMORY_CAP_NO_SERVER,
  NEWBIE_DATA_THRESHOLD,
  NEWBIE_POWER_LEVEL_EXIT,
  NEWBIE_PROTECTION_DAYS,
  NPC_DATA_SALE_PRICE_PER_UNIT,
  PARALLEL_THREADS_BASE_COST,
  PARALLEL_THREADS_COST_MULTIPLIER,
  SCAM_DURATION_MAX_MINUTES,
  SCAM_DURATION_MIN_MINUTES,
  SCAM_PACKETS_FOR_CAP,
  SCAM_PCT_CAP,
  SCAM_PCT_MIN,
  STEAL_QTY_MAX,
  STEAL_QTY_MIN,
  STEAL_TIME_MULT,
  computeScamTake,
  hackDurationMinutes,
  hackSuccessChance,
  npcSalePrice,
  parallelThreadsManualSlotCap,
  parallelThreadsNextCost,
  rollStealPacketQty,
  scamMinutes,
  scamPacketsConsumed,
  scamPctFromPackets,
  statePowerFromSeed,
  stateTargetSecurity,
  stealSuccessChance,
  AI_RISK_EASY_MIN_CHANCE,
  AI_RISK_HARD_MIN_CHANCE,
  AI_RISK_MID_MIN_CHANCE,
  HARDENED_RACK_NPC_ID,
  HARDENED_RACK_NPC_MONEY,
  HARDENED_RACK_NPC_SEC,
  actionSuccessPercent,
  aiRiskBandForSuccessPercent,
  axisStat,
  isAiRiskTargetEligible,
  worldCompanyAvailableMoney,
  worldNpcAvailableMoney,
  worldNpcTargetAvailableMoney,
  applyTemporaryEffectsToEstimate,
  sanitizeTemporaryEffectPayload,
  BLOCK_SERVICES_COST,
  BLOCK_SERVICES_INCOME_REDUCTION_PCT,
  COUNTER_HACK_DURATION_ADD,
  COUNTER_HACK_JOB_MS,
  COUNTER_HACK_SUCCESS_CHANCE,
  COUNTER_HACK_SUCCESS_DELTA_PP,
  COUNTER_HACK_SUCCESS_FLOOR,
  ELECTORAL_DISINFO_SHIFT_MULT,
  ELECTORAL_INTERFERENCE_COST,
  HIDDEN_PORT_COST,
  HIDDEN_PORT_DURATION_MULT,
  HIDDEN_PORT_SUCCESS_CHANCE_CAP,
  HIDDEN_PORT_SUCCESS_DELTA_PP,
  SABOTAGE_COST,
  SABOTAGE_INCOME_REDUCTION_PCT,
  SABOTAGE_PACKETS_CONSUMED,
  blockServicesIncomeMultiplier,
  disinfoShiftPct,
  electoralDisinfoShiftMultiplier,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { createSessionToken, hashPassword, hashToken } from "../auth/crypto.js";
import { COOKIE_NAME } from "../auth/session.js";
import { config } from "../config.js";
import cookie from "@fastify/cookie";
import Fastify from "fastify";
import { h4ckRoutes } from "../routes/h4ck.js";
import { attemptStartAi, attemptStealData } from "../economy/hooks.js";
import { setMemoryUsedForTests } from "../economy/memory.js";
import {
  createMarketListing,
  createMarketListingFromSubject,
} from "../economy/market.js";
import { applyPoliceRaid } from "../economy/police.js";
import { buyAiAgent } from "../economy/aiAgents.js";
import { installStoreApp } from "../economy/store.js";
import {
  consumeScamPacketsLocked,
  lockUsableScamPacketsOnSubject,
  sumUsableScamQtyOnSubject,
} from "../h4ck/packets.js";
import {
  buyParallelThreads,
  cancelHack,
  expireDueTemporaryEffects,
  forceCompleteJob,
  getH4ckStatus,
  insertTemporaryEffect,
  listActiveTemporaryEffects,
  listH4ckHistory,
  searchTargetsFor,
  sellPacketToNpc,
  sellSubjectQtyToNpc,
  startHack,
} from "../h4ck/service.js";
import {
  assertTargetAttackable,
  resolvePlayerTarget,
} from "../h4ck/targets.js";
import {
  isNewbieProtected,
  playDaysSince,
  resolveNewbieShield,
} from "../h4ck/newbie.js";
import { ensureGamberoSeeded } from "../gambero/service.js";
import { markGamberoTutorialDone } from "./gamberoUnlock.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

async function makeAccount(email: string): Promise<string> {
  const passwordHash = await hashPassword("smoketest-password");
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO accounts (email, password_hash)
     VALUES ($1, $2)
     RETURNING id`,
    [email, passwordHash],
  );
  const id = rows[0]!.id;
  await pool.query(`INSERT INTO player_state (account_id) VALUES ($1)`, [id]);
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'userfaces', 0)`,
    [id],
  );
  await markGamberoTutorialDone(id);
  return id;
}

async function main() {
  const stamp = Date.now();
  const attackerId = await makeAccount(`smoke-h4ck-a-${stamp}@example.com`);
  const victimId = await makeAccount(`smoke-h4ck-v-${stamp}@example.com`);

  await pool.query(
    `UPDATE player_state SET money = 1000 WHERE account_id = $1`,
    [attackerId],
  );
  await installStoreApp(attackerId, "h4ck");
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'fakenewser', 0)
     ON CONFLICT DO NOTHING`,
    [attackerId],
  );
  await installStoreApp(attackerId, "moneybank");

  // Claim nicks so victim appears in target list
  await pool.query(
    `INSERT INTO userfaces_profiles (account_id, nick, nick_lower, bio)
     VALUES ($1, $2, lower($2), '')`,
    [attackerId, `Atk${stamp.toString(36).slice(-6)}`],
  );
  await pool.query(
    `INSERT INTO userfaces_profiles (account_id, nick, nick_lower, bio)
     VALUES ($1, $2, lower($2), '')`,
    [victimId, `Vic${stamp.toString(36).slice(-6)}`],
  );

  // --- Shared helpers ---
  assert(NPC_DATA_SALE_PRICE_PER_UNIT === 100, "NPC sale unit is 100");
  assert(npcSalePrice(3) === 3 * NPC_DATA_SALE_PRICE_PER_UNIT, "NPC 100×qty");
  assert(STEAL_QTY_MIN === 10 && STEAL_QTY_MAX === 20, "steal qty range 10–20");
  {
    const samples = Array.from({ length: 200 }, () => rollStealPacketQty());
    assert(
      samples.every((q) => q >= STEAL_QTY_MIN && q <= STEAL_QTY_MAX),
      "rollStealPacketQty stays in [10,20]",
    );
    assert(samples.includes(STEAL_QTY_MIN), "roll hits min 10");
    assert(samples.includes(STEAL_QTY_MAX), "roll hits max 20");
    assert(
      rollStealPacketQty(() => 0) === STEAL_QTY_MIN,
      "rng 0 → qty min",
    );
    assert(
      rollStealPacketQty(() => 0.999) === STEAL_QTY_MAX,
      "rng ~1 → qty max",
    );
  }
  assert(SCAM_PCT_MIN === 0.0001, "0.01% at n=1");
  assert(SCAM_PCT_CAP === 0.5, "50% at n=100000");
  assert(SCAM_PACKETS_FOR_CAP === 100_000, "100000 packets for cap");
  assert(STEAL_TIME_MULT === 2, "steal duration ×2");
  assert(scamPctFromPackets(0) === 0, "0 packets → 0%");
  assert(scamPctFromPackets(1) === 0.0001, "1 packet → 0.01%");
  assert(scamPctFromPackets(100) === 0.1, "100 packets → 10%");
  assert(scamPctFromPackets(1000) === 0.25, "1000 packets → 25%");
  assert(scamPctFromPackets(100_000) === 0.5, "100000 packets → 50%");
  {
    const mid = scamPctFromPackets(10);
    assert(
      mid > 0.0001 && mid < 0.1,
      `piecewise mid between 0.01 and 10% (got ${mid})`,
    );
  }
  assert(scamPacketsConsumed(1500) === 1500, "consume keeps 1500 under the cap");
  assert(scamPacketsConsumed(100_001) === 100_000, "consume caps at 100000");
  assert(computeScamTake(10_000, 0) === 0, "N=0 → no take");
  assert(computeScamTake(10_000, 1) === 1, "1 pkt → 0.01% of 10k");
  assert(computeScamTake(10, 1) === 0, "small balance floors take to 0");
  assert(computeScamTake(1_000_000, 1000) === 250_000, "1000 pkt → 25% of 1M");
  assert(
    computeScamTake(1_000_000, 100_000) === 500_000,
    "100000 pkt → 50% of 1M",
  );
  assert(
    scamMinutes(2, 25) >= SCAM_DURATION_MIN_MINUTES &&
      scamMinutes(2, 25) <= SCAM_DURATION_MAX_MINUTES,
    "scam duration in 1–5 min",
  );
  assert(scamMinutes(500, 10) === SCAM_DURATION_MAX_MINUTES, "hard scam caps at 5");
  assert(worldNpcAvailableMoney(1) === 1_000, "NPC Sec1 → 1k");
  assert(worldNpcAvailableMoney(40) === 100_000, "NPC Sec40 → 100k");
  assert(worldNpcAvailableMoney(2) > 1_000, "NPC Sec2 > floor");
  assert(worldCompanyAvailableMoney(100) === 5_000_000, "company Sec100 → 5M");
  assert(
    worldCompanyAvailableMoney(320) === 100_000_000,
    "company Sec320 → 100M",
  );
  assert(
    Math.round(axisStat(true, 10)) === HARDENED_RACK_NPC_SEC,
    "HardenedRack Sec = round(Firewall level 10)",
  );
  assert(
    worldNpcTargetAvailableMoney(HARDENED_RACK_NPC_ID, HARDENED_RACK_NPC_SEC) ===
      HARDENED_RACK_NPC_MONEY,
    "HardenedRack fixed money 500k",
  );
  assert(
    worldNpcTargetAvailableMoney("npc-cafe-wifi", 1) ===
      worldNpcAvailableMoney(1),
    "CafeWiFi still Sec-lerp money",
  );
  assert(
    worldNpcTargetAvailableMoney("npc-duna-the-dog", 1) === 10,
    "DunaTheDog fixed money 10",
  );
  assert(AI_RISK_EASY_MIN_CHANCE === 0.8, "AI easy ≥ 80%");
  assert(AI_RISK_MID_MIN_CHANCE === 0.5, "AI mid ≥ 50%");
  assert(AI_RISK_HARD_MIN_CHANCE === 0.3, "AI hard ≥ 30%");
  assert(
    stealSuccessChance(1, 100) === hackSuccessChance(1, 100),
    "steal chance equals raw formula (no floor)",
  );
  assert(aiRiskBandForSuccessPercent(80) === "easy", "80% → easy");
  assert(aiRiskBandForSuccessPercent(79) === "mid", "79% → mid");
  assert(aiRiskBandForSuccessPercent(50) === "mid", "50% → mid");
  assert(aiRiskBandForSuccessPercent(49) === "hard", "49% → hard");
  assert(aiRiskBandForSuccessPercent(30) === "hard", "30% → hard");
  assert(aiRiskBandForSuccessPercent(29) === null, "29% discarded");
  {
    const p10 = axisStat(true, 10);
    const stealPct = actionSuccessPercent(p10, HARDENED_RACK_NPC_SEC, "steal_data");
    const stealBand = aiRiskBandForSuccessPercent(stealPct);
    assert(
      isAiRiskTargetEligible({
        risk: stealBand!,
        secTarget: HARDENED_RACK_NPC_SEC,
        attackerPower: p10,
        attackerSpeed: p10,
        targetKind: "npc",
        hackType: "steal_data",
      }),
      `HardenedRack steal band ${stealBand} @ ${stealPct}% level 10`,
    );
    const p5 = axisStat(true, 5);
    assert(
      isAiRiskTargetEligible({
        risk: "hard",
        secTarget: HARDENED_RACK_NPC_SEC,
        attackerPower: p5,
        attackerSpeed: p10,
        targetKind: "npc",
        hackType: "steal_data",
      }) ||
        isAiRiskTargetEligible({
          risk: "mid",
          secTarget: HARDENED_RACK_NPC_SEC,
          attackerPower: p5,
          attackerSpeed: p10,
          targetKind: "npc",
          hackType: "steal_data",
        }) ||
        isAiRiskTargetEligible({
          risk: "easy",
          secTarget: HARDENED_RACK_NPC_SEC,
          attackerPower: p5,
          attackerSpeed: p10,
          targetKind: "npc",
          hackType: "steal_data",
        }),
      "HardenedRack still eligible in some steal band at Power level 5",
    );
  }

  // --- Newbie shield ---
  {
    const now = new Date();
    const young = isNewbieProtected({
      totalData: 10,
      accountCreatedAt: now,
      powerLevel: 0,
      now,
    });
    assert(young.protected === true, "newbie <50 data protected");
    assert(young.playDays === 0, "play day 0");

    const richNewbie = isNewbieProtected({
      totalData: NEWBIE_DATA_THRESHOLD,
      accountCreatedAt: now,
      powerLevel: 0,
      now,
    });
    assert(richNewbie.protected === false, ">=50 data not protected");

    const cpuExit = isNewbieProtected({
      totalData: 10,
      accountCreatedAt: now,
      powerLevel: NEWBIE_POWER_LEVEL_EXIT,
      now,
    });
    assert(cpuExit.protected === false, "CPU level 2 ends newbie shield");

    const old = new Date(now.getTime() - NEWBIE_PROTECTION_DAYS * 86_400_000);
    const aged = isNewbieProtected({
      totalData: 5,
      accountCreatedAt: old,
      powerLevel: 0,
      now,
    });
    assert(aged.protected === false, "after 14 play days always vulnerable");
    assert(aged.shouldMarkEnded === true, "day exit should persist");
    assert(
      playDaysSince(old, now) >= NEWBIE_PROTECTION_DAYS,
      "play days count UTC boundaries",
    );

    const endedFlag = isNewbieProtected({
      totalData: 5,
      accountCreatedAt: now,
      powerLevel: 0,
      shieldEnded: true,
      now,
    });
    assert(endedFlag.protected === false, "permanent flag blocks shield");
    assert(endedFlag.shouldMarkEnded === false, "already ended needs no write");
  }

  // Fresh victim has 0 data → protected
  {
    let blocked = false;
    try {
      await startHack(attackerId, {
        hackType: "steal_data",
        targetId: victimId,
        targetKind: "player",
      });
    } catch (err) {
      blocked =
        err instanceof Error &&
        "code" in err &&
        (err as { code: string }).code === "NEWBIE_PROTECTED";
    }
    assert(blocked, "cannot steal from newbie <50 data");
  }

  // Once data hits the threshold, selling back under it must not restore the shield.
  {
    await pool.query(
      `UPDATE player_state
       SET memory_used = $2, newbie_shield_ended = FALSE
       WHERE account_id = $1`,
      [victimId, NEWBIE_DATA_THRESHOLD],
    );
    const afterThreshold = await resolveNewbieShield(victimId, {
      totalData: NEWBIE_DATA_THRESHOLD,
      accountCreatedAt: new Date(),
      powerLevel: 0,
      shieldEnded: false,
      now: new Date(),
    });
    assert(afterThreshold.protected === false, "threshold ends shield");

    const { rows: flagRows } = await pool.query<{
      newbie_shield_ended: boolean;
    }>(`SELECT newbie_shield_ended FROM player_state WHERE account_id = $1`, [
      victimId,
    ]);
    assert(
      flagRows[0]?.newbie_shield_ended === true,
      "permanent end flag stored after threshold",
    );

    await pool.query(
      `UPDATE player_state SET memory_used = 5 WHERE account_id = $1`,
      [victimId],
    );
    const { rows: afterSell } = await pool.query<{
      memory_used: number;
      newbie_shield_ended: boolean;
      power_level: number;
      created_at: Date;
    }>(
      `SELECT ps.memory_used, ps.newbie_shield_ended, ps.power_level, a.created_at
       FROM player_state ps
       JOIN accounts a ON a.id = ps.account_id
       WHERE ps.account_id = $1`,
      [victimId],
    );
    const row = afterSell[0]!;
    const restored = isNewbieProtected({
      totalData: row.memory_used,
      accountCreatedAt: row.created_at,
      powerLevel: row.power_level,
      shieldEnded: row.newbie_shield_ended,
      now: new Date(),
    });
    assert(
      restored.protected === false,
      "selling data under threshold must not restore newbie shield",
    );

    // Leave victim unprotected for later smoke steps that attack them.
    await pool.query(
      `UPDATE player_state
       SET memory_used = $2, newbie_shield_ended = TRUE
       WHERE account_id = $1`,
      [victimId, NEWBIE_DATA_THRESHOLD],
    );
  }

  // Gambero system account must never resolve as a player H4CK target.
  {
    await ensureGamberoSeeded();
    // Even with shield lifted, the mentor account stays non-attackable.
    await pool.query(
      `UPDATE accounts SET created_at = now() - interval '30 days'
       WHERE id = $1`,
      [GAMBERO_ACCOUNT_ID],
    );
    await pool.query(
      `UPDATE player_state SET memory_used = 100, power_level = 5
       WHERE account_id = $1`,
      [GAMBERO_ACCOUNT_ID],
    );
    assert(
      (await resolvePlayerTarget(GAMBERO_ACCOUNT_ID)) === null,
      "Gambero UUID does not resolve as player target",
    );
    assert(
      (await resolvePlayerTarget(GAMBERO_NICK)) === null,
      "Gambero nick does not resolve as player target",
    );
    let systemBlocked = false;
    try {
      await assertTargetAttackable(
        attackerId,
        "player",
        GAMBERO_ACCOUNT_ID,
      );
    } catch (err) {
      systemBlocked =
        err instanceof Error &&
        "statusCode" in err &&
        (err as { statusCode: number }).statusCode === 404;
    }
    assert(systemBlocked, "assertTargetAttackable rejects Gambero");
    const personSearch = await searchTargetsFor(attackerId, {
      category: "person",
      q: "Gambero",
      limit: 20,
    });
    assert(
      !personSearch.results.some(
        (t) =>
          t.kind === "player" &&
          (t.id === GAMBERO_ACCOUNT_ID ||
            t.label.toLowerCase() === GAMBERO_NICK.toLowerCase()),
      ),
      "person search omits Gambero player account",
    );
  }

  // Age the victim past protection window (14 play days)
  await pool.query(
    `UPDATE accounts SET created_at = now() - interval '15 days' WHERE id = $1`,
    [victimId],
  );

  // --- Memory full blocks Steal + Start AI ---
  {
    const client = await pool.connect();
    try {
      await setMemoryUsedForTests(client, attackerId, MEMORY_CAP_NO_SERVER);
    } finally {
      client.release();
    }

    let stealBlocked = false;
    try {
      await attemptStealData(attackerId, "npc-cafe-wifi");
    } catch (err) {
      stealBlocked =
        err instanceof Error &&
        "code" in err &&
        (err as { code: string }).code === "MEMORY_FULL";
    }
    assert(stealBlocked, "steal blocked at full memory");

    let aiBlocked = false;
    try {
      await attemptStartAi(attackerId);
    } catch (err) {
      aiBlocked =
        err instanceof Error &&
        "code" in err &&
        (err as { code: string }).code === "MEMORY_FULL";
    }
    assert(aiBlocked, "start AI blocked at full memory");

    const client2 = await pool.connect();
    try {
      await setMemoryUsedForTests(client2, attackerId, 0);
    } finally {
      client2.release();
    }
  }

  // --- Steal data from NPC (force success) ---
  {
    const job = await startHack(attackerId, {
      hackType: "steal_data",
      targetId: "npc-cafe-wifi",
      targetKind: "npc",
    });
    assert(job.status === "running", "steal job running");
    assert(job.hackType === "steal_data", "type steal");

    // CafeWiFi soft band: sec_rating 1 (seeded)
    const cafeSec = 1;
    const expectedChance = stealSuccessChance(1, cafeSec); // no server → P=1
    assert(
      Math.abs(job.successChance - expectedChance) < 0.002,
      `success uses Power formula (got ${job.successChance}, want ~${expectedChance})`,
    );
    const expectedMin = hackDurationMinutes({
      hackType: "steal_data",
      secTarget: cafeSec,
      speed: 1,
      targetKind: "npc",
    });
    const durationMin =
      (new Date(job.endsAt).getTime() - new Date(job.startedAt).getTime()) /
      60_000;
    assert(
      Math.abs(durationMin - expectedMin) < 0.5,
      `duration uses Speed formula (~${expectedMin}m, got ${durationMin})`,
    );

    const statusAxes = await getH4ckStatus(attackerId);
    assert(statusAxes.stats.power === 1, "H4CK status power 1 without server");
    assert(statusAxes.levels.memoryLevel === 0, "memory level 0");

    const done = await forceCompleteJob(attackerId, "succeeded");
    assert(done.status === "succeeded", "steal succeeded");
    const stolenQty = Number((done.result as { qty?: number })?.qty ?? 0);
    assert(
      stolenQty >= STEAL_QTY_MIN && stolenQty <= STEAL_QTY_MAX,
      `steal qty in [10,20] (got ${stolenQty})`,
    );

    const status = await getH4ckStatus(attackerId);
    assert(status.packets.length === 1, "one persistent packet");
    assert(status.packets[0]!.qty === stolenQty, "packet qty matches steal");
    assert(status.memory.used === stolenQty, "memory used += qty");
    assert(status.activeJob === null, "no running job");

    const held = await searchTargetsFor(attackerId, {
      category: "person",
      q: "",
      usableOnly: true,
    });
    assert(
      held.results.some((t) => t.id === "npc-cafe-wifi" && t.kind === "npc"),
      "usableOnly held list includes CafeWiFi after steal",
    );
    const cafeHeld = held.results.find((t) => t.id === "npc-cafe-wifi");
    assert(
      cafeHeld?.estimates?.scam?.packetsHeld === stolenQty,
      "held list shows scam packetsHeld",
    );
    assert(
      cafeHeld?.estimates?.spy != null &&
        cafeHeld.estimates.spy.successChance >
          (cafeHeld.estimates.steal_data?.successChance ?? 0),
      "spy estimate higher than steal",
    );

    // Victim NPC stock unchanged (seed stock is independent of steal yield)
    const { rows } = await pool.query<{ data_stock: number }>(
      `SELECT data_stock FROM world_targets WHERE id = 'npc-cafe-wifi'`,
    );
    assert(rows[0]!.data_stock === 4, "NPC stock not consumed");
  }

  // --- Scam consumes packets on success; NPC money from Sec, never depletes ---
  {
    const { rows: cafeSec } = await pool.query<{ sec_rating: number }>(
      `SELECT sec_rating FROM world_targets WHERE id = 'npc-cafe-wifi'`,
    );
    const cafeAvailable = worldNpcAvailableMoney(cafeSec[0]!.sec_rating);
    const before = await getH4ckStatus(attackerId);
    const cafeQty = before.packets
      .filter((p) => p.subjectId === "npc-cafe-wifi")
      .reduce((s, p) => s + p.qty, 0);
    assert(cafeQty >= STEAL_QTY_MIN, "cafe steal qty present before scam");
    const beforeMoney = before.money;
    const beforeMem = before.memory.used;
    const { rows: moneyBeforeRows } = await pool.query<{ money: string }>(
      `SELECT money::text FROM world_targets WHERE id = 'npc-cafe-wifi'`,
    );
    const npcMoneyBefore = Number(moneyBeforeRows[0]!.money);

    await startHack(attackerId, {
      hackType: "scam",
      targetId: "npc-cafe-wifi",
      targetKind: "npc",
    });
    const scam = await forceCompleteJob(attackerId, "succeeded");
    assert(scam.status === "succeeded", "scam succeeded");
    const result = scam.result as {
      amount?: number;
      packetsConsumed?: number;
      packetsHeld?: number;
      infiniteBalance?: boolean;
    };
    const amount = Number(result.amount ?? 0);
    assert(
      amount === computeScamTake(cafeAvailable, cafeQty),
      `scam take matches Sec money N=${cafeQty}`,
    );
    assert(result.infiniteBalance === true, "NPC balance flagged infinite");
    assert(result.packetsHeld === cafeQty, `held ${cafeQty} at settle`);
    assert(
      result.packetsConsumed === cafeQty,
      `consumed all ${cafeQty} on success`,
    );

    const { rows: moneyAfterRows } = await pool.query<{ money: string }>(
      `SELECT money::text FROM world_targets WHERE id = 'npc-cafe-wifi'`,
    );
    assert(
      Number(moneyAfterRows[0]!.money) === npcMoneyBefore,
      "NPC money column unchanged after scam",
    );

    const after = await getH4ckStatus(attackerId);
    assert(
      !after.packets.some((p) => p.subjectId === "npc-cafe-wifi"),
      "cafe packets removed after successful scam",
    );
    assert(
      after.memory.used === beforeMem - cafeQty,
      "memory freed by scam consume",
    );
    assert(
      after.money === beforeMoney + amount,
      "attacker credited scam loot",
    );
  }

  // --- Failed scam does not consume ---
  {
    await pool.query(
      `INSERT INTO data_packets (
         owner_account_id, subject_kind, subject_id, subject_label,
         qty, source, usable_for_scam_sale, still_occupies_memory
       ) VALUES ($1, 'npc', 'npc-parking-meter', 'Parking Meter', 10, 'steal', TRUE, TRUE)`,
      [attackerId],
    );
    await pool.query(
      `UPDATE player_state
       SET memory_used = memory_used + 10, updated_at = now()
       WHERE account_id = $1`,
      [attackerId],
    );
    await pool.query(
      `UPDATE world_targets SET money = 50_000 WHERE id = 'npc-parking-meter'`,
    );

    await startHack(attackerId, {
      hackType: "scam",
      targetId: "npc-parking-meter",
      targetKind: "npc",
    });
    const failed = await forceCompleteJob(attackerId, "failed");
    assert(failed.status === "failed", "scam failed");
    const afterFail = await getH4ckStatus(attackerId);
    const meter = afterFail.packets.find(
      (p) => p.subjectId === "npc-parking-meter",
    );
    assert(meter?.qty === 10, "failed scam keeps packets");
  }

  // --- N=0 scam forbidden ---
  {
    let blocked = false;
    try {
      await startHack(attackerId, {
        hackType: "scam",
        targetId: "npc-library-wifi",
        targetKind: "npc",
      });
    } catch (err) {
      blocked =
        err instanceof Error &&
        "code" in err &&
        (err as { code: string }).code === "SCAM_NEEDS_PACKETS";
    }
    assert(blocked, "N=0 scam refused");
  }

  // --- Success with take=0 still consumes packets (broke player victim) ---
  {
    await pool.query(
      `UPDATE player_state SET money = 0 WHERE account_id = $1`,
      [victimId],
    );
    await pool.query(
      `INSERT INTO data_packets (
         owner_account_id, subject_kind, subject_id, subject_label,
         qty, source, usable_for_scam_sale, still_occupies_memory
       ) VALUES ($1, 'player', $2, 'Victim', 5, 'steal', TRUE, TRUE)`,
      [attackerId, victimId],
    );
    await pool.query(
      `UPDATE player_state
       SET memory_used = memory_used + 5, updated_at = now()
       WHERE account_id = $1`,
      [attackerId],
    );
    const beforeMem = (await getH4ckStatus(attackerId)).memory.used;
    await startHack(attackerId, {
      hackType: "scam",
      targetId: victimId,
      targetKind: "player",
    });
    const broke = await forceCompleteJob(attackerId, "succeeded");
    assert(broke.status === "succeeded", "broke-player scam succeeds");
    const amount = Number((broke.result as { amount?: number }).amount ?? -1);
    assert(amount === 0, "take=0 when player broke");
    assert(
      Number((broke.result as { packetsConsumed?: number }).packetsConsumed ?? 0) ===
        5,
      "success consumes packets even when take=0",
    );
    const after = await getH4ckStatus(attackerId);
    assert(
      !after.packets.some((p) => p.subjectId === victimId),
      "broke-player packets removed",
    );
    assert(after.memory.used === beforeMem - 5, "memory freed on take=0 consume");
  }

  // --- Concurrent consume: two lanes cannot double-spend same 100 ---
  {
    await pool.query(
      `INSERT INTO data_packets (
         owner_account_id, subject_kind, subject_id, subject_label,
         qty, source, usable_for_scam_sale, still_occupies_memory
       ) VALUES ($1, 'npc', 'npc-cafe-wifi', 'CafeWiFi', 100, 'steal', TRUE, TRUE)`,
      [attackerId],
    );
    await pool.query(
      `UPDATE player_state
       SET memory_used = memory_used + 100, updated_at = now()
       WHERE account_id = $1`,
      [attackerId],
    );

    const race = async (): Promise<number> => {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const locked = await lockUsableScamPacketsOnSubject(
          client,
          attackerId,
          "npc",
          "npc-cafe-wifi",
        );
        const held = locked.reduce((s, p) => s + p.qty, 0);
        const n = scamPacketsConsumed(held);
        const got = await consumeScamPacketsLocked(
          client,
          attackerId,
          locked,
          n,
        );
        await client.query("COMMIT");
        return got;
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      } finally {
        client.release();
      }
    };

    const [a, b] = await Promise.all([race(), race()]);
    assert(a + b === 100, `concurrent consume totals 100 (got ${a}+${b})`);
    assert(
      Math.max(a, b) === 100 && Math.min(a, b) === 0,
      "one lane takes 100, the other 0",
    );
  }

  // --- Scam reserves chosen qty; sell/list blocked; fail releases; success uses reserved ---
  {
    await installStoreApp(attackerId, "bigblackmarket");
    // Fresh subject so leftover packets from earlier cases cannot skew counts.
    const subjectId = "npc-city-cctv";
    await pool.query(
      `DELETE FROM data_packets
       WHERE owner_account_id = $1 AND subject_id = $2`,
      [attackerId, subjectId],
    );
    await pool.query(
      `INSERT INTO data_packets (
         owner_account_id, subject_kind, subject_id, subject_label,
         qty, source, usable_for_scam_sale, still_occupies_memory
       ) VALUES ($1, 'npc', $2, 'City CCTV', 80, 'steal', TRUE, TRUE)`,
      [attackerId, subjectId],
    );
    await pool.query(
      `UPDATE player_state
       SET memory_used = memory_used + 80, updated_at = now()
       WHERE account_id = $1`,
      [attackerId],
    );

    let badQty = false;
    try {
      await startHack(attackerId, {
        hackType: "scam",
        targetId: subjectId,
        targetKind: "npc",
        packetQty: 0,
      });
    } catch (err) {
      badQty =
        err instanceof Error &&
        "code" in err &&
        (err as { code: string }).code === "SCAM_PACKET_QTY_INVALID";
    }
    assert(badQty, "packetQty 0 refused with clear code");

    let missing = false;
    try {
      await startHack(attackerId, {
        hackType: "scam",
        targetId: "npc-library-wifi",
        targetKind: "npc",
        packetQty: 1,
      });
    } catch (err) {
      missing =
        err instanceof Error &&
        "code" in err &&
        (err as { code: string }).code === "SCAM_NEEDS_PACKETS";
    }
    assert(missing, "missing data refused with SCAM_NEEDS_PACKETS");

    const beforeFree = await sumUsableScamQtyOnSubject(
      attackerId,
      "npc",
      subjectId,
    );
    assert(beforeFree === 80, "city-cctv starts with 80 free");

    const job = await startHack(attackerId, {
      hackType: "scam",
      targetId: subjectId,
      targetKind: "npc",
      packetQty: 30,
    });
    assert(job.reservedPacketQty === 30, "job stores reserved qty");
    assert(
      (await sumUsableScamQtyOnSubject(attackerId, "npc", subjectId)) === 50,
      "50 free after reserving 30 of 80",
    );

    const reservedRows = await pool.query<{
      id: string;
      qty: number;
    }>(
      `SELECT id, qty
       FROM data_packets
       WHERE owner_account_id = $1
         AND subject_id = $2
         AND reserved_by_job_id = $3`,
      [attackerId, subjectId, job.id],
    );
    assert(reservedRows.rows.length === 1, "one reserved packet row");
    assert(Number(reservedRows.rows[0]!.qty) === 30, "reserved qty 30");
    const reservedId = reservedRows.rows[0]!.id;

    let sellBlocked = false;
    try {
      await sellSubjectQtyToNpc(attackerId, "npc", subjectId, 60);
    } catch (err) {
      sellBlocked =
        err instanceof Error &&
        "code" in err &&
        (err as { code: string }).code === "INSUFFICIENT_DATA";
    }
    assert(sellBlocked, "cannot sell more than free (reserved excluded)");

    let listBlocked = false;
    try {
      await createMarketListingFromSubject(
        attackerId,
        "npc",
        subjectId,
        60,
        1000,
      );
    } catch (err) {
      listBlocked =
        err instanceof Error &&
        "code" in err &&
        (err as { code: string }).code === "INSUFFICIENT_DATA";
    }
    assert(listBlocked, "cannot list more than free (reserved excluded)");

    let reservedListBlocked = false;
    try {
      await createMarketListing(attackerId, reservedId, 900);
    } catch (err) {
      reservedListBlocked =
        err instanceof Error &&
        "code" in err &&
        (err as { code: string }).code === "PACKET_RESERVED";
    }
    assert(reservedListBlocked, "direct list of reserved packet blocked");

    let reservedSellBlocked = false;
    try {
      await sellPacketToNpc(attackerId, reservedId);
    } catch (err) {
      reservedSellBlocked =
        err instanceof Error &&
        "code" in err &&
        (err as { code: string }).code === "PACKET_RESERVED";
    }
    assert(reservedSellBlocked, "direct sell of reserved packet blocked");

    const failed = await forceCompleteJob(attackerId, "failed");
    assert(failed.status === "failed", "reserved scam failed");
    assert(
      (await sumUsableScamQtyOnSubject(attackerId, "npc", subjectId)) === 80,
      "fail releases reserved data back to free pool",
    );

    await startHack(attackerId, {
      hackType: "scam",
      targetId: subjectId,
      targetKind: "npc",
      packetQty: 25,
    });
    const { rows: camSec } = await pool.query<{ sec_rating: number }>(
      `SELECT sec_rating FROM world_targets WHERE id = $1`,
      [subjectId],
    );
    assert(camSec[0], "city-cctv world target exists");
    const available = worldNpcTargetAvailableMoney(
      subjectId,
      camSec[0]!.sec_rating,
    );
    const ok = await forceCompleteJob(attackerId, "succeeded");
    const result = ok.result as {
      amount?: number;
      packetsHeld?: number;
      packetsConsumed?: number;
    };
    assert(result.packetsHeld === 25, "success uses reserved qty, not recount");
    assert(result.packetsConsumed === 25, "consumes reserved qty");
    assert(
      Number(result.amount ?? -1) === computeScamTake(available, 25),
      "take from reserved qty formula",
    );
    assert(
      (await sumUsableScamQtyOnSubject(attackerId, "npc", subjectId)) === 55,
      "55 free remain after consuming 25",
    );
  }

  // --- Police raid spares reserved data then releases cancelled job reserve ---
  {
    await pool.query(
      `INSERT INTO data_packets (
         owner_account_id, subject_kind, subject_id, subject_label,
         qty, source, usable_for_scam_sale, still_occupies_memory
       ) VALUES
         ($1, 'npc', 'npc-cafe-wifi', 'CafeWiFi', 12, 'steal', TRUE, TRUE),
         ($1, 'npc', 'npc-library-wifi', 'Library', 7, 'steal', TRUE, TRUE)`,
      [attackerId],
    );
    await pool.query(
      `UPDATE player_state
       SET memory_used = memory_used + 19, updated_at = now()
       WHERE account_id = $1`,
      [attackerId],
    );
    const running = await startHack(attackerId, {
      hackType: "scam",
      targetId: "npc-cafe-wifi",
      targetKind: "npc",
      packetQty: 12,
    });
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `SELECT account_id FROM player_state WHERE account_id = $1 FOR UPDATE`,
        [attackerId],
      );
      const raid = await applyPoliceRaid(client, attackerId);
      await client.query("COMMIT");
      assert(raid.confiscatedQty >= 7, "unreserved library data confiscated");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
    const { rows: cafeLeft } = await pool.query<{ qty: string }>(
      `SELECT COALESCE(SUM(qty),0)::text AS qty FROM data_packets
       WHERE owner_account_id = $1 AND subject_id = 'npc-cafe-wifi'`,
      [attackerId],
    );
    assert(Number(cafeLeft[0]!.qty) === 12, "reserved cafe data survived raid");
    assert(
      (await sumUsableScamQtyOnSubject(attackerId, "npc", "npc-cafe-wifi")) ===
        12,
      "after raid cancel, reserved cafe data is free again",
    );
    const { rows: jobStatus } = await pool.query<{ status: string }>(
      `SELECT status FROM hack_jobs WHERE id = $1`,
      [running.id],
    );
    assert(
      jobStatus[0]!.status === "cancelled_by_police",
      "running scam cancelled by police",
    );
    await pool.query(
      `UPDATE player_state
       SET police_lock_until = NULL, tracking = 0, updated_at = now()
       WHERE account_id = $1`,
      [attackerId],
    );
  }

  // --- Player cancel: full money refund + release reserved data, no heat ---
  {
    await pool.query(
      `UPDATE player_state
       SET money = $2, tracking = 0, police_lock_until = NULL, updated_at = now()
       WHERE account_id = $1`,
      [attackerId, HIDDEN_PORT_COST + SABOTAGE_COST + 50_000],
    );
    await pool.query(
      `DELETE FROM data_packets WHERE owner_account_id = $1`,
      [attackerId],
    );
    await pool.query(
      `UPDATE player_state SET memory_used = 0 WHERE account_id = $1`,
      [attackerId],
    );

    const beforePort = await pool.query<{ money: string; tracking: number }>(
      `SELECT money::text AS money, tracking FROM player_state WHERE account_id = $1`,
      [attackerId],
    );
    const moneyBeforePort = Number(beforePort.rows[0]!.money);
    const trackingBefore = Number(beforePort.rows[0]!.tracking);

    const portJob = await startHack(attackerId, {
      hackType: "hidden_port",
      targetId: "npc-duna-the-dog",
      targetKind: "npc",
    });
    assert(portJob.moneyCost === HIDDEN_PORT_COST, "port money_cost recorded");
    const afterDebit = await pool.query<{ money: string }>(
      `SELECT money::text AS money FROM player_state WHERE account_id = $1`,
      [attackerId],
    );
    assert(
      Number(afterDebit.rows[0]!.money) === moneyBeforePort - HIDDEN_PORT_COST,
      "Hidden Port debited at start before cancel",
    );

    const cancelled = await cancelHack(attackerId, portJob.id);
    assert(cancelled.ok && !cancelled.alreadyCancelled, "cancel ok");
    assert(cancelled.job.status === "cancelled", "status cancelled");
    assert(
      cancelled.refundedMoney === HIDDEN_PORT_COST,
      "full Hidden Port refund",
    );
    assert(cancelled.packetsReleased === 0, "no packets on Hidden Port");

    const afterCancel = await pool.query<{ money: string; tracking: number }>(
      `SELECT money::text AS money, tracking FROM player_state WHERE account_id = $1`,
      [attackerId],
    );
    assert(
      Number(afterCancel.rows[0]!.money) === moneyBeforePort,
      "money restored after cancel",
    );
    assert(
      Number(afterCancel.rows[0]!.tracking) === trackingBefore,
      "no heat on cancel",
    );

    const again = await cancelHack(attackerId, portJob.id);
    assert(again.alreadyCancelled, "cancel idempotent");
    assert(again.refundedMoney === 0, "no double refund");
    const afterIdem = await pool.query<{ money: string }>(
      `SELECT money::text AS money FROM player_state WHERE account_id = $1`,
      [attackerId],
    );
    assert(
      Number(afterIdem.rows[0]!.money) === moneyBeforePort,
      "money unchanged on idempotent cancel",
    );

    await pool.query(
      `INSERT INTO data_packets (
         owner_account_id, subject_kind, subject_id, subject_label,
         qty, source, usable_for_scam_sale, still_occupies_memory
       ) VALUES ($1, 'npc', 'npc-cafe-wifi', 'CafeWiFi', 8, 'steal', TRUE, TRUE)`,
      [attackerId],
    );
    await pool.query(
      `UPDATE player_state SET memory_used = 8 WHERE account_id = $1`,
      [attackerId],
    );
    const scamJob = await startHack(attackerId, {
      hackType: "scam",
      targetId: "npc-cafe-wifi",
      targetKind: "npc",
      packetQty: 5,
    });
    assert(scamJob.reservedPacketQty === 5, "scam reserved 5");
    assert(
      (await sumUsableScamQtyOnSubject(attackerId, "npc", "npc-cafe-wifi")) ===
        3,
      "3 free after reserve",
    );
    const scamCancel = await cancelHack(attackerId, scamJob.id);
    assert(scamCancel.packetsReleased === 5, "scam cancel releases 5");
    assert(
      (await sumUsableScamQtyOnSubject(attackerId, "npc", "npc-cafe-wifi")) ===
        8,
      "all scam data free after cancel",
    );

    const finished = await startHack(attackerId, {
      hackType: "steal_data",
      targetId: "npc-duna-the-dog",
      targetKind: "npc",
    });
    await forceCompleteJob(attackerId, "succeeded", finished.id);
    let finishedRefuse = false;
    try {
      await cancelHack(attackerId, finished.id);
    } catch (err: unknown) {
      finishedRefuse =
        err instanceof Error &&
        (err as { statusCode?: number }).statusCode === 409;
    }
    assert(finishedRefuse, "cannot cancel already finished hack");

    const cancelHist = await listH4ckHistory(attackerId, {
      status: "cancelled",
      limit: 10,
    });
    assert(
      cancelHist.entries.some((e) => e.id === portJob.id),
      "cancelled jobs appear in history",
    );
  }

  // --- Steal from aged victim player (no stock loss) ---
  {
    await pool.query(
      `UPDATE player_state SET memory_used = 20, money = 3000 WHERE account_id = $1`,
      [victimId],
    );
    // Fake victim packets so memory_used is coherent (optional)
    await startHack(attackerId, {
      hackType: "steal_data",
      targetId: victimId,
      targetKind: "player",
    });
    const stolen = await forceCompleteJob(attackerId, "succeeded");
    assert(stolen.status === "succeeded", "player steal ok");

    const { rows } = await pool.query<{ memory_used: number; money: string }>(
      `SELECT memory_used, money::text FROM player_state WHERE account_id = $1`,
      [victimId],
    );
    assert(rows[0]!.memory_used === 20, "victim stock unchanged after steal");
    assert(Number(rows[0]!.money) === 3000, "victim money unchanged after steal");
  }

  // --- NPC sale 100×qty frees memory (via BigBlackMarket gate) ---
  {
    await pool.query(
      `UPDATE player_state SET money = money + $2 WHERE account_id = $1`,
      [attackerId, BIG_BLACK_MARKET_PRICE],
    );
    try {
      await installStoreApp(attackerId, "bigblackmarket");
    } catch (err) {
      // May already be installed by the scam-reserve cases above.
      if (
        !(err instanceof Error) ||
        !("statusCode" in err) ||
        (err as { statusCode: number }).statusCode !== 409
      ) {
        throw err;
      }
    }
    // Ensure sale fodder exists (earlier police-raid case may have seized it).
    await pool.query(
      `DELETE FROM data_packets
       WHERE owner_account_id = $1 AND subject_id = 'npc-parking-meter'`,
      [attackerId],
    );
    await pool.query(
      `INSERT INTO data_packets (
         owner_account_id, subject_kind, subject_id, subject_label,
         qty, source, usable_for_scam_sale, still_occupies_memory
       ) VALUES ($1, 'npc', 'npc-parking-meter', 'Parking Meter', 10, 'steal', TRUE, TRUE)`,
      [attackerId],
    );
    await pool.query(
      `UPDATE player_state
       SET memory_used = (
         SELECT COALESCE(SUM(qty), 0) FROM data_packets
         WHERE owner_account_id = $1 AND still_occupies_memory = TRUE
       ),
       updated_at = now()
       WHERE account_id = $1`,
      [attackerId],
    );
    const status = await getH4ckStatus(attackerId);
    const packet = status.packets.find(
      (p) => p.subjectId === "npc-parking-meter",
    );
    assert(packet, "parking-meter packet held for sale");
    const usedBefore = status.memory.used;
    const moneyBefore = status.money;
    const sale = await sellPacketToNpc(attackerId, packet!.id);
    assert(
      sale.paid === packet!.qty * NPC_DATA_SALE_PRICE_PER_UNIT,
      "sale 100×qty",
    );
    assert(sale.paid === packet!.qty * 100, "sale uses unit price 100");
    const after = await getH4ckStatus(attackerId);
    assert(
      after.memory.used === usedBefore - packet!.qty,
      "memory freed on sale",
    );
    assert(after.money === moneyBefore + sale.paid, "sale credited");
    assert(
      !after.packets.some((p) => p.id === packet!.id),
      "packet removed after sale",
    );
  }

  // --- Target picker search (person / company / nation) ---
  {
    const emptyPerson = await searchTargetsFor(attackerId, {
      category: "person",
      q: "",
    });
    assert(emptyPerson.results.length === 0, "person empty q → no results");

    const heldEmpty = await searchTargetsFor(attackerId, {
      category: "person",
      q: "",
      usableOnly: true,
    });
    // May be empty early; after steal smoke below we re-check when possible.
    assert(
      Array.isArray(heldEmpty.results),
      "usableOnly empty q returns results array",
    );

    const cafe = await searchTargetsFor(attackerId, {
      category: "person",
      q: "Cafe",
    });
    assert(
      cafe.results.some((t) => t.id === "npc-cafe-wifi"),
      "person search finds CafeWiFi NPC",
    );

    const victimNick = (
      await pool.query<{ nick: string }>(
        `SELECT nick FROM userfaces_profiles WHERE account_id = $1`,
        [victimId],
      )
    ).rows[0]!.nick;
    // Use a longer prefix so polluted local DBs (many smoke nicks) still hit
    // within the search page limit while remaining a true prefix query.
    const prefixLen = Math.min(8, Math.max(3, victimNick.length));
    const players = await searchTargetsFor(attackerId, {
      category: "person",
      q: victimNick.slice(0, prefixLen),
    });
    assert(
      players.results.some((t) => t.id === victimId && t.kind === "player"),
      "person search finds player nick prefix",
    );
    // Contains match (not prefix-only): mid-string query must still hit.
    if (victimNick.length >= 4) {
      const mid = victimNick.slice(1, Math.min(4, victimNick.length));
      const midHits = await searchTargetsFor(attackerId, {
        category: "person",
        q: mid,
      });
      assert(
        midHits.results.some((t) => t.id === victimId && t.kind === "player"),
        "person search finds player nick by contains (mid-string)",
      );
    }
    const cafeMid = await searchTargetsFor(attackerId, {
      category: "person",
      q: "WiFi",
    });
    assert(
      cafeMid.results.some((t) => t.id === "npc-cafe-wifi"),
      "person search finds CafeWiFi by mid-string contains",
    );

    const cos = await searchTargetsFor(attackerId, {
      category: "company",
      q: "a",
    });
    assert(cos.results.length > 0, "company search returns matches");
    assert(
      cos.results.every((t) => t.kind === "company"),
      "company search only companies",
    );

    const nations = await searchTargetsFor(attackerId, {
      category: "nation",
    });
    assert(nations.results.length >= 20, "nation list has geopolitics states");
    assert(
      nations.results.every((t) => t.kind === "state" && t.power != null),
      "nation results are states with power",
    );
    for (let i = 1; i < nations.results.length; i++) {
      assert(
        (nations.results[i - 1]!.power ?? 0) >=
          (nations.results[i]!.power ?? 0),
        "nations sorted strongest-first",
      );
    }
    const top = nations.results[0]!;
    const goliaPower = statePowerFromSeed("golia");
    assert(
      (top.power ?? 0) >= goliaPower || top.id === "state-golia",
      "top nation power is among strongest seeds",
    );

    const scamOnly = await searchTargetsFor(attackerId, {
      category: "person",
      q: "Cafe",
      usableOnly: true,
    });
    // Packet was sold earlier — Cafe may no longer have usable intel
    assert(
      scamOnly.results.every((t) => t.hasUsableIntel),
      "usableOnly filters to intel-bearing targets",
    );
  }

  // --- Steal uses raw chance (no floor); same as scam/disinfo base ---
  {
    const hardNationId = "golia";
    const hardSec = stateTargetSecurity(statePowerFromSeed(hardNationId));
    const raw = hackSuccessChance(1, hardSec); // low-level, no server
    assert(raw < 0.05, `hard nation raw chance tiny (got ${raw})`);
    assert(
      stealSuccessChance(1, hardSec) === raw,
      "steal equals raw (no floor)",
    );

    const nations = await searchTargetsFor(attackerId, {
      category: "nation",
      q: "Golia",
    });
    const golia = nations.results.find((t) => t.id === "state-golia");
    assert(golia != null, "golia listed");
    assert(
      golia!.estimates?.steal_data != null &&
        Math.abs(golia!.estimates.steal_data.successChance - raw) < 0.002,
      `UI steal preview raw (got ${golia!.estimates?.steal_data?.successChance})`,
    );
    assert(
      golia!.estimates?.scam != null &&
        Math.abs(golia!.estimates.scam.successChance - raw) < 0.002,
      `UI scam preview raw (got ${golia!.estimates?.scam?.successChance})`,
    );

    async function clearHeat(): Promise<void> {
      await pool.query(
        `UPDATE player_state
         SET tracking = 0, police_lock_until = NULL
         WHERE account_id = $1`,
        [attackerId],
      );
    }

    const stealJob = await startHack(attackerId, {
      hackType: "steal_data",
      targetId: "state-golia",
      targetKind: "state",
    });
    assert(
      Math.abs(stealJob.successChance - raw) < 0.002,
      `authoritative steal raw (got ${stealJob.successChance})`,
    );
    await forceCompleteJob(attackerId, "failed");
    await clearHeat();
  }

  // Temporary effects infra: insert → estimate/startHack shift → expire.
  {
    await pool.query(
      `UPDATE player_state
       SET tracking = 0, police_lock_until = NULL
       WHERE account_id = $1`,
      [attackerId],
    );
    const probeTargetId = "npc-duna-the-dog";
    const beforeSearch = await searchTargetsFor(attackerId, {
      category: "person",
      q: "Duna",
      limit: 5,
    });
    const before = beforeSearch.results.find((t) => t.id === probeTargetId);
    assert(before?.estimates?.steal_data, "baseline steal estimate present");
    const baseChance = before.estimates.steal_data.successChance;
    const baseMs = before.estimates.steal_data.durationMs;

    let rejectedUnknown = false;
    try {
      await insertTemporaryEffect({
        subjectKind: "npc",
        subjectId: probeTargetId,
        effectType: "infra_probe",
        sourceAccountId: attackerId,
        payload: { successChanceDeltaPp: 80, durationMult: 0.5 },
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      });
    } catch (err) {
      rejectedUnknown =
        err instanceof Error &&
        (err as { code?: string }).code === "TEMP_EFFECT_TYPE_UNKNOWN";
    }
    assert(rejectedUnknown, "insert rejects unknown effect types");

    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
    const inserted = await insertTemporaryEffect({
      subjectKind: "npc",
      subjectId: probeTargetId,
      effectType: "hidden_port",
      sourceAccountId: attackerId,
      // Forged numbers must be overwritten by shared constants.
      payload: {
        successChanceDeltaPp: 80,
        durationMult: 0.1,
        attackerScoped: false,
        successChanceCap: 1,
      },
      expiresAt,
    });
    assert(inserted.status === "active", "inserted effect active");
    assert(
      inserted.payload.successChanceDeltaPp === HIDDEN_PORT_SUCCESS_DELTA_PP &&
        inserted.payload.durationMult === HIDDEN_PORT_DURATION_MULT &&
        inserted.payload.attackerScoped === true &&
        inserted.payload.successChanceCap === HIDDEN_PORT_SUCCESS_CHANCE_CAP,
      "insert sanitizes hidden_port payload to shared constants",
    );

    const active = await listActiveTemporaryEffects("npc", probeTargetId);
    assert(
      active.some((e) => e.id === inserted.id),
      "listActive sees hidden_port",
    );

    const expected = applyTemporaryEffectsToEstimate({
      successChance: baseChance,
      durationMs: baseMs,
      attackerAccountId: attackerId,
      effects: [
        {
          effectType: "hidden_port",
          sourceAccountId: attackerId,
          payload: inserted.payload,
        },
      ],
    });

    const afterSearch = await searchTargetsFor(attackerId, {
      category: "person",
      q: "Duna",
      limit: 5,
    });
    const after = afterSearch.results.find((t) => t.id === probeTargetId);
    assert(after?.estimates?.steal_data, "boosted steal estimate present");
    assert(
      Math.abs(
        after.estimates.steal_data.successChance - expected.successChance,
      ) < 0.002,
      `estimate chance reflects effect (got ${after.estimates.steal_data.successChance}, want ${expected.successChance})`,
    );
    assert(
      after.estimates.steal_data.durationMs === expected.durationMs,
      `estimate duration reflects effect (got ${after.estimates.steal_data.durationMs}, want ${expected.durationMs})`,
    );

    const job = await startHack(attackerId, {
      hackType: "steal_data",
      targetId: probeTargetId,
      targetKind: "npc",
    });
    assert(
      Math.abs(job.successChance - expected.successChance) < 0.002,
      `startHack chance reflects effect (got ${job.successChance})`,
    );
    const jobMs =
      new Date(job.endsAt).getTime() - new Date(job.startedAt).getTime();
    assert(
      Math.abs(jobMs - expected.durationMs) < 2_000,
      `startHack duration reflects effect (got ${jobMs}, want ~${expected.durationMs})`,
    );
    await forceCompleteJob(attackerId, "failed");

    await pool.query(
      `UPDATE temporary_effects
       SET expires_at = now() - interval '1 second'
       WHERE id = $1`,
      [inserted.id],
    );
    const expiredCount = await expireDueTemporaryEffects();
    assert(expiredCount >= 1, "expireDueTemporaryEffects marks past-due");
    const afterExpire = await listActiveTemporaryEffects("npc", probeTargetId);
    assert(
      !afterExpire.some((e) => e.id === inserted.id),
      "expired effect no longer active",
    );

    await pool.query(`DELETE FROM temporary_effects WHERE id = $1`, [
      inserted.id,
    ]);
  }

  // Hidden Port: debit at start, plant buff, later Steal boosted for planter only.
  {
    await pool.query(
      `UPDATE player_state
       SET money = $2, tracking = 0, police_lock_until = NULL
       WHERE account_id = $1`,
      [attackerId, HIDDEN_PORT_COST + 5_000],
    );
    await pool.query(
      `UPDATE player_state
       SET tracking = 0, police_lock_until = NULL
       WHERE account_id = $1`,
      [victimId],
    );

    const probeTargetId = "npc-duna-the-dog";
    const beforeMoney = await pool.query<{ money: string }>(
      `SELECT money::text AS money FROM player_state WHERE account_id = $1`,
      [attackerId],
    );
    const moneyBefore = Number(beforeMoney.rows[0]!.money);

    const plant = await startHack(attackerId, {
      hackType: "hidden_port",
      targetId: probeTargetId,
      targetKind: "npc",
    });
    const afterDebit = await pool.query<{ money: string }>(
      `SELECT money::text AS money FROM player_state WHERE account_id = $1`,
      [attackerId],
    );
    assert(
      Number(afterDebit.rows[0]!.money) === moneyBefore - HIDDEN_PORT_COST,
      "Hidden Port debits cost at start",
    );
    const planted = await forceCompleteJob(attackerId, "succeeded");
    assert(planted.status === "succeeded", "Hidden Port plant succeeds");
    assert(
      planted.result && planted.result.ok === true,
      "Hidden Port result ok",
    );

    const effects = await listActiveTemporaryEffects("npc", probeTargetId);
    const mine = effects.find(
      (e) =>
        e.effectType === "hidden_port" && e.sourceAccountId === attackerId,
    );
    assert(mine, "hidden_port effect active for planter");
    assert(
      mine.payload.successChanceDeltaPp === HIDDEN_PORT_SUCCESS_DELTA_PP &&
        mine.payload.durationMult === HIDDEN_PORT_DURATION_MULT &&
        mine.payload.successChanceCap === HIDDEN_PORT_SUCCESS_CHANCE_CAP &&
        mine.payload.attackerScoped === true,
      "hidden_port payload matches shared constants",
    );

    const boosted = await searchTargetsFor(attackerId, {
      category: "person",
      q: "Duna",
      limit: 5,
    });
    const boostedTarget = boosted.results.find((t) => t.id === probeTargetId);
    assert(
      boostedTarget?.estimates?.steal_data &&
        boostedTarget.estimates.hidden_port,
      "estimates include steal + hidden_port",
    );

    // Fresh victim account has no port: their steal estimate must be lower / longer.
    await installStoreApp(victimId, "h4ck");
    await pool.query(
      `UPDATE player_state SET money = 50_000 WHERE account_id = $1`,
      [victimId],
    );
    const otherView = await searchTargetsFor(victimId, {
      category: "person",
      q: "Duna",
      limit: 5,
    });
    const otherTarget = otherView.results.find((t) => t.id === probeTargetId);
    assert(otherTarget?.estimates?.steal_data, "other attacker baseline");
    assert(
      boostedTarget!.estimates!.steal_data.successChance >
        otherTarget!.estimates!.steal_data.successChance ||
        boostedTarget!.estimates!.steal_data.durationMs <
          otherTarget!.estimates!.steal_data.durationMs,
      "planter sees Hidden Port buff; other attacker does not",
    );

    // Fail-only probe on player target.
    await pool.query(
      `UPDATE player_state
       SET money = $2, tracking = 0, police_lock_until = NULL
       WHERE account_id = $1`,
      [attackerId, HIDDEN_PORT_COST + 1_000],
    );
    // Age victim past newbie shield.
    await pool.query(
      `UPDATE accounts SET created_at = now() - interval '20 days' WHERE id = $1`,
      [victimId],
    );
    await pool.query(
      `UPDATE player_state SET memory_used = 60 WHERE account_id = $1`,
      [victimId],
    );
    const failPlant = await startHack(attackerId, {
      hackType: "hidden_port",
      targetId: victimId,
      targetKind: "player",
    });
    assert(failPlant.hackType === "hidden_port", "player Hidden Port starts");
    await forceCompleteJob(attackerId, "failed");
    const probes = await pool.query<{ kind: string; title: string }>(
      `SELECT kind, title FROM os_notifications
       WHERE account_id = $1 AND kind = 'hidden_port_probe'
       ORDER BY created_at DESC LIMIT 1`,
      [victimId],
    );
    assert(
      probes.rows[0]?.kind === "hidden_port_probe",
      "failed Hidden Port notifies player target",
    );

    await pool.query(
      `DELETE FROM temporary_effects
       WHERE source_account_id = $1 OR subject_id = $2`,
      [attackerId, probeTargetId],
    );
  }

  // Sabotage: debit, consume 100 company data, stack income reduction.
  {
    const companyId = "company-civicnet-domo";
    await pool.query(
      `UPDATE player_state
       SET money = $2, tracking = 0, police_lock_until = NULL, memory_used = 120
       WHERE account_id = $1`,
      [attackerId, SABOTAGE_COST + 20_000],
    );
    await pool.query(
      `DELETE FROM data_packets WHERE owner_account_id = $1 AND subject_id = $2`,
      [attackerId, companyId],
    );
    await pool.query(
      `INSERT INTO data_packets (
         owner_account_id, subject_kind, subject_id, subject_label,
         qty, source, usable_for_scam_sale, still_occupies_memory
       ) VALUES ($1, 'company', $2, 'CivicNet Domo', 100, 'steal', TRUE, TRUE)`,
      [attackerId, companyId],
    );

    const moneyBefore = Number(
      (
        await pool.query<{ money: string }>(
          `SELECT money::text AS money FROM player_state WHERE account_id = $1`,
          [attackerId],
        )
      ).rows[0]!.money,
    );
    const job = await startHack(attackerId, {
      hackType: "sabotage",
      targetId: companyId,
      targetKind: "company",
    });
    assert(job.hackType === "sabotage", "sabotage job starts");
    const moneyAfterStart = Number(
      (
        await pool.query<{ money: string }>(
          `SELECT money::text AS money FROM player_state WHERE account_id = $1`,
          [attackerId],
        )
      ).rows[0]!.money,
    );
    assert(
      moneyAfterStart === moneyBefore - SABOTAGE_COST,
      "sabotage debits at start",
    );
    const done = await forceCompleteJob(attackerId, "succeeded");
    assert(done.status === "succeeded" && done.result?.ok === true, "sabotage ok");
    assert(
      done.result?.packetsConsumed === SABOTAGE_PACKETS_CONSUMED,
      "sabotage consumes 100 data",
    );
    const effects = await listActiveTemporaryEffects("company", companyId);
    const sab = effects.filter((e) => e.effectType === "sabotage");
    assert(sab.length >= 1, "sabotage effect active");
    assert(
      sab[0]!.payload.incomeReductionPct === SABOTAGE_INCOME_REDUCTION_PCT,
      "sabotage payload sanitized",
    );

    // Stack a second sabotage.
    await pool.query(
      `INSERT INTO data_packets (
         owner_account_id, subject_kind, subject_id, subject_label,
         qty, source, usable_for_scam_sale, still_occupies_memory
       ) VALUES ($1, 'company', $2, 'CivicNet Domo', 100, 'steal', TRUE, TRUE)`,
      [attackerId, companyId],
    );
    await pool.query(
      `UPDATE player_state SET money = money + $2, memory_used = memory_used + 100 WHERE account_id = $1`,
      [attackerId, SABOTAGE_COST + 1],
    );
    await startHack(attackerId, {
      hackType: "sabotage",
      targetId: companyId,
      targetKind: "company",
    });
    await forceCompleteJob(attackerId, "succeeded");
    const stacked = (
      await listActiveTemporaryEffects("company", companyId)
    ).filter((e) => e.effectType === "sabotage");
    assert(stacked.length >= 2, "sabotage effects stack");

    await pool.query(
      `DELETE FROM temporary_effects WHERE subject_id = $1 AND effect_type = 'sabotage'`,
      [companyId],
    );
    await pool.query(
      `DELETE FROM data_packets WHERE owner_account_id = $1 AND subject_id = $2`,
      [attackerId, companyId],
    );

    // Soft-fail when usable data vanishes mid-job: refund the prepaid cost.
    await pool.query(
      `UPDATE player_state
       SET money = $2, tracking = 0, police_lock_until = NULL, memory_used = 120
       WHERE account_id = $1`,
      [attackerId, SABOTAGE_COST + 5_000],
    );
    await pool.query(
      `INSERT INTO data_packets (
         owner_account_id, subject_kind, subject_id, subject_label,
         qty, source, usable_for_scam_sale, still_occupies_memory
       ) VALUES ($1, 'company', $2, 'CivicNet Domo', 100, 'steal', TRUE, TRUE)`,
      [attackerId, companyId],
    );
    const moneyBeforeRace = Number(
      (
        await pool.query<{ money: string }>(
          `SELECT money::text AS money FROM player_state WHERE account_id = $1`,
          [attackerId],
        )
      ).rows[0]!.money,
    );
    await startHack(attackerId, {
      hackType: "sabotage",
      targetId: companyId,
      targetKind: "company",
    });
    await pool.query(
      `DELETE FROM data_packets WHERE owner_account_id = $1 AND subject_id = $2`,
      [attackerId, companyId],
    );
    const raced = await forceCompleteJob(attackerId, "succeeded");
    assert(raced.status === "failed", "sabotage soft-fails without data");
    assert(raced.result?.ok === false, "sabotage race result not ok");
    assert(
      raced.result?.refunded === SABOTAGE_COST,
      "sabotage race refunds prepaid cost",
    );
    const moneyAfterRace = Number(
      (
        await pool.query<{ money: string }>(
          `SELECT money::text AS money FROM player_state WHERE account_id = $1`,
          [attackerId],
        )
      ).rows[0]!.money,
    );
    assert(
      moneyAfterRace === moneyBeforeRace,
      "sabotage race restores prepaid money",
    );
    const raceEffects = (
      await listActiveTemporaryEffects("company", companyId)
    ).filter((e) => e.effectType === "sabotage");
    assert(raceEffects.length === 0, "sabotage race applies no effect");
  }

  // Block Services: debit, stack nation income reduction, sanitize payload.
  {
    const nationId = "state-golia";
    await pool.query(
      `UPDATE player_state
       SET money = $2, tracking = 0, police_lock_until = NULL
       WHERE account_id = $1`,
      [attackerId, BLOCK_SERVICES_COST * 3],
    );
    await pool.query(
      `DELETE FROM temporary_effects
       WHERE subject_id = $1 AND effect_type = 'block_services'`,
      [nationId],
    );

    let rejectedPerson = false;
    try {
      await startHack(attackerId, {
        hackType: "block_services",
        targetId: "npc-duna-the-dog",
        targetKind: "npc",
      });
    } catch (err) {
      rejectedPerson =
        err instanceof Error &&
        (err as { code?: string }).code === "BLOCK_SERVICES_NATION_ONLY";
    }
    assert(rejectedPerson, "Block Services rejects non-nation targets");

    const moneyBefore = Number(
      (
        await pool.query<{ money: string }>(
          `SELECT money::text AS money FROM player_state WHERE account_id = $1`,
          [attackerId],
        )
      ).rows[0]!.money,
    );
    const job = await startHack(attackerId, {
      hackType: "block_services",
      targetId: nationId,
      targetKind: "state",
    });
    assert(job.hackType === "block_services", "block_services job starts");
    const moneyAfterStart = Number(
      (
        await pool.query<{ money: string }>(
          `SELECT money::text AS money FROM player_state WHERE account_id = $1`,
          [attackerId],
        )
      ).rows[0]!.money,
    );
    assert(
      moneyAfterStart === moneyBefore - BLOCK_SERVICES_COST,
      "block_services debits at start",
    );
    const done = await forceCompleteJob(attackerId, "succeeded");
    assert(
      done.status === "succeeded" && done.result?.ok === true,
      "block_services ok",
    );
    const effects = await listActiveTemporaryEffects("state", nationId);
    const blocks = effects.filter((e) => e.effectType === "block_services");
    assert(blocks.length >= 1, "block_services effect active");
    assert(
      blocks[0]!.payload.incomeReductionPct ===
        BLOCK_SERVICES_INCOME_REDUCTION_PCT,
      "block_services payload sanitized",
    );
    assert(
      blockServicesIncomeMultiplier(blocks) ===
        1 - BLOCK_SERVICES_INCOME_REDUCTION_PCT / 100,
      "block_services multiplier matches −10%",
    );

    // Stack a second block.
    await pool.query(
      `UPDATE player_state SET money = money + $2 WHERE account_id = $1`,
      [attackerId, BLOCK_SERVICES_COST + 1],
    );
    await startHack(attackerId, {
      hackType: "block_services",
      targetId: nationId,
      targetKind: "state",
    });
    await forceCompleteJob(attackerId, "succeeded");
    const stacked = (
      await listActiveTemporaryEffects("state", nationId)
    ).filter((e) => e.effectType === "block_services");
    assert(stacked.length >= 2, "block_services effects stack");
    assert(
      blockServicesIncomeMultiplier(stacked) ===
        (1 - BLOCK_SERVICES_INCOME_REDUCTION_PCT / 100) ** 2,
      "stacked block_services multiplier compounds per effect",
    );

    // Forged insert payload must be overwritten by shared constants.
    const forged = await insertTemporaryEffect({
      subjectKind: "state",
      subjectId: nationId,
      effectType: "block_services",
      sourceAccountId: attackerId,
      payload: { incomeReductionPct: 99, successChanceDeltaPp: 50 },
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    });
    assert(
      forged.payload.incomeReductionPct ===
        BLOCK_SERVICES_INCOME_REDUCTION_PCT &&
        forged.payload.successChanceDeltaPp === undefined,
      "insert sanitizes block_services payload",
    );

    await pool.query(
      `DELETE FROM temporary_effects
       WHERE subject_id = $1 AND effect_type = 'block_services'`,
      [nationId],
    );
  }

  // Electoral Interference: debit, refresh, ×2 Disinfo shift for planter.
  {
    const nationId = "state-golia";
    await pool.query(
      `UPDATE player_state
       SET money = $2, tracking = 0, police_lock_until = NULL
       WHERE account_id = $1`,
      [attackerId, ELECTORAL_INTERFERENCE_COST * 3],
    );
    await pool.query(
      `DELETE FROM temporary_effects
       WHERE subject_id = $1 AND effect_type = 'electoral_interference'`,
      [nationId],
    );

    let rejectedPerson = false;
    try {
      await startHack(attackerId, {
        hackType: "electoral_interference",
        targetId: "npc-duna-the-dog",
        targetKind: "npc",
      });
    } catch (err) {
      rejectedPerson =
        err instanceof Error &&
        (err as { code?: string }).code ===
          "ELECTORAL_INTERFERENCE_NATION_ONLY";
    }
    assert(rejectedPerson, "Electoral Interference rejects non-nation targets");

    const moneyBefore = Number(
      (
        await pool.query<{ money: string }>(
          `SELECT money::text AS money FROM player_state WHERE account_id = $1`,
          [attackerId],
        )
      ).rows[0]!.money,
    );
    const job = await startHack(attackerId, {
      hackType: "electoral_interference",
      targetId: nationId,
      targetKind: "state",
    });
    assert(
      job.hackType === "electoral_interference",
      "electoral_interference job starts",
    );
    const moneyAfterStart = Number(
      (
        await pool.query<{ money: string }>(
          `SELECT money::text AS money FROM player_state WHERE account_id = $1`,
          [attackerId],
        )
      ).rows[0]!.money,
    );
    assert(
      moneyAfterStart === moneyBefore - ELECTORAL_INTERFERENCE_COST,
      "electoral_interference debits at start",
    );
    const done = await forceCompleteJob(attackerId, "succeeded");
    assert(
      done.status === "succeeded" && done.result?.ok === true,
      "electoral_interference ok",
    );
    const effects = await listActiveTemporaryEffects("state", nationId);
    const elect = effects.filter(
      (e) => e.effectType === "electoral_interference",
    );
    assert(elect.length >= 1, "electoral_interference effect active");
    assert(
      elect[0]!.payload.disinfoShiftMult === ELECTORAL_DISINFO_SHIFT_MULT &&
        elect[0]!.payload.attackerScoped === true,
      "electoral_interference payload sanitized",
    );
    assert(
      electoralDisinfoShiftMultiplier(elect, attackerId) ===
        ELECTORAL_DISINFO_SHIFT_MULT,
      "planter gets ×2 Disinfo shift",
    );
    assert(
      electoralDisinfoShiftMultiplier(elect, victimId) === 1,
      "other accounts do not get the ×2",
    );

    // Refresh replaces prior buff rather than stacking.
    await pool.query(
      `UPDATE player_state SET money = money + $2 WHERE account_id = $1`,
      [attackerId, ELECTORAL_INTERFERENCE_COST + 1],
    );
    await startHack(attackerId, {
      hackType: "electoral_interference",
      targetId: nationId,
      targetKind: "state",
    });
    await forceCompleteJob(attackerId, "succeeded");
    const refreshed = (
      await listActiveTemporaryEffects("state", nationId)
    ).filter(
      (e) =>
        e.effectType === "electoral_interference" &&
        e.sourceAccountId === attackerId,
    );
    assert(refreshed.length === 1, "electoral_interference refreshes (no stack)");

    // Forged insert payload must be overwritten.
    const forged = await insertTemporaryEffect({
      subjectKind: "state",
      subjectId: nationId,
      effectType: "electoral_interference",
      sourceAccountId: attackerId,
      payload: {
        disinfoShiftMult: 99,
        attackerScoped: false,
        successChanceDeltaPp: 50,
      },
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    });
    assert(
      forged.payload.disinfoShiftMult === ELECTORAL_DISINFO_SHIFT_MULT &&
        forged.payload.attackerScoped === true &&
        forged.payload.successChanceDeltaPp === undefined,
      "insert sanitizes electoral_interference payload",
    );

    // Disinfo under the buff reports ×2 shift.
    await pool.query(
      `DELETE FROM temporary_effects
       WHERE subject_id = $1 AND effect_type = 'electoral_interference'`,
      [nationId],
    );
    await insertTemporaryEffect({
      subjectKind: "state",
      subjectId: nationId,
      effectType: "electoral_interference",
      sourceAccountId: attackerId,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    });
    await pool.query(
      `DELETE FROM data_packets WHERE owner_account_id = $1 AND subject_id = $2`,
      [attackerId, nationId],
    );
    await pool.query(
      `INSERT INTO data_packets (
         owner_account_id, subject_kind, subject_id, subject_label,
         qty, source, usable_for_scam_sale, still_occupies_memory
       ) VALUES ($1, 'state', $2, 'Golia', 200, 'steal', TRUE, TRUE)`,
      [attackerId, nationId],
    );
    await pool.query(
      `UPDATE player_state SET memory_used = memory_used + 200 WHERE account_id = $1`,
      [attackerId],
    );
    const baseShift = disinfoShiftPct(200);
    await startHack(attackerId, {
      hackType: "disinfo",
      targetId: nationId,
      targetKind: "state",
      sectorId: "media",
      direction: "up",
    });
    const disinfoDone = await forceCompleteJob(attackerId, "succeeded");
    assert(
      disinfoDone.status === "succeeded" && disinfoDone.result?.ok === true,
      "disinfo under electoral buff ok",
    );
    assert(
      Math.abs(
        Number(disinfoDone.result?.shiftPct) -
          baseShift * ELECTORAL_DISINFO_SHIFT_MULT,
      ) < 1e-9,
      `disinfo shift is ×2 under buff (got ${disinfoDone.result?.shiftPct}, want ${baseShift * ELECTORAL_DISINFO_SHIFT_MULT})`,
    );
    assert(
      Number(disinfoDone.result?.shiftMult) === ELECTORAL_DISINFO_SHIFT_MULT,
      "disinfo result reports shiftMult",
    );

    await pool.query(
      `DELETE FROM temporary_effects
       WHERE subject_id = $1 AND effect_type = 'electoral_interference'`,
      [nationId],
    );
    await pool.query(
      `DELETE FROM data_packets WHERE owner_account_id = $1 AND subject_id = $2`,
      [attackerId, nationId],
    );
  }

  // Counter-hack: free shield, one active per target, no heat on fail.
  {
    await pool.query(
      `DELETE FROM temporary_effects
       WHERE subject_id = $1 AND effect_type = 'counter_hack'`,
      [victimId],
    );
    const job = await startHack(attackerId, {
      hackType: "counter_hack",
      targetId: victimId,
      targetKind: "player",
    });
    assert(job.hackType === "counter_hack", "counter_hack job starts");
    assert(
      job.successChance === COUNTER_HACK_SUCCESS_CHANCE,
      "counter_hack fixed 80%",
    );
    assert(
      Math.abs(
        new Date(job.endsAt).getTime() -
          new Date(job.startedAt).getTime() -
          COUNTER_HACK_JOB_MS,
      ) < 2_000,
      "counter_hack fixed 15 minutes",
    );
    const done = await forceCompleteJob(attackerId, "succeeded");
    assert(
      done.status === "succeeded" && done.result?.ok === true,
      "counter_hack ok",
    );
    assert(done.result?.shieldPlaced === true, "first counter_hack plants a shield");
    const shields = (
      await listActiveTemporaryEffects("player", victimId)
    ).filter((e) => e.effectType === "counter_hack");
    assert(shields.length === 1, "one counter_hack effect active");
    assert(
      shields[0]!.payload.successChanceDeltaPp ===
        COUNTER_HACK_SUCCESS_DELTA_PP &&
        shields[0]!.payload.successChanceFloor ===
          COUNTER_HACK_SUCCESS_FLOOR &&
        shields[0]!.payload.durationAdd === COUNTER_HACK_DURATION_ADD,
      "counter_hack payload sanitized",
    );
    const firstExpiry = shields[0]!.expiresAt;

    let cooldownHit = false;
    try {
      await startHack(attackerId, {
        hackType: "counter_hack",
        targetId: victimId,
        targetKind: "player",
      });
    } catch (err) {
      cooldownHit =
        err instanceof Error &&
        (err as { code?: string }).code === "COUNTER_HACK_COOLDOWN";
    }
    assert(cooldownHit, "same planter hits 12h cooldown");

    await startHack(victimId, {
      hackType: "counter_hack",
      targetId: victimId,
      targetKind: "player",
    });
    const second = await forceCompleteJob(victimId, "succeeded");
    assert(
      second.status === "succeeded" && second.result?.ok === true,
      "second counter_hack roll can succeed",
    );
    assert(
      second.result?.alreadyActive === true &&
        second.result?.shieldPlaced === false,
      "second success does not plant a second shield",
    );
    const afterSecond = (
      await listActiveTemporaryEffects("player", victimId)
    ).filter((e) => e.effectType === "counter_hack");
    assert(afterSecond.length === 1, "still one counter_hack shield");
    assert(
      afterSecond[0]!.expiresAt === firstExpiry,
      "existing shield expiry is not refreshed",
    );

    let secondInsertRejected = false;
    try {
      await insertTemporaryEffect({
        subjectKind: "player",
        subjectId: victimId,
        effectType: "counter_hack",
        sourceAccountId: victimId,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      });
    } catch (err) {
      secondInsertRejected =
        err instanceof Error &&
        (err as { code?: string }).code === "23505";
    }
    assert(secondInsertRejected, "unique index rejects a second active shield");

    const boosted = applyTemporaryEffectsToEstimate({
      successChance: 0.747,
      durationMs: 100_000,
      attackerAccountId: attackerId,
      effects: afterSecond.map((e) => ({
        effectType: e.effectType,
        sourceAccountId: e.sourceAccountId,
        payload: e.payload,
      })),
    });
    assert(boosted.successChance === 0.597, "one shield −15pp");
    assert(boosted.durationMs === 125_000, "one shield +0.25 duration");

    // Fail: no heat.
    await pool.query(
      `UPDATE player_state SET tracking = 0 WHERE account_id = $1`,
      [attackerId],
    );
    // Bypass cooldown by clearing recent rows for a throwaway shield test.
    await pool.query(
      `DELETE FROM temporary_effects
       WHERE source_account_id = $1 AND effect_type = 'counter_hack'`,
      [attackerId],
    );
    await startHack(attackerId, {
      hackType: "counter_hack",
      targetId: victimId,
      targetKind: "player",
    });
    const failed = await forceCompleteJob(attackerId, "failed");
    assert(failed.status === "failed", "counter_hack can fail");
    const track = await pool.query<{ tracking: number }>(
      `SELECT tracking FROM player_state WHERE account_id = $1`,
      [attackerId],
    );
    assert(Number(track.rows[0]!.tracking) === 0, "counter_hack fail has no heat");

    await pool.query(
      `DELETE FROM temporary_effects WHERE effect_type = 'counter_hack'`,
    );
  }

  // --- Parallel Threads: upgrade + concurrent manual hacks (same target) ---
  {
    await pool.query(
      `UPDATE hack_jobs SET status = 'failed', completed_at = now()
       WHERE attacker_id = $1 AND status = 'running' AND agent_id IS NULL`,
      [attackerId],
    );
    const memClient = await pool.connect();
    try {
      await setMemoryUsedForTests(memClient, attackerId, 0);
    } finally {
      memClient.release();
    }
    const before = await getH4ckStatus(attackerId);
    assert(before.parallelThreadsLevel === 0, "default Parallel Threads level 0");
    assert(before.manualHackSlotCap === 1, "default manual slot cap 1");
    assert(before.manualHackSlotsUsed === 0, "no running manual jobs");
    assert(
      before.nextParallelThreadsCost === PARALLEL_THREADS_BASE_COST,
      "first Parallel Threads cost 5000",
    );
    assert(
      parallelThreadsNextCost(0) === PARALLEL_THREADS_BASE_COST,
      "shared next cost matches",
    );

    const first = await startHack(attackerId, {
      hackType: "steal_data",
      targetId: "npc-cafe-wifi",
      targetKind: "npc",
    });
    assert(first.status === "running", "first manual job running");

    let blocked = false;
    try {
      await startHack(attackerId, {
        hackType: "steal_data",
        targetId: "npc-cafe-wifi",
        targetKind: "npc",
      });
    } catch (err) {
      blocked =
        err instanceof Error &&
        "code" in err &&
        (err as { code: string }).code === "HACK_IN_PROGRESS";
    }
    assert(blocked, "second manual hack blocked without upgrade");

    await pool.query(
      `UPDATE player_state SET money = money + $2 WHERE account_id = $1`,
      [attackerId, PARALLEL_THREADS_BASE_COST + 50_000],
    );
    const moneyBeforeBuy = (await getH4ckStatus(attackerId)).money;
    const bought = await buyParallelThreads(attackerId);
    assert(bought.paid === PARALLEL_THREADS_BASE_COST, "paid 5000");
    assert(bought.parallelThreadsLevel === 1, "level becomes 1");
    assert(bought.manualHackSlotCap === 2, "slot cap becomes 2");
    assert(
      bought.nextParallelThreadsCost ===
        PARALLEL_THREADS_BASE_COST * PARALLEL_THREADS_COST_MULTIPLIER,
      "next cost ×5",
    );
    assert(
      bought.balanceAfter === moneyBeforeBuy - PARALLEL_THREADS_BASE_COST,
      "money deducted atomically",
    );

    const second = await startHack(attackerId, {
      hackType: "steal_data",
      targetId: "npc-cafe-wifi",
      targetKind: "npc",
    });
    assert(second.status === "running", "second parallel job on same target");
    assert(second.id !== first.id, "distinct job ids");

    const mid = await getH4ckStatus(attackerId);
    assert(mid.activeJobs.length === 2, "status lists two active jobs");
    assert(mid.manualHackSlotsUsed === 2, "slots used = 2");
    assert(mid.manualHackSlotCap === 2, "cap still 2");
    assert(mid.activeJob?.id === mid.activeJobs[0]!.id, "activeJob is oldest");

    let thirdBlocked = false;
    try {
      await startHack(attackerId, {
        hackType: "steal_data",
        targetId: "npc-cafe-wifi",
        targetKind: "npc",
      });
    } catch (err) {
      thirdBlocked =
        err instanceof Error &&
        "code" in err &&
        (err as { code: string }).code === "HACK_IN_PROGRESS";
    }
    assert(thirdBlocked, "third manual hack blocked at cap 2");

    await forceCompleteJob(attackerId, "succeeded", first.id);
    await forceCompleteJob(attackerId, "succeeded", second.id);
    const after = await getH4ckStatus(attackerId);
    assert(after.activeJobs.length === 0, "both parallel jobs settled");
    assert(
      parallelThreadsManualSlotCap(after.parallelThreadsLevel) === 2,
      "persisted level keeps slot cap 2",
    );

    const secondBuy = await buyParallelThreads(attackerId);
    assert(
      secondBuy.paid ===
        PARALLEL_THREADS_BASE_COST * PARALLEL_THREADS_COST_MULTIPLIER,
      "second upgrade costs 25000",
    );
    assert(secondBuy.parallelThreadsLevel === 2, "level becomes 2");
    assert(secondBuy.manualHackSlotCap === 3, "slot cap becomes 3");

    const historyAll = await listH4ckHistory(attackerId, { limit: 50 });
    assert(historyAll.total >= 2, "history has settled jobs");
    assert(historyAll.entries.length >= 2, "history page returns entries");
    assert(
      historyAll.entries.every((e) => e.status !== "running"),
      "history excludes running jobs",
    );
    assert(
      historyAll.entries[0]!.completedAt != null,
      "newest entry has completedAt",
    );
    const stealOnly = await listH4ckHistory(attackerId, {
      hackType: "steal_data",
      status: "succeeded",
      limit: 10,
    });
    assert(
      stealOnly.entries.every(
        (e) => e.hackType === "steal_data" && e.status === "succeeded",
      ),
      "history filters by type and outcome",
    );
    await pool.query(
      `UPDATE player_state SET money = money + $2 WHERE account_id = $1`,
      [attackerId, HIDDEN_PORT_COST + 1_000],
    );
    const paid = await startHack(attackerId, {
      hackType: "hidden_port",
      targetId: "npc-cafe-wifi",
      targetKind: "npc",
    });
    assert(paid.moneyCost === HIDDEN_PORT_COST, "job view carries money cost");
    await forceCompleteJob(attackerId, "succeeded", paid.id);
    const paidHist = await listH4ckHistory(attackerId, {
      hackType: "hidden_port",
      limit: 5,
    });
    assert(
      paidHist.entries.some((e) => e.moneyCost === HIDDEN_PORT_COST),
      "history stores money charged at start",
    );

    await installStoreApp(attackerId, "aiagents");
    const agentBuy = await buyAiAgent(attackerId);
    await pool.query(
      `INSERT INTO hack_jobs (
         attacker_id, hack_type, target_kind, target_id, target_label,
         status, started_at, ends_at, completed_at, success_chance,
         result_json, agent_id, heat_scale, money_cost
       ) VALUES (
         $1, 'steal_data', 'npc', 'npc-cafe-wifi', 'Cafe Wifi',
         'succeeded', now() - interval '3 seconds', now() - interval '2 seconds',
         now() - interval '1 second', 0.9,
         '{"ok":true}'::jsonb, $2, 1, 0
       )`,
      [attackerId, agentBuy.agent.id],
    );
    const manualOnly = await listH4ckHistory(attackerId, {
      origin: "manual",
      limit: 50,
    });
    assert(
      manualOnly.entries.every((e) => !e.fromAiAgent && e.agentId == null),
      "history origin manual excludes AI Agents jobs",
    );
    assert(manualOnly.total >= 1, "history origin manual has rows");
    const aiOnly = await listH4ckHistory(attackerId, {
      origin: "ai_agents",
      limit: 50,
    });
    assert(
      aiOnly.entries.every((e) => e.fromAiAgent && e.agentId != null),
      "history origin AI Agents excludes manual jobs",
    );
    assert(aiOnly.total >= 1, "history origin AI Agents has rows");
    const oneAgent = await listH4ckHistory(attackerId, {
      agentId: agentBuy.agent.id,
      limit: 50,
    });
    assert(
      oneAgent.entries.every((e) => e.agentId === agentBuy.agent.id),
      "history agentId filter matches slot",
    );
    assert(oneAgent.total >= 1, "history agentId filter has rows");
    const originAll = await listH4ckHistory(attackerId, { limit: 50 });
    assert(
      manualOnly.total + aiOnly.total === originAll.total,
      "manual + AI Agents origin totals equal unfiltered history",
    );
  }

  // Manual scam HTTP start: more than 1000 data, up to the shared cap.
  {
    const httpStamp = Date.now();
    const httpAccountId = await makeAccount(
      `smoke-h4ck-http-${httpStamp}@example.com`,
    );
    await installStoreApp(httpAccountId, "h4ck");
    const subjectId = "npc-city-cctv";
    const heldQty = SCAM_PACKETS_FOR_CAP;
    await pool.query(
      `UPDATE player_state
       SET memory_cap = $2, memory_used = $3, updated_at = now()
       WHERE account_id = $1`,
      [httpAccountId, heldQty + 1_000, heldQty],
    );
    await pool.query(
      `INSERT INTO data_packets (
         owner_account_id, subject_kind, subject_id, subject_label,
         qty, source, usable_for_scam_sale, still_occupies_memory
       ) VALUES ($1, 'npc', $2, 'CityCCTV_Contractor', $3, 'steal', TRUE, TRUE)`,
      [httpAccountId, subjectId, heldQty],
    );

    const token = createSessionToken();
    const expiresAt = new Date(
      Date.now() + config.sessionTtlSeconds * 1000,
    ).toISOString();
    await pool.query(
      `INSERT INTO sessions (account_id, token_hash, expires_at)
       VALUES ($1, $2, $3)`,
      [httpAccountId, hashToken(token), expiresAt],
    );

    const app = Fastify({ logger: false });
    await app.register(cookie, { secret: config.sessionSecret });
    await app.register(h4ckRoutes);
    await app.ready();

    const startScam = (packetQty: number) =>
      app.inject({
        method: "POST",
        url: "/api/h4ck/start",
        headers: { cookie: `${COOKIE_NAME}=${token}` },
        payload: {
          hackType: "scam",
          targetId: subjectId,
          targetKind: "npc",
          packetQty,
        },
      });

    try {
      const overOldCap = await startScam(1001);
      assert(
        overOldCap.statusCode === 200,
        `manual scam with 1001 data starts over HTTP (got ${overOldCap.statusCode} ${overOldCap.body})`,
      );
      const overOldBody = overOldCap.json() as {
        ok?: boolean;
        job?: { id: string; reservedPacketQty?: number };
      };
      assert(overOldBody.ok === true, "manual scam 1001 HTTP ok");
      assert(
        overOldBody.job?.reservedPacketQty === 1001,
        "manual scam 1001 reserved qty",
      );
      await cancelHack(httpAccountId, overOldBody.job!.id);

      const atCap = await startScam(SCAM_PACKETS_FOR_CAP);
      assert(
        atCap.statusCode === 200,
        `manual scam with ${SCAM_PACKETS_FOR_CAP} data starts over HTTP (got ${atCap.statusCode} ${atCap.body})`,
      );
      const atCapBody = atCap.json() as {
        ok?: boolean;
        job?: { id: string; reservedPacketQty?: number };
      };
      assert(atCapBody.ok === true, "manual scam at cap HTTP ok");
      assert(
        atCapBody.job?.reservedPacketQty === SCAM_PACKETS_FOR_CAP,
        "manual scam at cap reserved qty",
      );
      await cancelHack(httpAccountId, atCapBody.job!.id);

      const overCap = await startScam(SCAM_PACKETS_FOR_CAP + 1);
      assert(
        overCap.statusCode === 400,
        `manual scam with ${SCAM_PACKETS_FOR_CAP + 1} data is refused (got ${overCap.statusCode} ${overCap.body})`,
      );
    } finally {
      await app.close();
      await pool.query(`DELETE FROM accounts WHERE id = $1`, [httpAccountId]);
    }
  }

  // Cleanup
  await pool.query(`DELETE FROM accounts WHERE id = ANY($1::uuid[])`, [
    [attackerId, victimId],
  ]);

  console.log(
    "SMOKE OK: h4ck steal / scam / npc sale / memory / newbie / target search / temp effects / hidden port / sabotage / block services / electoral interference / counter-hack / parallel threads / history origin / manual scam HTTP qty cap",
  );
  console.log(
    JSON.stringify(
      {
        npcSalePerUnit: NPC_DATA_SALE_PRICE_PER_UNIT,
        scamMin: 0,
        newbieData: NEWBIE_DATA_THRESHOLD,
        newbieDays: NEWBIE_PROTECTION_DAYS,
        newbiePowerExit: NEWBIE_POWER_LEVEL_EXIT,
      },
      null,
      2,
    ),
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
