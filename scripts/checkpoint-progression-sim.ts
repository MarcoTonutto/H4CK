#!/usr/bin/env npx tsx
/**
 * Reproducible progression / economy snapshot for checkpoint 2026-12-06.
 * Uses live @h4ck/shared formulas only (no invented parameters).
 *
 * Usage (repo root):
 *   npx tsx scripts/checkpoint-progression-sim.ts
 *   npx tsx scripts/checkpoint-progression-sim.ts --json out.json
 */
import { writeFileSync } from "node:fs";
import {
  AI_AGENTS_PRICE,
  AI_AGENT_MAX_OWNED,
  aiAgentPurchaseCost,
  aiAgentRunCost,
  AXIS_UPGRADE_BASE_COST,
  AXIS_UPGRADE_COST_MULT,
  axisStat,
  axisUpgradeCost,
  axisUpgradeCumulativeCost,
  BACKUP_COST,
  BIG_BLACK_MARKET_PRICE,
  BITCH_PRICE,
  ENTREPENIOUR_PRICE,
  FIRST_SERVER_COST,
  GLOBALNEWS23_PRICE,
  H4CK_PRICE,
  JOBS,
  MEMORY_CAP_PER_LEVEL,
  MEMORY_COST_MULT,
  memoryCapForLevel,
  memoryUpgradeCost,
  NPC_DATA_SALE_PRICE_PER_UNIT,
  SERVERHUB_PRICE,
  SERVERHUB_VIZ_COST_CAP,
  serverDailyUpkeep,
  serverHubNextUpgradeCost,
  serverHubVizMaxLevel,
  SPEED_UPGRADE_COST_MULT,
  STEAL_QTY_MAX,
  STEAL_QTY_MIN,
  stealMinutes,
  HACK_TIME_FLOOR_PLAYER_MIN,
  WORKWORKWORK_PRICE,
  hackSuccessChance,
} from "@h4ck/shared";

/** Midpoint of the uniform steal qty range (shared has min/max only). */
const STEAL_QTY_AVG = (STEAL_QTY_MIN + STEAL_QTY_MAX) / 2;
const STEAL_AVG_SALE = NPC_DATA_SALE_PRICE_PER_UNIT * STEAL_QTY_AVG;

function diskCostToLevel(toLevel: number): number {
  let sum = 0;
  for (let i = 0; i < toLevel; i++) sum += memoryUpgradeCost(i);
  return sum;
}

function combatCostToLevel(toLevel: number, axis: "power" | "speed" | "security"): number {
  return axisUpgradeCumulativeCost(toLevel, axis);
}

function stealsToFillDisk(cap: number): { min: number; avg: number; max: number } {
  return {
    min: Math.ceil(cap / STEAL_QTY_MAX),
    avg: Math.ceil(cap / STEAL_QTY_AVG),
    max: Math.ceil(cap / STEAL_QTY_MIN),
  };
}

function stealIncomePerActiveHour(stealMin: number): number {
  const cycle = Math.max(stealMin, 1 / 60);
  const stealsPerHour = 60 / cycle;
  return stealsPerHour * STEAL_AVG_SALE;
}

function daysToSave(
  need: number,
  dailyIncome: number,
): number | null {
  if (need <= 0) return 0;
  if (dailyIncome <= 0) return null;
  return Math.ceil(need / dailyIncome);
}

