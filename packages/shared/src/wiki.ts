/**
 * In-game Wiki catalog: player-facing weights and measures.
 * Every numeric value is read from shared constants (or formulas over them).
 * Do not paste magic numbers here.
 */

import {
  AI_AGENT_BASE_COST,
  AI_AGENT_COST_RADIX,
  AI_AGENT_HEAT_SCALE,
  AI_AGENT_MAX_OWNED,
  AI_AGENT_RUN_COST_DAY1,
  AI_AGENT_RUN_COST_DAY30,
  AI_AGENT_RUN_DAYS_MAX,
  AI_AGENT_RUN_DAYS_MIN,
  aiAgentPurchaseCost,
  aiAgentRunCost,
} from "./ai-agents.js";
import {
  AI_HARD_STEAL_MAX_DAYS,
  AI_RISK_EASY_MIN_CHANCE,
  AI_RISK_HARD_MIN_CHANCE,
  AI_RISK_MID_MIN_CHANCE,
} from "./ai-risk.js";
import {
  AMARKET_ACTIVITY_RARITY_WEIGHTS,
  AMARKET_CARD_LISTING_TTL_DAYS,
  AMARKET_LOGIN_RARITY_WEIGHTS,
  AMARKET_PREMIUM_PACK_CARDS,
  AMARKET_PREMIUM_PACK_DAILY_LIMIT,
  AMARKET_PREMIUM_PACK_PRICE,
  AMARKET_PREMIUM_PACK_RARITY_WEIGHTS,
  AMARKET_SCAM_DROP_CHANCE,
  AMARKET_SERIES,
  AMARKET_SERIES_PRIZE_COMMON,
  AMARKET_SERIES_PRIZE_RARE,
  AMARKET_SERIES_PRIZE_UNCOMMON,
  AMARKET_STANDARD_PACK_CARDS,
  AMARKET_STANDARD_PACK_DAILY_LIMIT,
  AMARKET_STANDARD_PACK_PRICE,
  AMARKET_STANDARD_PACK_RARITY_WEIGHTS,
  AMARKET_STEAL_DROP_CHANCE,
  AMARKET_STORE_OFFER_COUNT_MAX,
  AMARKET_STORE_OFFER_COUNT_MIN,
  AMARKET_STORE_PRICE_COMMON,
  AMARKET_STORE_PRICE_RARE,
  AMARKET_STORE_PRICE_UNCOMMON,
  AMARKET_STORE_ROTATION_DAYS,
  AMARKET_SUGGESTED_FLOOR_COMMON,
  AMARKET_SUGGESTED_FLOOR_RARE,
  AMARKET_SUGGESTED_FLOOR_UNCOMMON,
  AMARKET_SUGGESTED_MIN_SALES,
  AMARKET_SUGGESTED_SALES_WINDOW,
} from "./amarket.js";
import {
  bitchContinuousDeleteHourlyFee,
  bitchDeletePerHourRange,
  bitchDeleteUpgradeCost,
} from "./bitch.js";
import {
  DISINFO_DAILY_DRIFT_PCT,
  DISINFO_DATA_SOFT_CAP,
  DISINFO_FRIEND_TOP_K,
  DISINFO_SHIFT_FLOOR_PCT,
  DISINFO_STRENGTH_MULT_MAX,
  disinfoShiftPct,
} from "./disinfo.js";
import { ACCOUNTANT_PURCHASE_DISCOUNT } from "./economy.js";
import {
  COMPANY_FOUNDING_COST,
  COMPANY_INCOME_PER_PROD,
  COMPANY_INCOME_PROD_EXPONENT,
  COMPANY_NEGATIVE_CLOSE_DAYS,
  COMPANY_NEGATIVE_WARNING_DAYS,
  DEFAULT_EMPLOYEE_DAILY_SALARY,
  EMPLOYEE_CAP_PER_EXTRA_SEAT,
  EMPLOYEE_PROD_BASE_CAP,
  EMPLOYEE_PROD_LOGIN_GAIN,
  EMPLOYEE_PROD_MIN,
  EMPLOYEE_PROD_MISS_LOSS,
  EMPLOYEE_PROD_OVERDRIVE_GAIN,
  HQ_MOVE_COST,
  INITIAL_EMPLOYEE_CAP,
  MAX_EMPLOYEE_DAILY_SALARY,
  MIN_COMPANY_INVEST,
  MIN_EMPLOYEE_DAILY_SALARY,
  SEAT_DAILY_MANAGEMENT_COST,
  SEAT_OPEN_BASE_COST,
  SEAT_OPEN_COST_MULTIPLIER,
  nextSeatOpenCost,
} from "./entrepeniour.js";
import {
  FIGA_AI_LOG_KAPPA,
  FIGA_AI_LOG_TAU,
  FIGA_AI_MISS_OPENING_CHANCE_EASY,
  FIGA_AI_MISS_OPENING_CHANCE_HARD,
  FIGA_AI_REACT_MAX_TICKS_EASY,
  FIGA_AI_REACT_MAX_TICKS_HARD,
  FIGA_AI_REACT_MIN_TICKS_EASY,
  FIGA_AI_REACT_MIN_TICKS_HARD,
  FIGA_ATTACK_TICKS,
  FIGA_CHAMPION_PRIZE,
  FIGA_COUNTDOWN_LABELS,
  FIGA_DAMAGE,
  FIGA_ENEMY_BASE_HP,
  FIGA_ENEMY_HP_GROWTH_DEN,
  FIGA_ENEMY_HP_GROWTH_NUM,
  FIGA_EXPOSED_TICKS,
  FIGA_GUARD_BREAK_HITS,
  FIGA_LEADERBOARD_TOP,
  FIGA_LEVEL_BASE_POINTS_PER_LEVEL,
  FIGA_MAX_LEVEL,
  FIGA_PLAYER_MAX_HP,
  FIGA_SPEED_BONUS_FULL_TICKS,
  FIGA_SPEED_BONUS_MAX_FRAC_DEN,
  FIGA_SPEED_BONUS_MAX_FRAC_NUM,
  FIGA_SPEED_BONUS_ZERO_TICKS,
  FIGA_TICK_HZ,
} from "./figa.js";
import { GAMBERO_FINAL_MISSION_REWARD } from "./gambero.js";
import {
  BLOCK_SERVICES_COST,
  BLOCK_SERVICES_EFFECT_MS,
  BLOCK_SERVICES_INCOME_REDUCTION_PCT,
  COUNTER_HACK_COOLDOWN_MS,
  COUNTER_HACK_DURATION_ADD,
  COUNTER_HACK_EFFECT_MS,
  COUNTER_HACK_JOB_MS,
  COUNTER_HACK_SUCCESS_CHANCE,
  COUNTER_HACK_SUCCESS_DELTA_PP,
  COUNTER_HACK_SUCCESS_FLOOR,
  DISINFO_TIME_MULT,
  ELECTORAL_DISINFO_SHIFT_MULT,
  ELECTORAL_INTERFERENCE_COST,
  ELECTORAL_INTERFERENCE_EFFECT_MS,
  HACK_SUCCESS_EXPONENT,
  HACK_SUCCESS_SEC_DIVISOR,
  HACK_TIME_FLOOR_HARD_MIN,
  HACK_TIME_FLOOR_PLAYER_MIN,
  HACK_TIME_SEC_PER_SPEED,
  HIDDEN_PORT_COST,
  HIDDEN_PORT_DURATION_MULT,
  HIDDEN_PORT_EFFECT_MS,
  HIDDEN_PORT_SUCCESS_CHANCE_CAP,
  HIDDEN_PORT_SUCCESS_DELTA_PP,
  NATION_DAILY_FROM_COMPANY_PROD_FRAC,
  NETWORK_TECH_SUCCESS_BONUS,
  NEWBIE_DATA_THRESHOLD,
  NEWBIE_POWER_LEVEL_EXIT,
  NEWBIE_PROTECTION_DAYS,
  NPC_DATA_SALE_PRICE_PER_UNIT,
  SABOTAGE_COST,
  SABOTAGE_EFFECT_MS,
  SABOTAGE_INCOME_REDUCTION_PCT,
  SABOTAGE_PACKETS_CONSUMED,
  SCAM_DURATION_MAX_MINUTES,
  SCAM_DURATION_MIN_MINUTES,
  SCAM_PACKETS_FOR_CAP,
  SCAM_PCT_CAP,
  SCAM_PCT_MIN,
  SOFTWARE_ENGINEER_TIME_FACTOR,
  SPY_SUCCESS_BONUS,
  SPY_SUCCESS_CHANCE_CAP,
  STEAL_QTY_MAX,
  STEAL_QTY_MIN,
  STEAL_TIME_MULT,
  hackSuccessChance,
  scamPctFromPackets,
} from "./hack.js";
import {
  HACK_ETA_GREEN_MAX_MS,
  HACK_ETA_YELLOW_MAX_MS,
  HACK_SUCCESS_GREEN_MIN_CHANCE,
  HACK_SUCCESS_YELLOW_MIN_CHANCE,
} from "./hack-estimate-bands.js";
import {
  DEAD_DROP_DONUT_LEVEL_COSTS,
  DEAD_DROP_DONUT_MAX_LEVEL,
  DEAD_DROP_DONUT_PRICE,
  DEAD_DROP_DONUT_REDUCTION_PER_LEVEL,
  DEAD_DROP_DONUT_UPGRADE_NAMES,
} from "./dead-drop-donut.js";
import {
  COMPANY_LEVEL_PER_DATA_STOCK,
  INTERCEPTION_FAIL_COMPANY_MAX,
  INTERCEPTION_FAIL_COMPANY_MIN,
  INTERCEPTION_FAIL_NATION_MAX,
  INTERCEPTION_FAIL_NATION_MIN,
  INTERCEPTION_FAIL_PERSON_MAX,
  INTERCEPTION_FAIL_PERSON_MIN,
  POLICE_LOCK_BASE_MS,
  POLICE_LOCK_CAP_MS,
  POLICE_LOCK_PER_10_DATA_MS,
  TRACKING_AFTER_POLICE,
  TRACKING_DECAY_MS,
} from "./heat.js";
import {
  JOB_LIST,
  SALARY_ABSENCE_CAP_DAYS,
  SALARY_PARTIAL_RATE,
} from "./jobs.js";
import { MARKET_LISTING_TTL_DAYS } from "./market.js";
import {
  PARALLEL_THREADS_BASE_COST,
  PARALLEL_THREADS_BASE_SLOTS,
  PARALLEL_THREADS_COST_MULTIPLIER,
  parallelThreadsUpgradeCost,
} from "./parallel-threads.js";
import {
  COMPANY_AVAILABLE_MONEY_MAX,
  COMPANY_AVAILABLE_MONEY_MIN,
  COMPANY_MONEY_SEC_MAX,
  COMPANY_MONEY_SEC_MIN,
  COMPANY_SECURITY_BANDS,
  DUNA_THE_DOG_NPC_LABEL,
  DUNA_THE_DOG_NPC_MONEY,
  DUNA_THE_DOG_NPC_SEC,
  DUNA_THE_DOG_STEAL_DURATION_MS,
  HARDENED_RACK_NPC_LABEL,
  HARDENED_RACK_NPC_MONEY,
  HARDENED_RACK_NPC_SEC,
  NPC_AVAILABLE_MONEY_MAX,
  NPC_AVAILABLE_MONEY_MIN,
  NPC_MONEY_SEC_MAX,
  NPC_MONEY_SEC_MIN,
  NPC_SECURITY_BANDS,
  SECURITY_BAND_IDS,
} from "./security-bands.js";
import {
  AXIS_UPGRADE_BASE_COST,
  AXIS_UPGRADE_COST_MULT,
  BACKUP_COST,
  FIRST_SERVER_COST,
  MEMORY_CAP_FIRST_SERVER,
  MEMORY_CAP_NO_SERVER,
  MEMORY_CAP_PER_LEVEL,
  MEMORY_COST_MULT,
  NO_SERVER_AXIS_STAT,
  SERVER_AXIS_BASE,
  SERVER_AXIS_GROWTH,
  SERVER_UPKEEP_BASE,
  SERVER_UPKEEP_GROWTH,
  SPEED_UPGRADE_COST_MULT,
  axisUpgradeCost,
} from "./serverhub.js";
import {
  STOCK_AND_TONIC_FEE_RATE,
  STOCK_AND_TONIC_PRICE,
  STOCK_DIVIDEND_VALUE_LOCK_DAYS,
  STOCK_EARNINGS_MULTIPLE_DAYS,
  STOCK_FAIR_BLEND_ALPHA,
  STOCK_FOUNDER_CAN_BUY_OWN,
  STOCK_FOUNDER_SELL_LOCK_DAYS,
  STOCK_IPO_BANK_SHARE_DEN,
  STOCK_IPO_BANK_SHARE_NUM,
  STOCK_IPO_MIN_AGE_DAYS,
  STOCK_IPO_MIN_CASH,
  STOCK_IPO_TOTAL_SHARES,
  STOCK_MAX_DAILY_MOVE,
  STOCK_NET_EMA_ALPHA,
  STOCK_PRICE_FLOOR,
  STOCK_TRADE_IMPACT_MAX,
  STOCK_TRADE_IMPACT_SCALE,
  stockIpoBankShares,
  stockIpoFounderShares,
} from "./stock-and-tonic.js";
import {
  AI_AGENTS_PRICE,
  AMARKET_PRICE,
  BIG_BLACK_MARKET_FEE_RATE,
  BIG_BLACK_MARKET_PRICE,
  BITCH_CONTINUOUS_DELETE_DURATION_MAX_HOURS,
  BITCH_CONTINUOUS_DELETE_DURATION_MIN_HOURS,
  BITCH_CONTINUOUS_DELETE_HOURLY_FEE,
  BITCH_DELETE_PER_HOUR_MAX,
  BITCH_DELETE_PER_HOUR_MIN,
  BITCH_DELETE_UPGRADE_BASE_COST,
  BITCH_DELETE_UPGRADE_COST_MULT,
  BITCH_DELETE_UPGRADE_MAX_BONUS,
  BITCH_DELETE_UPGRADE_MIN_BONUS,
  BITCH_PRICE,
  ENTREPENIOUR_PRICE,
  FIGA_PRICE,
  STORE_CATALOG_LIST,
  WORKWORKWORK_PRICE,
} from "./store.js";
import {
  HQ_NATION_MULT,
  WORLD_NATION_LIST,
  WORLD_NPC_COMPANY_LIST,
  nationSizeDataStock,
  nationSizeMoney,
} from "./world.js";

export interface WikiEntry {
  /** Stable id used by tests and deep links */
  id: string;
  label: string;
  /** Human-readable value (English UI) */
  value: string;
  /** Shared constant / formula symbol names this row depends on */
  sources: readonly string[];
  /** Raw numeric or string values pulled from shared (for drift checks) */
  rawValues: readonly (number | string | boolean)[];
  note?: string;
}

export interface WikiSection {
  id: string;
  title: string;
  summary: string;
  entries: WikiEntry[];
}

function money(n: number): string {
  return new Intl.NumberFormat("en-US").format(n);
}

function pct(fraction: number, digits = 0): string {
  const p = fraction * 100;
  return `${p.toFixed(digits)}%`;
}

function msToMinutes(ms: number): string {
  return `${ms / 60_000} minutes`;
}

function msToHours(ms: number): string {
  return `${ms / 3_600_000} hours`;
}

function msToDays(ms: number): string {
  return `${ms / 86_400_000} days`;
}

function ticksToSeconds(ticks: number): string {
  return `${(ticks / FIGA_TICK_HZ).toFixed(2)} seconds (${ticks} ticks at ${FIGA_TICK_HZ} Hz)`;
}

function entry(
  id: string,
  label: string,
  value: string,
  sources: readonly string[],
  rawValues: readonly (number | string | boolean)[],
  note?: string,
): WikiEntry {
  return { id, label, value, sources, rawValues, note };
}

/**
 * Canonical constant names the Wiki must keep wired.
 * The unit test fails if any source disappears from {@link buildGameWiki}.
 */
export const WIKI_REQUIRED_SOURCES: readonly string[] = [
  "WORKWORKWORK_PRICE",
  "H4CK_PRICE",
  "SERVERHUB_PRICE",
  "GLOBALNEWS23_PRICE",
  "FIGA_PRICE",
  "BIG_BLACK_MARKET_PRICE",
  "AI_AGENTS_PRICE",
  "STOCK_AND_TONIC_PRICE",
  "BITCH_PRICE",
  "ENTREPENIOUR_PRICE",
  "AMARKET_PRICE",
  "ACCOUNTANT_PURCHASE_DISCOUNT",
  "STEAL_QTY_MIN",
  "STEAL_QTY_MAX",
  "NPC_DATA_SALE_PRICE_PER_UNIT",
  "SCAM_PCT_MIN",
  "SCAM_PCT_CAP",
  "SCAM_PACKETS_FOR_CAP",
  "HACK_SUCCESS_SEC_DIVISOR",
  "HACK_SUCCESS_EXPONENT",
  "STEAL_TIME_MULT",
  "DISINFO_TIME_MULT",
  "PARALLEL_THREADS_BASE_COST",
  "PARALLEL_THREADS_COST_MULTIPLIER",
  "NPC_SECURITY_BANDS",
  "COMPANY_SECURITY_BANDS",
  "BIG_BLACK_MARKET_FEE_RATE",
  "MARKET_LISTING_TTL_DAYS",
  "BITCH_CONTINUOUS_DELETE_HOURLY_FEE",
  "BITCH_DELETE_UPGRADE_BASE_COST",
  "AI_AGENT_MAX_OWNED",
  "AI_AGENT_BASE_COST",
  "AI_AGENT_RUN_COST_DAY1",
  "STOCK_IPO_MIN_CASH",
  "STOCK_AND_TONIC_FEE_RATE",
  "STOCK_IPO_TOTAL_SHARES",
  "COMPANY_FOUNDING_COST",
  "SEAT_OPEN_BASE_COST",
  "SEAT_OPEN_COST_MULTIPLIER",
  "MAX_EMPLOYEE_DAILY_SALARY",
  "MIN_EMPLOYEE_DAILY_SALARY",
  "FIGA_CHAMPION_PRIZE",
  "FIGA_LEVEL_BASE_POINTS_PER_LEVEL",
  "FIGA_MAX_LEVEL",
  "FIGA_GUARD_BREAK_HITS",
  "AMARKET_STANDARD_PACK_PRICE",
  "AMARKET_PREMIUM_PACK_PRICE",
  "AMARKET_STORE_ROTATION_DAYS",
  "AMARKET_STEAL_DROP_CHANCE",
  "JOB_LIST",
  "SALARY_PARTIAL_RATE",
  "WORLD_NATION_LIST",
  "WORLD_NPC_COMPANY_LIST",
  "FIRST_SERVER_COST",
  "AXIS_UPGRADE_BASE_COST",
  "AXIS_UPGRADE_COST_MULT",
  "SPEED_UPGRADE_COST_MULT",
  "MEMORY_CAP_FIRST_SERVER",
  "NEWBIE_DATA_THRESHOLD",
  "NEWBIE_PROTECTION_DAYS",
  "POLICE_LOCK_BASE_MS",
  "TRACKING_DECAY_MS",
  "INTERCEPTION_FAIL_PERSON_MIN",
  "INTERCEPTION_FAIL_PERSON_MAX",
  "INTERCEPTION_FAIL_COMPANY_MIN",
  "INTERCEPTION_FAIL_COMPANY_MAX",
  "INTERCEPTION_FAIL_NATION_MIN",
  "INTERCEPTION_FAIL_NATION_MAX",
  "DEAD_DROP_DONUT_PRICE",
  "DEAD_DROP_DONUT_MAX_LEVEL",
  "DEAD_DROP_DONUT_REDUCTION_PER_LEVEL",
  "DEAD_DROP_DONUT_LEVEL_COSTS",
  "GAMBERO_FINAL_MISSION_REWARD",
  "HQ_NATION_MULT",
  "NATION_DAILY_FROM_COMPANY_PROD_FRAC",
  "DISINFO_DATA_SOFT_CAP",
  "HARDENED_RACK_NPC_SEC",
  "DUNA_THE_DOG_NPC_SEC",
  "FIGA_LEADERBOARD_TOP",
] as const;

/** Section ids the Wiki UI and drift test expect. */
export const WIKI_SECTION_IDS = [
  "store",
  "serverhub",
  "hack",
  "defense",
  "steal-scam-data",
  "bigblackmarket",
  "bitch",
  "ai-agents",
  "stock-and-tonic",
  "entrepeniour",
  "figa",
  "amarket",
  "workworkwork",
  "world",
  "progression",
] as const;

export type WikiSectionId = (typeof WIKI_SECTION_IDS)[number];