function main(): void {
  const salaryCrypto = JOBS.crypto_lover.dailySalary;
  const salaryNet = JOBS.network_technician.dailySalary;

  const diskLevels = Array.from({ length: 8 }, (_, level) => ({
    level,
    cap: memoryCapForLevel(level),
    nextCost: memoryUpgradeCost(level),
    cumCost: diskCostToLevel(level),
    stealsToFill: stealsToFillDisk(memoryCapForLevel(level)),
  }));

  const combatLevels = [0, 1, 5, 10, 15, 20].map((level) => ({
    level,
    cpuNext: axisUpgradeCost(level, "power"),
    bwNext: axisUpgradeCost(level, "speed"),
    fwNext: axisUpgradeCost(level, "security"),
    cpuCum: combatCostToLevel(level, "power"),
    bwCum: combatCostToLevel(level, "speed"),
    fwCum: combatCostToLevel(level, "security"),
    allCombatCum:
      combatCostToLevel(level, "power") +
      combatCostToLevel(level, "speed") +
      combatCostToLevel(level, "security"),
    cpuStat: axisStat(true, level),
    bwStat: axisStat(true, level),
    fwStat: axisStat(true, level),
    upkeep: serverDailyUpkeep({
      powerLevel: level,
      speedLevel: level,
      securityLevel: level,
    }),
  }));

  const vizCaps = {
    memory: serverHubVizMaxLevel("memory"),
    power: serverHubVizMaxLevel("power"),
    speed: serverHubVizMaxLevel("speed"),
    security: serverHubVizMaxLevel("security"),
    costCap: SERVERHUB_VIZ_COST_CAP,
    nextAtMax: {
      memory: serverHubNextUpgradeCost("memory", serverHubVizMaxLevel("memory")),
      power: serverHubNextUpgradeCost("power", serverHubVizMaxLevel("power")),
      speed: serverHubNextUpgradeCost("speed", serverHubVizMaxLevel("speed")),
      security: serverHubNextUpgradeCost(
        "security",
        serverHubVizMaxLevel("security"),
      ),
    },
  };

  const agentSlots = Array.from({ length: AI_AGENT_MAX_OWNED }, (_, i) => {
    const slot = i + 1;
    return {
      slot,
      purchaseCost: aiAgentPurchaseCost(slot),
      run1Day: aiAgentRunCost(1),
      run30Days: aiAgentRunCost(30),
    };
  });

  // Soft person NPC: security 2, attacker with first server (CPU/BW = 10).
  const softSec = 2;
  const attackerSpeedL1 = axisStat(true, 0);
  const attackerCpuL1 = axisStat(true, 0);
  const stealMinL1 = stealMinutes(
    softSec,
    attackerSpeedL1,
    HACK_TIME_FLOOR_PLAYER_MIN,
  );
  // Signature: hackSuccessChance(power, secTarget)
  const successL1 = hackSuccessChance(attackerCpuL1, softSec);

  const attackerSpeedL5 = axisStat(true, 5);
  const attackerCpuL5 = axisStat(true, 5);
  const stealMinL5 = stealMinutes(
    softSec,
    attackerSpeedL5,
    HACK_TIME_FLOOR_PLAYER_MIN,
  );
  const successL5 = hackSuccessChance(attackerCpuL5, softSec);

  // Hourly / daily gross from manual steal→NPC sale (assumes always sell, Disk free).
  const profiles = [
    { name: "casual_1h", activeHours: 1 },
    { name: "medio_3_5h", activeHours: 3.5 },
    { name: "hardcore_8h", activeHours: 8 },
  ].map((p) => {
    const hourlyL1 = stealIncomePerActiveHour(stealMinL1) * successL1;
    const hourlyL5 = stealIncomePerActiveHour(stealMinL5) * successL5;
    return {
      ...p,
      manualStealGrossL1: Math.round(hourlyL1 * p.activeHours),
      manualStealGrossL5: Math.round(hourlyL5 * p.activeHours),
      plusSalaryCryptoL1: Math.round(hourlyL1 * p.activeHours + salaryCrypto),
      plusSalaryCryptoL5: Math.round(hourlyL5 * p.activeHours + salaryCrypto),
    };
  });

  // Agent EV from audit numbers are documented separately; here only costs.
  // Net EV at weak person (from master audit): ~51k L1 / ~110k L5 after −1000 run.
  const agentEvDocumented = {
    netPerDayL1: 51_000,
    netPerDayL5: 110_000,
    note: "From docs/audit-e-roadmap.md recalcolo 2026-12-04 (persona debole, vendita 100×15, corsa −1000). Not re-derived here.",
  };

  const storeUnlocks = {
    workworkwork: WORKWORKWORK_PRICE,
    serverhub: SERVERHUB_PRICE,
    h4ck: H4CK_PRICE,
    bigblackmarket: BIG_BLACK_MARKET_PRICE,
    globalnews23: GLOBALNEWS23_PRICE,
    aiAgents: AI_AGENTS_PRICE,
    bitch: BITCH_PRICE,
    entrepeniour: ENTREPENIOUR_PRICE,
    firstServer: FIRST_SERVER_COST,
    backup: BACKUP_COST,
  };

  // Milestone money needs after onboarding (Gambero funds early apps + first server).
  const postOnboardingNeeds = {
    aiAgentsApp: AI_AGENTS_PRICE,
    bitch: BITCH_PRICE,
    secondAgent: aiAgentPurchaseCost(2),
    entrepeniour: ENTREPENIOUR_PRICE,
    backup: BACKUP_COST,
    cpuTo5: combatCostToLevel(5, "power"),
    cpuTo10: combatCostToLevel(10, "power"),
    allCombatTo10:
      combatCostToLevel(10, "power") +
      combatCostToLevel(10, "speed") +
      combatCostToLevel(10, "security"),
    allCombatTo15:
      combatCostToLevel(15, "power") +
      combatCostToLevel(15, "speed") +
      combatCostToLevel(15, "security"),
    allCombatTo20:
      combatCostToLevel(20, "power") +
      combatCostToLevel(20, "speed") +
      combatCostToLevel(20, "security"),
    diskTo2: diskCostToLevel(2),
    diskTo3: diskCostToLevel(3),
    diskTo4: diskCostToLevel(4),
  };

  // Days to reach post-onboarding goals under three income regimes.
  // Regime A: salary only (Crypto Lover).
  // Regime B: salary + manual steal (casual / medio / hardcore at L1).
  // Regime C: one AI agent net EV at L1 (+ salary).
  const incomeRegimes = {
    salaryOnly: salaryCrypto,
    casualL1: profiles[0]!.plusSalaryCryptoL1,
    medioL1: profiles[1]!.plusSalaryCryptoL1,
    hardcoreL1: profiles[2]!.plusSalaryCryptoL1,
    oneAgentL1PlusSalary: agentEvDocumented.netPerDayL1 + salaryCrypto,
    oneAgentL5PlusSalary: agentEvDocumented.netPerDayL5 + salaryCrypto,
  };

  const milestoneDays = Object.fromEntries(
    Object.entries(postOnboardingNeeds).map(([key, need]) => [
      key,
      Object.fromEntries(
        Object.entries(incomeRegimes).map(([regime, daily]) => [
          regime,
          daysToSave(need, daily),
        ]),
      ),
    ]),
  );

  const sinksSources = {
    sources: [
      "WorkWorkWork daily salary (330–500)",
      "Steal → BigBlackMarket NPC sale (100 per data, avg 15 → 1500)",
      "Scam piecewise 0.01% / 10% / 25% / 50% of available money",
      "AI Agents prepaid runs (same steal/scam rules)",
      "Gambero onboarding grants + daily",
      "Company salary / founder extract (Entrepeniour)",
      "BigBlackMarket player listings",
    ],
    sinks: [
      "Store unlocks",
      "ServerHub axis upgrades (Disk ×11, CPU/Firewall ×1.82, Bandwidth ×1.50)",
      "Server daily upkeep",
      "Backup 10000",
      "AI Agents purchase ladder + run 1000/day",
      "B.I.T.C.H. continuous delete prepaid 1000/hour base (triples per level, highest level 10), upgrades 100k then ×3",
      "Hidden Port / Sabotage / Block Services / Electoral Interference costs",
      "BigBlackMarket listing fees 2%+2%",
      "Entrepeniour seat open 10000000 then ×3",
    ],
  };

  const report = {
    generatedAt: new Date().toISOString(),
    constants: {
      MEMORY_COST_MULT,
      MEMORY_CAP_PER_LEVEL,
      AXIS_UPGRADE_BASE_COST,
      AXIS_UPGRADE_COST_MULT,
      SPEED_UPGRADE_COST_MULT,
      STEAL_QTY_MIN,
      STEAL_QTY_MAX,
      STEAL_QTY_AVG,
      NPC_DATA_SALE_PRICE_PER_UNIT,
      STEAL_AVG_SALE,
      salaryCrypto,
      salaryNet,
      storeUnlocks,
    },
    softNpcStealL1: {
      sec: softSec,
      attackerSpeed: attackerSpeedL1,
      attackerCpu: attackerCpuL1,
      stealMinutes: stealMinL1,
      successChance: successL1,
      incomePerActiveHourExpected: Math.round(
        stealIncomePerActiveHour(stealMinL1) * successL1,
      ),
    },
    softNpcStealL5: {
      sec: softSec,
      attackerSpeed: attackerSpeedL5,
      attackerCpu: attackerCpuL5,
      stealMinutes: stealMinL5,
      successChance: successL5,
      incomePerActiveHourExpected: Math.round(
        stealIncomePerActiveHour(stealMinL5) * successL5,
      ),
    },
    diskLevels,
    combatLevels,
    vizCaps,
    agentSlots,
    profiles,
    agentEvDocumented,
    postOnboardingNeeds,
    incomeRegimes,
    milestoneDays,
    sinksSources,
  };

  const jsonArg = process.argv.indexOf("--json");
  if (jsonArg >= 0 && process.argv[jsonArg + 1]) {
    writeFileSync(process.argv[jsonArg + 1]!, JSON.stringify(report, null, 2));
    console.log(`Wrote ${process.argv[jsonArg + 1]}`);
  }

  // Human-readable tables to stdout
  console.log("=== Store unlocks ===");
  console.table(storeUnlocks);
  console.log("=== Disk levels (cost ×11, cap ×5) ===");
  console.table(
    diskLevels.map((d) => ({
      level: d.level,
      cap: d.cap,
      nextCost: d.nextCost,
      cumCost: d.cumCost,
      stealsAvgToFill: d.stealsToFill.avg,
    })),
  );
  console.log("=== Combat axes equal levels (cum cost) ===");
  console.table(
    combatLevels.map((c) => ({
      level: c.level,
      cpuCum: c.cpuCum,
      bwCum: c.bwCum,
      allCombatCum: c.allCombatCum,
      upkeep: c.upkeep,
      nextCpu: c.cpuNext,
    })),
  );
  console.log("=== Viz 1B ceilings ===");
  console.table(vizCaps);
  console.log("=== Agent purchase ladder ===");
  console.table(agentSlots.map((a) => ({ slot: a.slot, purchase: a.purchaseCost })));
  console.log("=== Daily profiles (manual steal soft NPC + Crypto salary) ===");
  console.table(profiles);
  console.log("=== Days to post-onboarding milestones ===");
  console.log(JSON.stringify(milestoneDays, null, 2));
}

main();