/** Build the full player-facing Wiki from live shared constants. */
export function buildGameWiki(): WikiSection[] {
  const storeSourceById: Record<string, string> = {
    moneybank: "STORE_CATALOG",
    workworkwork: "WORKWORKWORK_PRICE",
    h4ck: "H4CK_PRICE",
    serverhub: "SERVERHUB_PRICE",
    bitch: "BITCH_PRICE",
    aiagents: "AI_AGENTS_PRICE",
    bigblackmarket: "BIG_BLACK_MARKET_PRICE",
    entrepeniour: "ENTREPENIOUR_PRICE",
    globalnews23: "GLOBALNEWS23_PRICE",
    figa: "FIGA_PRICE",
    stockandtonic: "STOCK_AND_TONIC_PRICE",
    amarket: "AMARKET_PRICE",
    deaddropdonut: "DEAD_DROP_DONUT_PRICE",
  };
  const storeEntries: WikiEntry[] = STORE_CATALOG_LIST.map((listing) =>
    entry(
      `store-${listing.id}`,
      listing.name,
      listing.free ? "Free" : `${money(listing.price)} money`,
      [storeSourceById[listing.id] ?? "STORE_CATALOG"],
      [listing.price],
      listing.blurb,
    ),
  );

  storeEntries.push(
    entry(
      "store-accountant-discount",
      "Accountant purchase discount",
      pct(ACCOUNTANT_PURCHASE_DISCOUNT),
      ["ACCOUNTANT_PURCHASE_DISCOUNT"],
      [ACCOUNTANT_PURCHASE_DISCOUNT],
      "Applies to Store unlocks and many in-game purchases while employed as Accountant.",
    ),
  );

  const securityBandEntries: WikiEntry[] = SECURITY_BAND_IDS.flatMap((band) => [
    entry(
      `defense-npc-band-${band}`,
      `Person target band ${band}`,
      `Security ${NPC_SECURITY_BANDS[band].minSec} to ${NPC_SECURITY_BANDS[band].maxSec}`,
      ["NPC_SECURITY_BANDS"],
      [
        NPC_SECURITY_BANDS[band].minSec,
        NPC_SECURITY_BANDS[band].maxSec,
        band,
      ],
    ),
    entry(
      `defense-company-band-${band}`,
      `Company target band ${band}`,
      `Security ${COMPANY_SECURITY_BANDS[band].minSec} to ${COMPANY_SECURITY_BANDS[band].maxSec}`,
      ["COMPANY_SECURITY_BANDS"],
      [
        COMPANY_SECURITY_BANDS[band].minSec,
        COMPANY_SECURITY_BANDS[band].maxSec,
        band,
      ],
      "Company security equals 100 plus production.",
    ),
  ]);

  const jobEntries: WikiEntry[] = JOB_LIST.map((job) =>
    entry(
      `www-job-${job.id}`,
      job.name,
      `${money(job.dailySalary)} money per day`,
      ["JOB_LIST"],
      [job.dailySalary, job.id],
      job.perkDeferred ? `${job.perk} (perk deferred)` : job.perk,
    ),
  );

  const nationEntries: WikiEntry[] = WORLD_NATION_LIST.map((nation) =>
    entry(
      `world-nation-${nation.id}`,
      nation.name,
      `Size ${nation.size}, hack difficulty ${nation.hackDifficulty}, bloc ${nation.bloc}`,
      ["WORLD_NATION_LIST"],
      [
        nation.id,
        nation.name,
        nationSizeDataStock(nation.size),
        nationSizeMoney(nation.size),
      ],
      `Seed data stock ${nationSizeDataStock(nation.size)}, seed money ${money(nationSizeMoney(nation.size))}.`,
    ),
  );

  const companyEntries: WikiEntry[] = WORLD_NPC_COMPANY_LIST.map((row) =>
    entry(
      `world-company-${row.companyId}`,
      row.companyLabel,
      `Seated in ${row.nationName}`,
      ["WORLD_NPC_COMPANY_LIST", "NPC_COMPANY_LABELS"],
      [row.companyId, row.companyLabel, row.nationId],
    ),
  );

  const amarketSeriesEntries: WikiEntry[] = AMARKET_SERIES.map((series) =>
    entry(
      `amarket-series-${series.id}`,
      series.name,
      `${series.rarity}, ${series.cards.length} cards`,
      ["AMARKET_SERIES"],
      [series.id, series.rarity, series.cards.length],
    ),
  );

  return [
    {
      id: "store",
      title: "Store unlocks",
      summary:
        "App unlock prices from the Store catalog. Free apps still need a download.",
      entries: storeEntries,
    },
    {
      id: "serverhub",
      title: "ServerHub",
      summary:
        "Disk capacity, axis upgrades (CPU, Bandwidth, Firewall), Backup, and daily upkeep.",
      entries: [
        entry(
          "serverhub-first-server",
          "First server cost",
          `${money(FIRST_SERVER_COST)} money`,
          ["FIRST_SERVER_COST"],
          [FIRST_SERVER_COST],
        ),
        entry(
          "serverhub-disk-no-server",
          "Disk capacity without a server",
          `${MEMORY_CAP_NO_SERVER} data units`,
          ["MEMORY_CAP_NO_SERVER"],
          [MEMORY_CAP_NO_SERVER],
        ),
        entry(
          "serverhub-disk-first",
          "Disk capacity with first server",
          `${MEMORY_CAP_FIRST_SERVER} data units`,
          ["MEMORY_CAP_FIRST_SERVER"],
          [MEMORY_CAP_FIRST_SERVER],
        ),
        entry(
          "serverhub-disk-per-level",
          "Disk capacity multiplier per Disk level",
          `×${MEMORY_CAP_PER_LEVEL}`,
          ["MEMORY_CAP_PER_LEVEL"],
          [MEMORY_CAP_PER_LEVEL],
        ),
        entry(
          "serverhub-disk-cost-mult",
          "Disk upgrade cost multiplier",
          `×${MEMORY_COST_MULT}`,
          ["MEMORY_COST_MULT"],
          [MEMORY_COST_MULT],
        ),
        entry(
          "serverhub-axis-base",
          "Combat axis base with a server",
          String(SERVER_AXIS_BASE),
          ["SERVER_AXIS_BASE"],
          [SERVER_AXIS_BASE],
        ),
        entry(
          "serverhub-axis-growth",
          "Combat axis growth per level",
          `×${SERVER_AXIS_GROWTH}`,
          ["SERVER_AXIS_GROWTH"],
          [SERVER_AXIS_GROWTH],
        ),
        entry(
          "serverhub-no-server-axis",
          "Combat axis without a server",
          String(NO_SERVER_AXIS_STAT),
          ["NO_SERVER_AXIS_STAT"],
          [NO_SERVER_AXIS_STAT],
        ),
        entry(
          "serverhub-upgrade-base",
          "First CPU / Bandwidth / Firewall upgrade cost",
          `${money(AXIS_UPGRADE_BASE_COST)} money`,
          ["AXIS_UPGRADE_BASE_COST"],
          [AXIS_UPGRADE_BASE_COST],
        ),
        entry(
          "serverhub-cpu-firewall-mult",
          "CPU and Firewall upgrade cost multiplier",
          `×${AXIS_UPGRADE_COST_MULT}`,
          ["AXIS_UPGRADE_COST_MULT"],
          [AXIS_UPGRADE_COST_MULT],
        ),
        entry(
          "serverhub-bandwidth-mult",
          "Bandwidth upgrade cost multiplier",
          `×${SPEED_UPGRADE_COST_MULT}`,
          ["SPEED_UPGRADE_COST_MULT"],
          [SPEED_UPGRADE_COST_MULT],
        ),
        entry(
          "serverhub-sample-cpu0",
          "Sample: CPU upgrade from level 0",
          `${money(axisUpgradeCost(0, "power"))} money`,
          ["AXIS_UPGRADE_BASE_COST", "axisUpgradeCost"],
          [axisUpgradeCost(0, "power")],
        ),
        entry(
          "serverhub-backup",
          "Backup cost",
          `${money(BACKUP_COST)} money (first Backup free via Gambero)`,
          ["BACKUP_COST"],
          [BACKUP_COST],
        ),
        entry(
          "serverhub-upkeep-base",
          "Daily upkeep base",
          `${SERVER_UPKEEP_BASE} money`,
          ["SERVER_UPKEEP_BASE"],
          [SERVER_UPKEEP_BASE],
          "Charged at 00:00 UTC as floor(base × growth^average combat level).",
        ),
        entry(
          "serverhub-upkeep-growth",
          "Daily upkeep growth",
          `×${SERVER_UPKEEP_GROWTH}`,
          ["SERVER_UPKEEP_GROWTH"],
          [SERVER_UPKEEP_GROWTH],
        ),
      ],
    },
    {
      id: "hack",
      title: "H4CK timing and success",
      summary:
        "Steal, Scam, Spy, and Disinformation timing, success chance, Parallel Threads, and special ops costs.",
      entries: [
        entry(
          "hack-time-sec-per-speed",
          "Steal raw time scale (seconds per speed unit)",
          String(HACK_TIME_SEC_PER_SPEED),
          ["HACK_TIME_SEC_PER_SPEED"],
          [HACK_TIME_SEC_PER_SPEED],
          "Raw minutes ≈ (security × this) / Bandwidth speed.",
        ),
        entry(
          "hack-steal-time-mult",
          "Steal duration multiplier",
          `×${STEAL_TIME_MULT}`,
          ["STEAL_TIME_MULT"],
          [STEAL_TIME_MULT],
        ),
        entry(
          "hack-disinfo-time-mult",
          "Disinformation duration multiplier",
          `×${DISINFO_TIME_MULT}`,
          ["DISINFO_TIME_MULT"],
          [DISINFO_TIME_MULT],
        ),
        entry(
          "hack-floor-player",
          "Minimum Steal / Spy / Disinfo minutes vs players",
          `${HACK_TIME_FLOOR_PLAYER_MIN} minutes`,
          ["HACK_TIME_FLOOR_PLAYER_MIN"],
          [HACK_TIME_FLOOR_PLAYER_MIN],
        ),
        entry(
          "hack-floor-hard",
          "Minimum Steal minutes vs hard world targets",
          `${HACK_TIME_FLOOR_HARD_MIN} minutes`,
          ["HACK_TIME_FLOOR_HARD_MIN"],
          [HACK_TIME_FLOOR_HARD_MIN],
        ),
        entry(
          "hack-scam-duration",
          "Scam duration range",
          `${SCAM_DURATION_MIN_MINUTES} to ${SCAM_DURATION_MAX_MINUTES} minutes`,
          ["SCAM_DURATION_MIN_MINUTES", "SCAM_DURATION_MAX_MINUTES"],
          [SCAM_DURATION_MIN_MINUTES, SCAM_DURATION_MAX_MINUTES],
        ),
        entry(
          "hack-success-divisor",
          "Success chance security divisor",
          String(HACK_SUCCESS_SEC_DIVISOR),
          ["HACK_SUCCESS_SEC_DIVISOR"],
          [HACK_SUCCESS_SEC_DIVISOR],
        ),
        entry(
          "hack-success-exponent",
          "Success chance exponent",
          String(HACK_SUCCESS_EXPONENT),
          ["HACK_SUCCESS_EXPONENT"],
          [HACK_SUCCESS_EXPONENT],
          "Chance = clamp(0..1, (power / (security / divisor))^exponent). No floor.",
        ),
        entry(
          "hack-sample-success-peer",
          "Sample success: power 10 vs security 10",
          pct(hackSuccessChance(10, 10), 1),
          ["HACK_SUCCESS_SEC_DIVISOR", "HACK_SUCCESS_EXPONENT", "hackSuccessChance"],
          [hackSuccessChance(10, 10)],
        ),
        entry(
          "hack-network-tech-bonus",
          "Network Technician success bonus",
          pct(NETWORK_TECH_SUCCESS_BONUS),
          ["NETWORK_TECH_SUCCESS_BONUS"],
          [NETWORK_TECH_SUCCESS_BONUS],
        ),
        entry(
          "hack-software-engineer-time",
          "Software Engineer time factor",
          `×${SOFTWARE_ENGINEER_TIME_FACTOR}`,
          ["SOFTWARE_ENGINEER_TIME_FACTOR"],
          [SOFTWARE_ENGINEER_TIME_FACTOR],
        ),
        entry(
          "hack-spy-bonus",
          "Spy success bonus over Steal chance",
          `+${pct(SPY_SUCCESS_BONUS)}`,
          ["SPY_SUCCESS_BONUS"],
          [SPY_SUCCESS_BONUS],
        ),
        entry(
          "hack-spy-cap",
          "Spy success chance cap",
          pct(SPY_SUCCESS_CHANCE_CAP),
          ["SPY_SUCCESS_CHANCE_CAP"],
          [SPY_SUCCESS_CHANCE_CAP],
        ),
        entry(
          "hack-eta-green",
          "Estimate band: green max duration",
          msToMinutes(HACK_ETA_GREEN_MAX_MS),
          ["HACK_ETA_GREEN_MAX_MS"],
          [HACK_ETA_GREEN_MAX_MS],
        ),
        entry(
          "hack-eta-yellow",
          "Estimate band: yellow max duration",
          msToMinutes(HACK_ETA_YELLOW_MAX_MS),
          ["HACK_ETA_YELLOW_MAX_MS"],
          [HACK_ETA_YELLOW_MAX_MS],
        ),
        entry(
          "hack-success-green",
          "Estimate band: green min success",
          pct(HACK_SUCCESS_GREEN_MIN_CHANCE),
          ["HACK_SUCCESS_GREEN_MIN_CHANCE"],
          [HACK_SUCCESS_GREEN_MIN_CHANCE],
        ),
        entry(
          "hack-success-yellow",
          "Estimate band: yellow min success",
          pct(HACK_SUCCESS_YELLOW_MIN_CHANCE),
          ["HACK_SUCCESS_YELLOW_MIN_CHANCE"],
          [HACK_SUCCESS_YELLOW_MIN_CHANCE],
        ),
        entry(
          "hack-parallel-base-slots",
          "Parallel Threads base manual slots",
          String(PARALLEL_THREADS_BASE_SLOTS),
          ["PARALLEL_THREADS_BASE_SLOTS"],
          [PARALLEL_THREADS_BASE_SLOTS],
        ),
        entry(
          "hack-parallel-base-cost",
          "Parallel Threads first upgrade cost",
          `${money(PARALLEL_THREADS_BASE_COST)} money`,
          ["PARALLEL_THREADS_BASE_COST"],
          [PARALLEL_THREADS_BASE_COST],
        ),
        entry(
          "hack-parallel-mult",
          "Parallel Threads cost multiplier",
          `×${PARALLEL_THREADS_COST_MULTIPLIER} each level`,
          ["PARALLEL_THREADS_COST_MULTIPLIER"],
          [PARALLEL_THREADS_COST_MULTIPLIER],
        ),
        entry(
          "hack-parallel-sample",
          "Parallel Threads sample costs (levels 1 to 4)",
          [1, 2, 3, 4]
            .map((n) => money(parallelThreadsUpgradeCost(n)))
            .join(", "),
          ["PARALLEL_THREADS_BASE_COST", "PARALLEL_THREADS_COST_MULTIPLIER"],
          [1, 2, 3, 4].map((n) => parallelThreadsUpgradeCost(n)),
        ),
        entry(
          "hack-hidden-port-cost",
          "Hidden Port cost",
          `${money(HIDDEN_PORT_COST)} money`,
          ["HIDDEN_PORT_COST"],
          [HIDDEN_PORT_COST],
        ),
        entry(
          "hack-hidden-port-effect",
          "Hidden Port duration",
          msToHours(HIDDEN_PORT_EFFECT_MS),
          ["HIDDEN_PORT_EFFECT_MS"],
          [HIDDEN_PORT_EFFECT_MS],
        ),
        entry(
          "hack-hidden-port-delta",
          "Hidden Port success delta",
          `+${HIDDEN_PORT_SUCCESS_DELTA_PP} percentage points`,
          ["HIDDEN_PORT_SUCCESS_DELTA_PP"],
          [HIDDEN_PORT_SUCCESS_DELTA_PP],
        ),
        entry(
          "hack-hidden-port-duration-mult",
          "Hidden Port duration multiplier",
          `×${HIDDEN_PORT_DURATION_MULT}`,
          ["HIDDEN_PORT_DURATION_MULT"],
          [HIDDEN_PORT_DURATION_MULT],
        ),
        entry(
          "hack-hidden-port-cap",
          "Hidden Port success cap",
          pct(HIDDEN_PORT_SUCCESS_CHANCE_CAP),
          ["HIDDEN_PORT_SUCCESS_CHANCE_CAP"],
          [HIDDEN_PORT_SUCCESS_CHANCE_CAP],
        ),
        entry(
          "hack-sabotage-cost",
          "Sabotage cost",
          `${money(SABOTAGE_COST)} money`,
          ["SABOTAGE_COST"],
          [SABOTAGE_COST],
        ),
        entry(
          "hack-sabotage-packets",
          "Sabotage data reserved",
          `${SABOTAGE_PACKETS_CONSUMED} units`,
          ["SABOTAGE_PACKETS_CONSUMED"],
          [SABOTAGE_PACKETS_CONSUMED],
        ),
        entry(
          "hack-sabotage-income",
          "Sabotage income reduction",
          `${SABOTAGE_INCOME_REDUCTION_PCT}%`,
          ["SABOTAGE_INCOME_REDUCTION_PCT"],
          [SABOTAGE_INCOME_REDUCTION_PCT],
        ),
        entry(
          "hack-sabotage-effect",
          "Sabotage duration",
          msToHours(SABOTAGE_EFFECT_MS),
          ["SABOTAGE_EFFECT_MS"],
          [SABOTAGE_EFFECT_MS],
        ),
        entry(
          "hack-block-services-cost",
          "Block Services cost",
          `${money(BLOCK_SERVICES_COST)} money`,
          ["BLOCK_SERVICES_COST"],
          [BLOCK_SERVICES_COST],
        ),
        entry(
          "hack-block-services-income",
          "Block Services income reduction",
          `${BLOCK_SERVICES_INCOME_REDUCTION_PCT}%`,
          ["BLOCK_SERVICES_INCOME_REDUCTION_PCT"],
          [BLOCK_SERVICES_INCOME_REDUCTION_PCT],
        ),
        entry(
          "hack-block-services-effect",
          "Block Services duration",
          msToHours(BLOCK_SERVICES_EFFECT_MS),
          ["BLOCK_SERVICES_EFFECT_MS"],
          [BLOCK_SERVICES_EFFECT_MS],
        ),
        entry(
          "hack-electoral-cost",
          "Electoral Interference cost",
          `${money(ELECTORAL_INTERFERENCE_COST)} money`,
          ["ELECTORAL_INTERFERENCE_COST"],
          [ELECTORAL_INTERFERENCE_COST],
        ),
        entry(
          "hack-electoral-shift",
          "Electoral Interference Disinfo shift multiplier",
          `×${ELECTORAL_DISINFO_SHIFT_MULT}`,
          ["ELECTORAL_DISINFO_SHIFT_MULT"],
          [ELECTORAL_DISINFO_SHIFT_MULT],
        ),
        entry(
          "hack-electoral-effect",
          "Electoral Interference duration",
          msToHours(ELECTORAL_INTERFERENCE_EFFECT_MS),
          ["ELECTORAL_INTERFERENCE_EFFECT_MS"],
          [ELECTORAL_INTERFERENCE_EFFECT_MS],
        ),
        entry(
          "hack-counter-chance",
          "Counter-hack success chance",
          pct(COUNTER_HACK_SUCCESS_CHANCE),
          ["COUNTER_HACK_SUCCESS_CHANCE"],
          [COUNTER_HACK_SUCCESS_CHANCE],
        ),
        entry(
          "hack-counter-job",
          "Counter-hack job duration",
          msToMinutes(COUNTER_HACK_JOB_MS),
          ["COUNTER_HACK_JOB_MS"],
          [COUNTER_HACK_JOB_MS],
        ),
        entry(
          "hack-counter-effect",
          "Counter-hack effect duration",
          msToHours(COUNTER_HACK_EFFECT_MS),
          ["COUNTER_HACK_EFFECT_MS"],
          [COUNTER_HACK_EFFECT_MS],
        ),
        entry(
          "hack-counter-cooldown",
          "Counter-hack cooldown",
          msToHours(COUNTER_HACK_COOLDOWN_MS),
          ["COUNTER_HACK_COOLDOWN_MS"],
          [COUNTER_HACK_COOLDOWN_MS],
        ),
        entry(
          "hack-counter-delta",
          "Counter-hack success penalty on victim",
          `${COUNTER_HACK_SUCCESS_DELTA_PP} percentage points`,
          ["COUNTER_HACK_SUCCESS_DELTA_PP"],
          [COUNTER_HACK_SUCCESS_DELTA_PP],
        ),
        entry(
          "hack-counter-floor",
          "Counter-hack success floor on victim",
          pct(COUNTER_HACK_SUCCESS_FLOOR),
          ["COUNTER_HACK_SUCCESS_FLOOR"],
          [COUNTER_HACK_SUCCESS_FLOOR],
        ),
        entry(
          "hack-counter-duration-add",
          "Counter-hack duration add on victim",
          `+${pct(COUNTER_HACK_DURATION_ADD)}`,
          ["COUNTER_HACK_DURATION_ADD"],
          [COUNTER_HACK_DURATION_ADD],
        ),
      ],
    },
    {
      id: "defense",
      title: "Defense and security bands",
      summary:
        "Security bands for person and company targets, available money curves, and special tutorial targets.",
      entries: [
        ...securityBandEntries,
        entry(
          "defense-npc-money-range",
          "Person target available money range",
          `${money(NPC_AVAILABLE_MONEY_MIN)} to ${money(NPC_AVAILABLE_MONEY_MAX)}`,
          ["NPC_AVAILABLE_MONEY_MIN", "NPC_AVAILABLE_MONEY_MAX"],
          [NPC_AVAILABLE_MONEY_MIN, NPC_AVAILABLE_MONEY_MAX],
          `Linear in security from ${NPC_MONEY_SEC_MIN} to ${NPC_MONEY_SEC_MAX}.`,
        ),
        entry(
          "defense-company-money-range",
          "Company target available money range",
          `${money(COMPANY_AVAILABLE_MONEY_MIN)} to ${money(COMPANY_AVAILABLE_MONEY_MAX)}`,
          ["COMPANY_AVAILABLE_MONEY_MIN", "COMPANY_AVAILABLE_MONEY_MAX"],
          [COMPANY_AVAILABLE_MONEY_MIN, COMPANY_AVAILABLE_MONEY_MAX],
          `Linear in security from ${COMPANY_MONEY_SEC_MIN} to ${COMPANY_MONEY_SEC_MAX}.`,
        ),
        entry(
          "defense-hardened-rack",
          HARDENED_RACK_NPC_LABEL,
          `Security ${HARDENED_RACK_NPC_SEC}, available money ${money(HARDENED_RACK_NPC_MONEY)}`,
          ["HARDENED_RACK_NPC_SEC", "HARDENED_RACK_NPC_MONEY"],
          [HARDENED_RACK_NPC_SEC, HARDENED_RACK_NPC_MONEY],
          "Strongest seeded person target.",
        ),
        entry(
          "defense-duna",
          DUNA_THE_DOG_NPC_LABEL,
          `Security ${DUNA_THE_DOG_NPC_SEC}, available money ${money(DUNA_THE_DOG_NPC_MONEY)}, Steal duration ${DUNA_THE_DOG_STEAL_DURATION_MS / 1000} seconds`,
          [
            "DUNA_THE_DOG_NPC_SEC",
            "DUNA_THE_DOG_NPC_MONEY",
            "DUNA_THE_DOG_STEAL_DURATION_MS",
          ],
          [
            DUNA_THE_DOG_NPC_SEC,
            DUNA_THE_DOG_NPC_MONEY,
            DUNA_THE_DOG_STEAL_DURATION_MS,
          ],
          "Tutorial person target from Gambero.",
        ),
      ],
    },
    {
      id: "steal-scam-data",
      title: "Steal, Scam, and data",
      summary:
        "Loot ranges, NPC sale price, Scam take curve, Disinformation shift, and newbie protection.",
      entries: [
        entry(
          "steal-qty",
          "Steal data yield",
          `${STEAL_QTY_MIN} to ${STEAL_QTY_MAX} units`,
          ["STEAL_QTY_MIN", "STEAL_QTY_MAX"],
          [STEAL_QTY_MIN, STEAL_QTY_MAX],
        ),
        entry(
          "steal-npc-sale",
          "NPC data sale price (BigBlackMarket)",
          `${money(NPC_DATA_SALE_PRICE_PER_UNIT)} money per unit`,
          ["NPC_DATA_SALE_PRICE_PER_UNIT"],
          [NPC_DATA_SALE_PRICE_PER_UNIT],
        ),
        entry(
          "scam-pct-min",
          "Scam take at 1 data unit",
          pct(SCAM_PCT_MIN),
          ["SCAM_PCT_MIN"],
          [SCAM_PCT_MIN],
        ),
        entry(
          "scam-pct-cap",
          "Scam take cap",
          pct(SCAM_PCT_CAP),
          ["SCAM_PCT_CAP"],
          [SCAM_PCT_CAP],
          `Reached at ${SCAM_PACKETS_FOR_CAP} data units. Data is burned on success.`,
        ),
        entry(
          "scam-packets-for-cap",
          "Data units for Scam take cap",
          String(SCAM_PACKETS_FOR_CAP),
          ["SCAM_PACKETS_FOR_CAP"],
          [SCAM_PACKETS_FOR_CAP],
        ),
        entry(
          "scam-sample-15",
          "Sample Scam take at 15 data units",
          pct(scamPctFromPackets(15), 2),
          ["SCAM_PCT_MIN", "SCAM_PCT_CAP", "SCAM_PACKETS_FOR_CAP", "scamPctFromPackets"],
          [scamPctFromPackets(15)],
        ),
        entry(
          "scam-sample-1000",
          "Sample Scam take at 1000 data units",
          pct(scamPctFromPackets(1000), 2),
          ["SCAM_PCT_MIN", "SCAM_PCT_CAP", "SCAM_PACKETS_FOR_CAP", "scamPctFromPackets"],
          [scamPctFromPackets(1000)],
        ),
        entry(
          "disinfo-soft-cap",
          "Disinformation data soft cap",
          String(DISINFO_DATA_SOFT_CAP),
          ["DISINFO_DATA_SOFT_CAP"],
          [DISINFO_DATA_SOFT_CAP],
        ),
        entry(
          "disinfo-floor",
          "Disinformation shift floor",
          `${DISINFO_SHIFT_FLOOR_PCT} percentage points`,
          ["DISINFO_SHIFT_FLOOR_PCT"],
          [DISINFO_SHIFT_FLOOR_PCT],
        ),
        entry(
          "disinfo-sample-shift",
          "Sample Disinformation shift at 1000 data",
          `${disinfoShiftPct(1000).toFixed(3)} percentage points`,
          ["DISINFO_DATA_SOFT_CAP", "DISINFO_SHIFT_FLOOR_PCT", "disinfoShiftPct"],
          [disinfoShiftPct(1000)],
        ),
        entry(
          "disinfo-daily-drift",
          "Daily product preference drift",
          `±${DISINFO_DAILY_DRIFT_PCT} percentage points`,
          ["DISINFO_DAILY_DRIFT_PCT"],
          [DISINFO_DAILY_DRIFT_PCT],
        ),
        entry(
          "disinfo-strength-mult",
          "Disinformation difficulty mult on strongest nations",
          `up to ×${DISINFO_STRENGTH_MULT_MAX}`,
          ["DISINFO_STRENGTH_MULT_MAX"],
          [DISINFO_STRENGTH_MULT_MAX],
        ),
        entry(
          "disinfo-friend-top",
          "Friend nations shown from preference similarity",
          String(DISINFO_FRIEND_TOP_K),
          ["DISINFO_FRIEND_TOP_K"],
          [DISINFO_FRIEND_TOP_K],
        ),
        entry(
          "nation-recharge-frac",
          "Nation daily recharge from company production",
          pct(NATION_DAILY_FROM_COMPANY_PROD_FRAC),
          ["NATION_DAILY_FROM_COMPANY_PROD_FRAC"],
          [NATION_DAILY_FROM_COMPANY_PROD_FRAC],
          "Not deducted from company cash.",
        ),
        entry(
          "newbie-data",
          "Newbie protection data threshold",
          `Under ${NEWBIE_DATA_THRESHOLD} total data`,
          ["NEWBIE_DATA_THRESHOLD"],
          [NEWBIE_DATA_THRESHOLD],
        ),
        entry(
          "newbie-days",
          "Newbie protection duration",
          `${NEWBIE_PROTECTION_DAYS} play days`,
          ["NEWBIE_PROTECTION_DAYS"],
          [NEWBIE_PROTECTION_DAYS],
        ),
        entry(
          "newbie-cpu-exit",
          "Newbie protection ends early at CPU level",
          String(NEWBIE_POWER_LEVEL_EXIT),
          ["NEWBIE_POWER_LEVEL_EXIT"],
          [NEWBIE_POWER_LEVEL_EXIT],
        ),
      ],
    },
    {
      id: "bigblackmarket",
      title: "BigBlackMarket",
      summary:
        "Data marketplace fees, listing lifetime, NPC sale, and bounty rules that share the same fee and lifetime.",
      entries: [
        entry(
          "bbm-unlock",
          "Store unlock",
          `${money(BIG_BLACK_MARKET_PRICE)} money`,
          ["BIG_BLACK_MARKET_PRICE"],
          [BIG_BLACK_MARKET_PRICE],
        ),
        entry(
          "bbm-fee",
          "Buyer and seller fee each",
          pct(BIG_BLACK_MARKET_FEE_RATE),
          ["BIG_BLACK_MARKET_FEE_RATE"],
          [BIG_BLACK_MARKET_FEE_RATE],
        ),
        entry(
          "bbm-ttl",
          "Listing and bounty lifetime",
          `${MARKET_LISTING_TTL_DAYS} days`,
          ["MARKET_LISTING_TTL_DAYS"],
          [MARKET_LISTING_TTL_DAYS],
        ),
        entry(
          "bbm-npc-sale",
          "Instant NPC buyer",
          `${money(NPC_DATA_SALE_PRICE_PER_UNIT)} money per data unit`,
          ["NPC_DATA_SALE_PRICE_PER_UNIT"],
          [NPC_DATA_SALE_PRICE_PER_UNIT],
        ),
        entry(
          "bbm-bounty-note",
          "Bounty fill rule",
          "All or nothing at the posted unit price",
          ["MARKET_LISTING_TTL_DAYS", "BIG_BLACK_MARKET_FEE_RATE"],
          ["all-or-nothing"],
          "Escrow equals buyer total (price plus fee). Cancel or expiry refunds escrow.",
        ),
      ],
    },
    {
      id: "bitch",
      title: "B.I.T.C.H.",
      summary:
        "Continuous delete prepaid fees, upgrade curve, and delete-per-hour ranges.",
      entries: [
        entry(
          "bitch-unlock",
          "Store unlock",
          `${money(BITCH_PRICE)} money`,
          ["BITCH_PRICE"],
          [BITCH_PRICE],
        ),
        entry(
          "bitch-hourly-l0",
          "Continuous delete hourly fee at level 0",
          `${money(BITCH_CONTINUOUS_DELETE_HOURLY_FEE)} money`,
          ["BITCH_CONTINUOUS_DELETE_HOURLY_FEE"],
          [BITCH_CONTINUOUS_DELETE_HOURLY_FEE],
          "Doubles each upgrade level.",
        ),
        entry(
          "bitch-hourly-l1",
          "Continuous delete hourly fee at level 1",
          `${money(bitchContinuousDeleteHourlyFee(1))} money`,
          ["BITCH_CONTINUOUS_DELETE_HOURLY_FEE", "bitchContinuousDeleteHourlyFee"],
          [bitchContinuousDeleteHourlyFee(1)],
        ),
        entry(
          "bitch-duration",
          "Prepaid duration bounds",
          `${BITCH_CONTINUOUS_DELETE_DURATION_MIN_HOURS} to ${BITCH_CONTINUOUS_DELETE_DURATION_MAX_HOURS} hours`,
          [
            "BITCH_CONTINUOUS_DELETE_DURATION_MIN_HOURS",
            "BITCH_CONTINUOUS_DELETE_DURATION_MAX_HOURS",
          ],
          [
            BITCH_CONTINUOUS_DELETE_DURATION_MIN_HOURS,
            BITCH_CONTINUOUS_DELETE_DURATION_MAX_HOURS,
          ],
        ),
        entry(
          "bitch-delete-range-l0",
          "Deletes per hour at level 0",
          `${BITCH_DELETE_PER_HOUR_MIN} to ${BITCH_DELETE_PER_HOUR_MAX}`,
          ["BITCH_DELETE_PER_HOUR_MIN", "BITCH_DELETE_PER_HOUR_MAX"],
          [BITCH_DELETE_PER_HOUR_MIN, BITCH_DELETE_PER_HOUR_MAX],
        ),
        entry(
          "bitch-delete-range-l1",
          "Deletes per hour at level 1",
          `${bitchDeletePerHourRange(1).min} to ${bitchDeletePerHourRange(1).max}`,
          [
            "BITCH_DELETE_UPGRADE_MIN_BONUS",
            "BITCH_DELETE_UPGRADE_MAX_BONUS",
            "bitchDeletePerHourRange",
          ],
          [
            bitchDeletePerHourRange(1).min,
            bitchDeletePerHourRange(1).max,
          ],
        ),
        entry(
          "bitch-upgrade-min-bonus",
          "Upgrade bonus to delete-per-hour minimum",
          `+${BITCH_DELETE_UPGRADE_MIN_BONUS} per level`,
          ["BITCH_DELETE_UPGRADE_MIN_BONUS"],
          [BITCH_DELETE_UPGRADE_MIN_BONUS],
        ),
        entry(
          "bitch-upgrade-max-bonus",
          "Upgrade bonus to delete-per-hour maximum",
          `+${BITCH_DELETE_UPGRADE_MAX_BONUS} per level`,
          ["BITCH_DELETE_UPGRADE_MAX_BONUS"],
          [BITCH_DELETE_UPGRADE_MAX_BONUS],
        ),
        entry(
          "bitch-upgrade-base",
          "First continuous-delete upgrade cost",
          `${money(BITCH_DELETE_UPGRADE_BASE_COST)} money`,
          ["BITCH_DELETE_UPGRADE_BASE_COST"],
          [BITCH_DELETE_UPGRADE_BASE_COST],
        ),
        entry(
          "bitch-upgrade-mult",
          "Continuous-delete upgrade cost multiplier",
          `×${BITCH_DELETE_UPGRADE_COST_MULT}`,
          ["BITCH_DELETE_UPGRADE_COST_MULT"],
          [BITCH_DELETE_UPGRADE_COST_MULT],
        ),
        entry(
          "bitch-upgrade-sample",
          "Sample upgrade cost level 0 to 1",
          `${money(bitchDeleteUpgradeCost(1))} money`,
          ["BITCH_DELETE_UPGRADE_BASE_COST", "bitchDeleteUpgradeCost"],
          [bitchDeleteUpgradeCost(1)],
        ),
      ],
    },
    {
      id: "ai-agents",
      title: "AI Agents",
      summary:
        "Roster cap, purchase curve, prepaid run cost, and risk bands by success chance.",
      entries: [
        entry(
          "ai-unlock",
          "Store unlock",
          `${money(AI_AGENTS_PRICE)} money`,
          ["AI_AGENTS_PRICE"],
          [AI_AGENTS_PRICE],
        ),
        entry(
          "ai-max",
          "Maximum agents owned",
          String(AI_AGENT_MAX_OWNED),
          ["AI_AGENT_MAX_OWNED"],
          [AI_AGENT_MAX_OWNED],
        ),
        entry(
          "ai-base-cost",
          "Second agent purchase cost",
          `${money(AI_AGENT_BASE_COST)} money`,
          ["AI_AGENT_BASE_COST"],
          [AI_AGENT_BASE_COST],
          "First agent is free with the app unlock. Later slots use base × radix^(n−2).",
        ),
        entry(
          "ai-radix",
          "Purchase cost radix",
          String(AI_AGENT_COST_RADIX),
          ["AI_AGENT_COST_RADIX"],
          [AI_AGENT_COST_RADIX],
        ),
        entry(
          "ai-purchase-table",
          "Purchase costs for agents 1 to 5",
          [1, 2, 3, 4, 5]
            .map((n) => `${n}: ${money(aiAgentPurchaseCost(n))}`)
            .join("; "),
          ["AI_AGENT_BASE_COST", "AI_AGENT_COST_RADIX", "aiAgentPurchaseCost"],
          [1, 2, 3, 4, 5].map((n) => aiAgentPurchaseCost(n)),
        ),
        entry(
          "ai-run-days",
          "Prepaid run duration bounds",
          `${AI_AGENT_RUN_DAYS_MIN} to ${AI_AGENT_RUN_DAYS_MAX} days`,
          ["AI_AGENT_RUN_DAYS_MIN", "AI_AGENT_RUN_DAYS_MAX"],
          [AI_AGENT_RUN_DAYS_MIN, AI_AGENT_RUN_DAYS_MAX],
        ),
        entry(
          "ai-run-day1",
          "Run cost for 1 day",
          `${money(AI_AGENT_RUN_COST_DAY1)} money`,
          ["AI_AGENT_RUN_COST_DAY1"],
          [AI_AGENT_RUN_COST_DAY1],
        ),
        entry(
          "ai-run-day30",
          "Run cost for 30 days",
          `${money(AI_AGENT_RUN_COST_DAY30)} money`,
          ["AI_AGENT_RUN_COST_DAY30"],
          [AI_AGENT_RUN_COST_DAY30],
        ),
        entry(
          "ai-run-sample",
          "Sample run cost for 7 days",
          `${money(aiAgentRunCost(7))} money`,
          ["AI_AGENT_RUN_COST_DAY1", "aiAgentRunCost"],
          [aiAgentRunCost(7)],
        ),
        entry(
          "ai-heat-scale",
          "Agent heat scale vs manual",
          `×${AI_AGENT_HEAT_SCALE}`,
          ["AI_AGENT_HEAT_SCALE"],
          [AI_AGENT_HEAT_SCALE],
        ),
        entry(
          "ai-risk-easy",
          "Easy risk band minimum success",
          pct(AI_RISK_EASY_MIN_CHANCE),
          ["AI_RISK_EASY_MIN_CHANCE"],
          [AI_RISK_EASY_MIN_CHANCE],
        ),
        entry(
          "ai-risk-mid",
          "Mid risk band minimum success",
          pct(AI_RISK_MID_MIN_CHANCE),
          ["AI_RISK_MID_MIN_CHANCE"],
          [AI_RISK_MID_MIN_CHANCE],
        ),
        entry(
          "ai-risk-hard",
          "Hard risk band minimum success",
          pct(AI_RISK_HARD_MIN_CHANCE),
          ["AI_RISK_HARD_MIN_CHANCE"],
          [AI_RISK_HARD_MIN_CHANCE],
        ),
        entry(
          "ai-hard-steal-days",
          "Hard Steal planning horizon",
          `${AI_HARD_STEAL_MAX_DAYS} days`,
          ["AI_HARD_STEAL_MAX_DAYS"],
          [AI_HARD_STEAL_MAX_DAYS],
        ),
      ],
    },
    {
      id: "stock-and-tonic",
      title: "Stock&Tonic",
      summary:
        "IPO gates, share split, fees, founder lock, and fair-value blend knobs.",
      entries: [
        entry(
          "stock-unlock",
          "Store unlock",
          `${money(STOCK_AND_TONIC_PRICE)} money`,
          ["STOCK_AND_TONIC_PRICE"],
          [STOCK_AND_TONIC_PRICE],
        ),
        entry(
          "stock-ipo-cash",
          "IPO minimum company cash",
          `${money(STOCK_IPO_MIN_CASH)} money`,
          ["STOCK_IPO_MIN_CASH"],
          [STOCK_IPO_MIN_CASH],
        ),
        entry(
          "stock-ipo-age",
          "IPO minimum company age",
          `${STOCK_IPO_MIN_AGE_DAYS} days`,
          ["STOCK_IPO_MIN_AGE_DAYS"],
          [STOCK_IPO_MIN_AGE_DAYS],
        ),
        entry(
          "stock-shares",
          "Shares created at IPO",
          money(STOCK_IPO_TOTAL_SHARES),
          ["STOCK_IPO_TOTAL_SHARES"],
          [STOCK_IPO_TOTAL_SHARES],
        ),
        entry(
          "stock-bank-share",
          "Bank share of IPO shares",
          `${STOCK_IPO_BANK_SHARE_NUM}/${STOCK_IPO_BANK_SHARE_DEN} (${money(stockIpoBankShares())} shares)`,
          [
            "STOCK_IPO_BANK_SHARE_NUM",
            "STOCK_IPO_BANK_SHARE_DEN",
            "STOCK_IPO_TOTAL_SHARES",
          ],
          [
            STOCK_IPO_BANK_SHARE_NUM,
            STOCK_IPO_BANK_SHARE_DEN,
            stockIpoBankShares(),
            stockIpoFounderShares(),
          ],
        ),
        entry(
          "stock-fee",
          "Buy and sell fee",
          pct(STOCK_AND_TONIC_FEE_RATE),
          ["STOCK_AND_TONIC_FEE_RATE"],
          [STOCK_AND_TONIC_FEE_RATE],
        ),
        entry(
          "stock-founder-lock",
          "Founder sell lock after IPO",
          `${STOCK_FOUNDER_SELL_LOCK_DAYS} days`,
          ["STOCK_FOUNDER_SELL_LOCK_DAYS"],
          [STOCK_FOUNDER_SELL_LOCK_DAYS],
        ),
        entry(
          "stock-founder-buy-own",
          "Founder may buy own shares",
          STOCK_FOUNDER_CAN_BUY_OWN ? "Yes" : "No",
          ["STOCK_FOUNDER_CAN_BUY_OWN"],
          [STOCK_FOUNDER_CAN_BUY_OWN],
        ),
        entry(
          "stock-dividend-lock",
          "Automatic dividend value lock",
          `${STOCK_DIVIDEND_VALUE_LOCK_DAYS} days after each change`,
          ["STOCK_DIVIDEND_VALUE_LOCK_DAYS"],
          [STOCK_DIVIDEND_VALUE_LOCK_DAYS],
        ),
        entry(
          "stock-earnings-days",
          "Fair value earnings multiple",
          `${STOCK_EARNINGS_MULTIPLE_DAYS} days of trailing daily net`,
          ["STOCK_EARNINGS_MULTIPLE_DAYS"],
          [STOCK_EARNINGS_MULTIPLE_DAYS],
        ),
        entry(
          "stock-ema",
          "Daily net EMA alpha",
          String(STOCK_NET_EMA_ALPHA),
          ["STOCK_NET_EMA_ALPHA"],
          [STOCK_NET_EMA_ALPHA],
        ),
        entry(
          "stock-fair-blend",
          "Midnight fair-value blend alpha",
          String(STOCK_FAIR_BLEND_ALPHA),
          ["STOCK_FAIR_BLEND_ALPHA"],
          [STOCK_FAIR_BLEND_ALPHA],
        ),
        entry(
          "stock-trade-impact-scale",
          "Trade impact share scale",
          money(STOCK_TRADE_IMPACT_SCALE),
          ["STOCK_TRADE_IMPACT_SCALE"],
          [STOCK_TRADE_IMPACT_SCALE],
        ),
        entry(
          "stock-trade-impact-max",
          "Max fractional trade impact",
          pct(STOCK_TRADE_IMPACT_MAX),
          ["STOCK_TRADE_IMPACT_MAX"],
          [STOCK_TRADE_IMPACT_MAX],
        ),
        entry(
          "stock-daily-move",
          "Max daily price move vs previous close",
          `±${pct(STOCK_MAX_DAILY_MOVE)}`,
          ["STOCK_MAX_DAILY_MOVE"],
          [STOCK_MAX_DAILY_MOVE],
        ),
        entry(
          "stock-price-floor",
          "Absolute price floor",
          `${STOCK_PRICE_FLOOR} money per share`,
          ["STOCK_PRICE_FLOOR"],
          [STOCK_PRICE_FLOOR],
        ),
      ],
    },
    {
      id: "entrepeniour",
      title: "Entrepeniour and companies",
      summary:
        "Founding, seats, salaries, productivity, HQ move, and closing rules.",
      entries: [
        entry(
          "entre-unlock",
          "Store unlock",
          `${money(ENTREPENIOUR_PRICE)} money`,
          ["ENTREPENIOUR_PRICE"],
          [ENTREPENIOUR_PRICE],
        ),
        entry(
          "entre-founding",
          "Company founding cash cost",
          `${money(COMPANY_FOUNDING_COST)} money`,
          ["COMPANY_FOUNDING_COST"],
          [COMPANY_FOUNDING_COST],
        ),
        entry(
          "entre-initial-cap",
          "Initial employee seats",
          String(INITIAL_EMPLOYEE_CAP),
          ["INITIAL_EMPLOYEE_CAP"],
          [INITIAL_EMPLOYEE_CAP],
        ),
        entry(
          "entre-cap-per-seat",
          "Extra employees per additional seat building",
          String(EMPLOYEE_CAP_PER_EXTRA_SEAT),
          ["EMPLOYEE_CAP_PER_EXTRA_SEAT"],
          [EMPLOYEE_CAP_PER_EXTRA_SEAT],
        ),
        entry(
          "entre-seat-open-base",
          "First extra seat cost",
          `${money(SEAT_OPEN_BASE_COST)} money`,
          ["SEAT_OPEN_BASE_COST"],
          [SEAT_OPEN_BASE_COST],
        ),
        entry(
          "entre-seat-open-mult",
          "Extra seat cost multiplier",
          `×${SEAT_OPEN_COST_MULTIPLIER}`,
          ["SEAT_OPEN_COST_MULTIPLIER"],
          [SEAT_OPEN_COST_MULTIPLIER],
        ),
        entry(
          "entre-seat-sample",
          "Sample first extra seat cost",
          `${money(nextSeatOpenCost(1))} money`,
          ["SEAT_OPEN_BASE_COST", "SEAT_OPEN_COST_MULTIPLIER", "nextSeatOpenCost"],
          [nextSeatOpenCost(1)],
        ),
        entry(
          "entre-seat-mgmt",
          "Daily management cost per extra seat",
          `${money(SEAT_DAILY_MANAGEMENT_COST)} money`,
          ["SEAT_DAILY_MANAGEMENT_COST"],
          [SEAT_DAILY_MANAGEMENT_COST],
        ),
        entry(
          "entre-hq-move",
          "HQ move cost",
          `${money(HQ_MOVE_COST)} money`,
          ["HQ_MOVE_COST"],
          [HQ_MOVE_COST],
        ),
        entry(
          "entre-hq-nation-mult",
          "HQ nation preference multiplier",
          `×${HQ_NATION_MULT}`,
          ["HQ_NATION_MULT"],
          [HQ_NATION_MULT],
        ),
        entry(
          "entre-salary-min",
          "Minimum daily salary per person",
          `${money(MIN_EMPLOYEE_DAILY_SALARY)} money`,
          ["MIN_EMPLOYEE_DAILY_SALARY"],
          [MIN_EMPLOYEE_DAILY_SALARY],
        ),
        entry(
          "entre-salary-max",
          "Maximum daily salary per person",
          "No design cap (technical safe integer only)",
          ["MAX_EMPLOYEE_DAILY_SALARY"],
          [MAX_EMPLOYEE_DAILY_SALARY],
        ),
        entry(
          "entre-salary-default",
          "Default employee daily salary",
          `${money(DEFAULT_EMPLOYEE_DAILY_SALARY)} money`,
          ["DEFAULT_EMPLOYEE_DAILY_SALARY"],
          [DEFAULT_EMPLOYEE_DAILY_SALARY],
        ),
        entry(
          "entre-income-per-prod",
          "Income per production unit scale",
          String(COMPANY_INCOME_PER_PROD),
          ["COMPANY_INCOME_PER_PROD"],
          [COMPANY_INCOME_PER_PROD],
        ),
        entry(
          "entre-income-exponent",
          "Income production exponent",
          String(COMPANY_INCOME_PROD_EXPONENT),
          ["COMPANY_INCOME_PROD_EXPONENT"],
          [COMPANY_INCOME_PROD_EXPONENT],
        ),
        entry(
          "entre-prod-min",
          "Employee production minimum",
          String(EMPLOYEE_PROD_MIN),
          ["EMPLOYEE_PROD_MIN"],
          [EMPLOYEE_PROD_MIN],
        ),
        entry(
          "entre-prod-cap",
          "Employee production base cap",
          String(EMPLOYEE_PROD_BASE_CAP),
          ["EMPLOYEE_PROD_BASE_CAP"],
          [EMPLOYEE_PROD_BASE_CAP],
        ),
        entry(
          "entre-prod-login",
          "Production gain on login day",
          `+${EMPLOYEE_PROD_LOGIN_GAIN}`,
          ["EMPLOYEE_PROD_LOGIN_GAIN"],
          [EMPLOYEE_PROD_LOGIN_GAIN],
        ),
        entry(
          "entre-prod-miss",
          "Production loss on missed day",
          `−${EMPLOYEE_PROD_MISS_LOSS}`,
          ["EMPLOYEE_PROD_MISS_LOSS"],
          [EMPLOYEE_PROD_MISS_LOSS],
        ),
        entry(
          "entre-prod-overdrive",
          "Production overdrive gain",
          `+${EMPLOYEE_PROD_OVERDRIVE_GAIN}`,
          ["EMPLOYEE_PROD_OVERDRIVE_GAIN"],
          [EMPLOYEE_PROD_OVERDRIVE_GAIN],
        ),
        entry(
          "entre-invest-min",
          "Minimum company invest",
          `${money(MIN_COMPANY_INVEST)} money`,
          ["MIN_COMPANY_INVEST"],
          [MIN_COMPANY_INVEST],
        ),
        entry(
          "entre-neg-warn",
          "Negative cash warning days",
          String(COMPANY_NEGATIVE_WARNING_DAYS),
          ["COMPANY_NEGATIVE_WARNING_DAYS"],
          [COMPANY_NEGATIVE_WARNING_DAYS],
        ),
        entry(
          "entre-neg-close",
          "Negative cash close days",
          String(COMPANY_NEGATIVE_CLOSE_DAYS),
          ["COMPANY_NEGATIVE_CLOSE_DAYS"],
          [COMPANY_NEGATIVE_CLOSE_DAYS],
        ),
      ],
    },
    {
      id: "figa",
      title: "F.I.G.A.",
      summary:
        "One-button duel timing, scoring, champion prize, and computer opponent curve.",
      entries: [
        entry(
          "figa-unlock",
          "Store unlock",
          FIGA_PRICE === 0 ? "Free" : `${money(FIGA_PRICE)} money`,
          ["FIGA_PRICE"],
          [FIGA_PRICE],
        ),
        entry(
          "figa-champion",
          "Champion prize on first-place change",
          `${money(FIGA_CHAMPION_PRIZE)} money`,
          ["FIGA_CHAMPION_PRIZE"],
          [FIGA_CHAMPION_PRIZE],
        ),
        entry(
          "figa-leaderboard",
          "Leaderboard size",
          `Top ${FIGA_LEADERBOARD_TOP}`,
          ["FIGA_LEADERBOARD_TOP"],
          [FIGA_LEADERBOARD_TOP],
        ),
        entry(
          "figa-points",
          "Base points per fight level",
          `${FIGA_LEVEL_BASE_POINTS_PER_LEVEL} × level`,
          ["FIGA_LEVEL_BASE_POINTS_PER_LEVEL"],
          [FIGA_LEVEL_BASE_POINTS_PER_LEVEL],
        ),
        entry(
          "figa-speed-bonus-frac",
          "Max speed bonus fraction of base points",
          `${FIGA_SPEED_BONUS_MAX_FRAC_NUM}/${FIGA_SPEED_BONUS_MAX_FRAC_DEN}`,
          [
            "FIGA_SPEED_BONUS_MAX_FRAC_NUM",
            "FIGA_SPEED_BONUS_MAX_FRAC_DEN",
          ],
          [FIGA_SPEED_BONUS_MAX_FRAC_NUM, FIGA_SPEED_BONUS_MAX_FRAC_DEN],
        ),
        entry(
          "figa-speed-full",
          "Full speed bonus combat window",
          ticksToSeconds(FIGA_SPEED_BONUS_FULL_TICKS),
          ["FIGA_SPEED_BONUS_FULL_TICKS", "FIGA_TICK_HZ"],
          [FIGA_SPEED_BONUS_FULL_TICKS],
        ),
        entry(
          "figa-speed-zero",
          "Zero speed bonus combat window",
          ticksToSeconds(FIGA_SPEED_BONUS_ZERO_TICKS),
          ["FIGA_SPEED_BONUS_ZERO_TICKS", "FIGA_TICK_HZ"],
          [FIGA_SPEED_BONUS_ZERO_TICKS],
        ),
        entry(
          "figa-max-level",
          "Technical fight level cap per run",
          String(FIGA_MAX_LEVEL),
          ["FIGA_MAX_LEVEL"],
          [FIGA_MAX_LEVEL],
          "Gameplay levels are otherwise unlimited.",
        ),
        entry(
          "figa-player-hp",
          "Player maximum health",
          String(FIGA_PLAYER_MAX_HP),
          ["FIGA_PLAYER_MAX_HP"],
          [FIGA_PLAYER_MAX_HP],
        ),
        entry(
          "figa-enemy-hp",
          "Enemy base health",
          String(FIGA_ENEMY_BASE_HP),
          ["FIGA_ENEMY_BASE_HP"],
          [FIGA_ENEMY_BASE_HP],
        ),
        entry(
          "figa-enemy-growth",
          "Enemy health growth per round",
          `×${FIGA_ENEMY_HP_GROWTH_NUM}/${FIGA_ENEMY_HP_GROWTH_DEN}`,
          ["FIGA_ENEMY_HP_GROWTH_NUM", "FIGA_ENEMY_HP_GROWTH_DEN"],
          [FIGA_ENEMY_HP_GROWTH_NUM, FIGA_ENEMY_HP_GROWTH_DEN],
        ),
        entry(
          "figa-damage",
          "Damage per landed strike",
          String(FIGA_DAMAGE),
          ["FIGA_DAMAGE"],
          [FIGA_DAMAGE],
        ),
        entry(
          "figa-attack",
          "Strike window",
          ticksToSeconds(FIGA_ATTACK_TICKS),
          ["FIGA_ATTACK_TICKS", "FIGA_TICK_HZ"],
          [FIGA_ATTACK_TICKS],
        ),
        entry(
          "figa-exposed",
          "Exposed window after strike",
          ticksToSeconds(FIGA_EXPOSED_TICKS),
          ["FIGA_EXPOSED_TICKS", "FIGA_TICK_HZ"],
          [FIGA_EXPOSED_TICKS],
        ),
        entry(
          "figa-guard-break",
          "Guard breaks after blocked hits",
          String(FIGA_GUARD_BREAK_HITS),
          ["FIGA_GUARD_BREAK_HITS"],
          [FIGA_GUARD_BREAK_HITS],
        ),
        entry(
          "figa-countdown",
          "Countdown labels",
          FIGA_COUNTDOWN_LABELS.join(", "),
          ["FIGA_COUNTDOWN_LABELS"],
          [...FIGA_COUNTDOWN_LABELS],
        ),
        entry(
          "figa-ai-tau",
          "Computer difficulty log tau",
          String(FIGA_AI_LOG_TAU),
          ["FIGA_AI_LOG_TAU"],
          [FIGA_AI_LOG_TAU],
        ),
        entry(
          "figa-ai-kappa",
          "Computer difficulty log kappa",
          String(FIGA_AI_LOG_KAPPA),
          ["FIGA_AI_LOG_KAPPA"],
          [FIGA_AI_LOG_KAPPA],
        ),
        entry(
          "figa-ai-react-easy",
          "Computer reaction (easy)",
          `${ticksToSeconds(FIGA_AI_REACT_MIN_TICKS_EASY)} to ${ticksToSeconds(FIGA_AI_REACT_MAX_TICKS_EASY)}`,
          [
            "FIGA_AI_REACT_MIN_TICKS_EASY",
            "FIGA_AI_REACT_MAX_TICKS_EASY",
          ],
          [FIGA_AI_REACT_MIN_TICKS_EASY, FIGA_AI_REACT_MAX_TICKS_EASY],
        ),
        entry(
          "figa-ai-react-hard",
          "Computer reaction (hard)",
          `${ticksToSeconds(FIGA_AI_REACT_MIN_TICKS_HARD)} to ${ticksToSeconds(FIGA_AI_REACT_MAX_TICKS_HARD)}`,
          [
            "FIGA_AI_REACT_MIN_TICKS_HARD",
            "FIGA_AI_REACT_MAX_TICKS_HARD",
          ],
          [FIGA_AI_REACT_MIN_TICKS_HARD, FIGA_AI_REACT_MAX_TICKS_HARD],
        ),
        entry(
          "figa-ai-miss-easy",
          "Computer miss-opening chance (easy)",
          pct(FIGA_AI_MISS_OPENING_CHANCE_EASY),
          ["FIGA_AI_MISS_OPENING_CHANCE_EASY"],
          [FIGA_AI_MISS_OPENING_CHANCE_EASY],
        ),
        entry(
          "figa-ai-miss-hard",
          "Computer miss-opening chance (hard)",
          pct(FIGA_AI_MISS_OPENING_CHANCE_HARD),
          ["FIGA_AI_MISS_OPENING_CHANCE_HARD"],
          [FIGA_AI_MISS_OPENING_CHANCE_HARD],
        ),
      ],
    },
    {
      id: "amarket",
      title: "Amarket",
      summary:
        "Pack prices and limits, rarity weights, series prizes, store rotation, and trade fees.",
      entries: [
        entry(
          "amarket-unlock",
          "Store unlock",
          `${money(AMARKET_PRICE)} money`,
          ["AMARKET_PRICE"],
          [AMARKET_PRICE],
        ),
        entry(
          "amarket-std-pack",
          "Standard pack",
          `${money(AMARKET_STANDARD_PACK_PRICE)} money, ${AMARKET_STANDARD_PACK_CARDS} cards, daily limit ${AMARKET_STANDARD_PACK_DAILY_LIMIT}`,
          [
            "AMARKET_STANDARD_PACK_PRICE",
            "AMARKET_STANDARD_PACK_CARDS",
            "AMARKET_STANDARD_PACK_DAILY_LIMIT",
          ],
          [
            AMARKET_STANDARD_PACK_PRICE,
            AMARKET_STANDARD_PACK_CARDS,
            AMARKET_STANDARD_PACK_DAILY_LIMIT,
          ],
        ),
        entry(
          "amarket-std-weights",
          "Standard pack rarity weights",
          `common ${AMARKET_STANDARD_PACK_RARITY_WEIGHTS.common}%, uncommon ${AMARKET_STANDARD_PACK_RARITY_WEIGHTS.uncommon}%, rare ${AMARKET_STANDARD_PACK_RARITY_WEIGHTS.rare}%`,
          ["AMARKET_STANDARD_PACK_RARITY_WEIGHTS"],
          [
            AMARKET_STANDARD_PACK_RARITY_WEIGHTS.common,
            AMARKET_STANDARD_PACK_RARITY_WEIGHTS.uncommon,
            AMARKET_STANDARD_PACK_RARITY_WEIGHTS.rare,
          ],
        ),
        entry(
          "amarket-prem-pack",
          "Premium pack",
          `${money(AMARKET_PREMIUM_PACK_PRICE)} money, ${AMARKET_PREMIUM_PACK_CARDS} cards, daily limit ${AMARKET_PREMIUM_PACK_DAILY_LIMIT}`,
          [
            "AMARKET_PREMIUM_PACK_PRICE",
            "AMARKET_PREMIUM_PACK_CARDS",
            "AMARKET_PREMIUM_PACK_DAILY_LIMIT",
          ],
          [
            AMARKET_PREMIUM_PACK_PRICE,
            AMARKET_PREMIUM_PACK_CARDS,
            AMARKET_PREMIUM_PACK_DAILY_LIMIT,
          ],
        ),
        entry(
          "amarket-prem-weights",
          "Premium pack rarity weights",
          `common ${AMARKET_PREMIUM_PACK_RARITY_WEIGHTS.common}%, uncommon ${AMARKET_PREMIUM_PACK_RARITY_WEIGHTS.uncommon}%, rare ${AMARKET_PREMIUM_PACK_RARITY_WEIGHTS.rare}%`,
          ["AMARKET_PREMIUM_PACK_RARITY_WEIGHTS"],
          [
            AMARKET_PREMIUM_PACK_RARITY_WEIGHTS.common,
            AMARKET_PREMIUM_PACK_RARITY_WEIGHTS.uncommon,
            AMARKET_PREMIUM_PACK_RARITY_WEIGHTS.rare,
          ],
        ),
        entry(
          "amarket-prize-common",
          "Series prize (common)",
          `${money(AMARKET_SERIES_PRIZE_COMMON)} money`,
          ["AMARKET_SERIES_PRIZE_COMMON"],
          [AMARKET_SERIES_PRIZE_COMMON],
        ),
        entry(
          "amarket-prize-uncommon",
          "Series prize (uncommon)",
          `${money(AMARKET_SERIES_PRIZE_UNCOMMON)} money`,
          ["AMARKET_SERIES_PRIZE_UNCOMMON"],
          [AMARKET_SERIES_PRIZE_UNCOMMON],
        ),
        entry(
          "amarket-prize-rare",
          "Series prize (rare)",
          `${money(AMARKET_SERIES_PRIZE_RARE)} money`,
          ["AMARKET_SERIES_PRIZE_RARE"],
          [AMARKET_SERIES_PRIZE_RARE],
        ),
        entry(
          "amarket-login-weights",
          "Login drop rarity weights",
          `common ${AMARKET_LOGIN_RARITY_WEIGHTS.common}, uncommon ${AMARKET_LOGIN_RARITY_WEIGHTS.uncommon}, rare ${AMARKET_LOGIN_RARITY_WEIGHTS.rare}`,
          ["AMARKET_LOGIN_RARITY_WEIGHTS"],
          [
            AMARKET_LOGIN_RARITY_WEIGHTS.common,
            AMARKET_LOGIN_RARITY_WEIGHTS.uncommon,
            AMARKET_LOGIN_RARITY_WEIGHTS.rare,
          ],
        ),
        entry(
          "amarket-steal-drop",
          "Card drop chance on successful Steal",
          pct(AMARKET_STEAL_DROP_CHANCE),
          ["AMARKET_STEAL_DROP_CHANCE"],
          [AMARKET_STEAL_DROP_CHANCE],
        ),
        entry(
          "amarket-scam-drop",
          "Card drop chance on successful Scam",
          pct(AMARKET_SCAM_DROP_CHANCE),
          ["AMARKET_SCAM_DROP_CHANCE"],
          [AMARKET_SCAM_DROP_CHANCE],
        ),
        entry(
          "amarket-activity-weights",
          "Activity drop rarity weights",
          `common ${AMARKET_ACTIVITY_RARITY_WEIGHTS.common}, uncommon ${AMARKET_ACTIVITY_RARITY_WEIGHTS.uncommon}, rare ${AMARKET_ACTIVITY_RARITY_WEIGHTS.rare}`,
          ["AMARKET_ACTIVITY_RARITY_WEIGHTS"],
          [
            AMARKET_ACTIVITY_RARITY_WEIGHTS.common,
            AMARKET_ACTIVITY_RARITY_WEIGHTS.uncommon,
            AMARKET_ACTIVITY_RARITY_WEIGHTS.rare,
          ],
        ),
        entry(
          "amarket-store-rotation",
          "Store offer rotation",
          `Every ${AMARKET_STORE_ROTATION_DAYS} days, ${AMARKET_STORE_OFFER_COUNT_MIN} to ${AMARKET_STORE_OFFER_COUNT_MAX} offers`,
          [
            "AMARKET_STORE_ROTATION_DAYS",
            "AMARKET_STORE_OFFER_COUNT_MIN",
            "AMARKET_STORE_OFFER_COUNT_MAX",
          ],
          [
            AMARKET_STORE_ROTATION_DAYS,
            AMARKET_STORE_OFFER_COUNT_MIN,
            AMARKET_STORE_OFFER_COUNT_MAX,
          ],
        ),
        entry(
          "amarket-store-prices",
          "Store offer prices by rarity",
          `common ${money(AMARKET_STORE_PRICE_COMMON)}, uncommon ${money(AMARKET_STORE_PRICE_UNCOMMON)}, rare ${money(AMARKET_STORE_PRICE_RARE)}`,
          [
            "AMARKET_STORE_PRICE_COMMON",
            "AMARKET_STORE_PRICE_UNCOMMON",
            "AMARKET_STORE_PRICE_RARE",
          ],
          [
            AMARKET_STORE_PRICE_COMMON,
            AMARKET_STORE_PRICE_UNCOMMON,
            AMARKET_STORE_PRICE_RARE,
          ],
        ),
        entry(
          "amarket-suggest-window",
          "Suggested price sales window",
          `Last ${AMARKET_SUGGESTED_SALES_WINDOW} sales, floor after fewer than ${AMARKET_SUGGESTED_MIN_SALES}`,
          ["AMARKET_SUGGESTED_SALES_WINDOW", "AMARKET_SUGGESTED_MIN_SALES"],
          [AMARKET_SUGGESTED_SALES_WINDOW, AMARKET_SUGGESTED_MIN_SALES],
        ),
        entry(
          "amarket-suggest-floors",
          "Suggested price floors",
          `common ${money(AMARKET_SUGGESTED_FLOOR_COMMON)}, uncommon ${money(AMARKET_SUGGESTED_FLOOR_UNCOMMON)}, rare ${money(AMARKET_SUGGESTED_FLOOR_RARE)}`,
          [
            "AMARKET_SUGGESTED_FLOOR_COMMON",
            "AMARKET_SUGGESTED_FLOOR_UNCOMMON",
            "AMARKET_SUGGESTED_FLOOR_RARE",
          ],
          [
            AMARKET_SUGGESTED_FLOOR_COMMON,
            AMARKET_SUGGESTED_FLOOR_UNCOMMON,
            AMARKET_SUGGESTED_FLOOR_RARE,
          ],
        ),
        entry(
          "amarket-ttl",
          "Card listing and bounty lifetime",
          `${AMARKET_CARD_LISTING_TTL_DAYS} days`,
          ["AMARKET_CARD_LISTING_TTL_DAYS", "MARKET_LISTING_TTL_DAYS"],
          [AMARKET_CARD_LISTING_TTL_DAYS],
        ),
        entry(
          "amarket-fee",
          "Card trade fee each side",
          pct(BIG_BLACK_MARKET_FEE_RATE),
          ["BIG_BLACK_MARKET_FEE_RATE"],
          [BIG_BLACK_MARKET_FEE_RATE],
        ),
        entry(
          "amarket-series-count",
          "Series count",
          String(AMARKET_SERIES.length),
          ["AMARKET_SERIES"],
          [AMARKET_SERIES.length],
        ),
        ...amarketSeriesEntries,
      ],
    },
    {
      id: "workworkwork",
      title: "WorkWorkWork",
      summary:
        "NPC job salaries, partial absence pay, and Store unlock for the job board.",
      entries: [
        entry(
          "www-unlock",
          "Store unlock",
          `${money(WORKWORKWORK_PRICE)} money`,
          ["WORKWORKWORK_PRICE"],
          [WORKWORKWORK_PRICE],
        ),
        ...jobEntries,
        entry(
          "www-partial",
          "Partial salary rate after a missed day",
          pct(SALARY_PARTIAL_RATE),
          ["SALARY_PARTIAL_RATE"],
          [SALARY_PARTIAL_RATE],
        ),
        entry(
          "www-absence-cap",
          "Maximum consecutive absence partials",
          `${SALARY_ABSENCE_CAP_DAYS} days`,
          ["SALARY_ABSENCE_CAP_DAYS"],
          [SALARY_ABSENCE_CAP_DAYS],
        ),
      ],
    },
    {
      id: "world",
      title: "World",
      summary:
        "Twenty-three nations and the twenty-three seeded NPC companies seated one per nation.",
      entries: [
        entry(
          "world-nation-count",
          "Nation count",
          String(WORLD_NATION_LIST.length),
          ["WORLD_NATION_LIST"],
          [WORLD_NATION_LIST.length],
        ),
        entry(
          "world-company-count",
          "Seeded NPC company count",
          String(WORLD_NPC_COMPANY_LIST.length),
          ["WORLD_NPC_COMPANY_LIST"],
          [WORLD_NPC_COMPANY_LIST.length],
        ),
        ...nationEntries,
        ...companyEntries,
      ],
    },
    {
      id: "progression",
      title: "Progression and Interception",
      summary:
        "Dynamic Interception bumps on failed hacks, Dead Drop Donut upgrades, police lock, Gambero final reward, and related progress gates.",
      entries: [
        entry(
          "prog-intercept-formula",
          "Failed hack Interception bump formula",
          "min + (max - min) x (1 - p)",
          ["interceptionFailBump", "hackSuccessChance"],
          [],
          "p is the raw success chance from security versus power only (no job perks, shields, or hidden port). Dead Drop Donut then multiplies the bump. Counter-hack failures add none.",
        ),
        entry(
          "prog-intercept-person",
          "Failed hack Interception bump (people)",
          `${pct(INTERCEPTION_FAIL_PERSON_MIN)} to ${pct(INTERCEPTION_FAIL_PERSON_MAX)}`,
          ["INTERCEPTION_FAIL_PERSON_MIN", "INTERCEPTION_FAIL_PERSON_MAX"],
          [INTERCEPTION_FAIL_PERSON_MIN, INTERCEPTION_FAIL_PERSON_MAX],
          "Band for players and person non-player characters. Blends by raw fail chance.",
        ),
        entry(
          "prog-intercept-company",
          "Failed hack Interception bump (companies)",
          `${pct(INTERCEPTION_FAIL_COMPANY_MIN)} to ${pct(INTERCEPTION_FAIL_COMPANY_MAX)}`,
          ["INTERCEPTION_FAIL_COMPANY_MIN", "INTERCEPTION_FAIL_COMPANY_MAX"],
          [INTERCEPTION_FAIL_COMPANY_MIN, INTERCEPTION_FAIL_COMPANY_MAX],
          "Same blend formula as people. Harder targets push toward the top of the band.",
        ),
        entry(
          "prog-intercept-nation",
          "Failed hack Interception bump (nations)",
          `${pct(INTERCEPTION_FAIL_NATION_MIN)} to ${pct(INTERCEPTION_FAIL_NATION_MAX)}`,
          ["INTERCEPTION_FAIL_NATION_MIN", "INTERCEPTION_FAIL_NATION_MAX"],
          [INTERCEPTION_FAIL_NATION_MIN, INTERCEPTION_FAIL_NATION_MAX],
          "Same blend formula. Counter-hack failures add no Interception.",
        ),
        entry(
          "prog-tracking-decay",
          "Interception full decay window (base)",
          msToDays(TRACKING_DECAY_MS),
          ["TRACKING_DECAY_MS"],
          [TRACKING_DECAY_MS],
          "Lay Low shortens this window. Each level keeps 10 percent less of the base duration.",
        ),
        entry(
          "prog-tracking-after-police",
          "Interception after police raid (base)",
          pct(TRACKING_AFTER_POLICE),
          ["TRACKING_AFTER_POLICE"],
          [TRACKING_AFTER_POLICE],
          "Burner Identity multiplies this starting value. Each level keeps 10 percent less.",
        ),
        entry(
          "prog-dead-drop-price",
          "Dead Drop Donut Store unlock",
          `${money(DEAD_DROP_DONUT_PRICE)} money`,
          ["DEAD_DROP_DONUT_PRICE"],
          [DEAD_DROP_DONUT_PRICE],
          "Not preinstalled. Upgrades stay after uninstall; buying more needs the app.",
        ),
        entry(
          "prog-dead-drop-max",
          "Dead Drop Donut max level per upgrade",
          String(DEAD_DROP_DONUT_MAX_LEVEL),
          ["DEAD_DROP_DONUT_MAX_LEVEL"],
          [DEAD_DROP_DONUT_MAX_LEVEL],
        ),
        entry(
          "prog-dead-drop-reduction",
          "Dead Drop Donut keep cut per level",
          pct(DEAD_DROP_DONUT_REDUCTION_PER_LEVEL),
          ["DEAD_DROP_DONUT_REDUCTION_PER_LEVEL"],
          [DEAD_DROP_DONUT_REDUCTION_PER_LEVEL],
          "Keep factor equals 1 minus 0.10 times level. At level 5 half the effect remains.",
        ),
        entry(
          "prog-dead-drop-costs",
          "Dead Drop Donut level prices (all four lines)",
          DEAD_DROP_DONUT_LEVEL_COSTS.map((c) => money(c)).join(", "),
          ["DEAD_DROP_DONUT_LEVEL_COSTS"],
          [...DEAD_DROP_DONUT_LEVEL_COSTS],
          `${DEAD_DROP_DONUT_UPGRADE_NAMES.quiet_keys}, ${DEAD_DROP_DONUT_UPGRADE_NAMES.bot_blanket}, ${DEAD_DROP_DONUT_UPGRADE_NAMES.quick_cool}, ${DEAD_DROP_DONUT_UPGRADE_NAMES.soft_restart}.`,
        ),
        entry(
          "prog-company-level-proxy",
          "Company level proxy per data stock",
          String(COMPANY_LEVEL_PER_DATA_STOCK),
          ["COMPANY_LEVEL_PER_DATA_STOCK"],
          [COMPANY_LEVEL_PER_DATA_STOCK],
          "Fallback for seeded companies without a stored security rating. Not used in the Interception blend directly.",
        ),
        entry(
          "prog-police-base",
          "Police lock base duration",
          msToMinutes(POLICE_LOCK_BASE_MS),
          ["POLICE_LOCK_BASE_MS"],
          [POLICE_LOCK_BASE_MS],
        ),
        entry(
          "prog-police-per-data",
          "Police lock extra per 10 data confiscated",
          msToMinutes(POLICE_LOCK_PER_10_DATA_MS),
          ["POLICE_LOCK_PER_10_DATA_MS"],
          [POLICE_LOCK_PER_10_DATA_MS],
        ),
        entry(
          "prog-police-cap",
          "Police lock maximum",
          msToHours(POLICE_LOCK_CAP_MS),
          ["POLICE_LOCK_CAP_MS"],
          [POLICE_LOCK_CAP_MS],
        ),
        entry(
          "prog-gambero-final",
          "Gambero final onboarding mission reward",
          `${money(GAMBERO_FINAL_MISSION_REWARD)} money`,
          ["GAMBERO_FINAL_MISSION_REWARD"],
          [GAMBERO_FINAL_MISSION_REWARD],
        ),
      ],
    },
  ];
}

/** Flatten all entries for search / tests. */
export function flattenWikiEntries(
  sections: readonly WikiSection[] = buildGameWiki(),
): WikiEntry[] {
  return sections.flatMap((section) => section.entries);
}

/** Collect every source symbol referenced by the Wiki. */
export function wikiSourceSet(
  sections: readonly WikiSection[] = buildGameWiki(),
): Set<string> {
  const set = new Set<string>();
  for (const entryRow of flattenWikiEntries(sections)) {
    for (const source of entryRow.sources) set.add(source);
  }
  return set;
}

/** Case-insensitive filter used by the Wiki UI search box. */
export function filterWikiSections(
  query: string,
  sections: readonly WikiSection[] = buildGameWiki(),
): WikiSection[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...sections];
  return sections
    .map((section) => {
      const sectionHit =
        section.title.toLowerCase().includes(q) ||
        section.summary.toLowerCase().includes(q);
      const entries = section.entries.filter((row) => {
        const blob = [
          row.label,
          row.value,
          row.note ?? "",
          ...row.sources,
        ]
          .join(" ")
          .toLowerCase();
        return blob.includes(q);
      });
      if (sectionHit) return { ...section, entries: section.entries };
      if (entries.length === 0) return null;
      return { ...section, entries };
    })
    .filter((section): section is WikiSection => section !== null);
}
