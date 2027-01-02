/**
 * In-game Wiki catalog: player-facing rules, written in plain English.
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
  CRAWLER_DATA_YIELD_MAX_LEVEL,
  CRAWLER_DATA_YIELD_START_LEVEL,
  crawlerDataYieldUpgradeCost,
  crawlerStealQtyMaxForLevel,
  crawlerStealQtyMinForLevel,
} from "./ai-agents.js";
import { AI_RISK_EASY_MIN_CHANCE } from "./ai-risk.js";
import {
  AMARKET_CARD_LISTING_TTL_DAYS,
  AMARKET_PLAY_DROP_CHANCE,
  AMARKET_PLAY_DROP_ONE_IN,
  AMARKET_PLAY_RARITY_WEIGHTS,
  AMARKET_SERIES,
  AMARKET_SERIES_PRIZE_COMMON,
  AMARKET_SERIES_PRIZE_RARE,
  AMARKET_SERIES_PRIZE_UNCOMMON,
  AMARKET_SHOP_CARD_STOCK_PER_PLAYER,
  AMARKET_SHOP_CONNECTED_DAYS,
  AMARKET_SHOP_PRICE_COMMON,
  AMARKET_SHOP_PRICE_RARE,
  AMARKET_SHOP_PRICE_UNCOMMON,
  AMARKET_SHOP_VIRUS_PLAYERS_PER_PIECE,
  AMARKET_SHOP_VIRUS_PRICE_PER_CREATE_DAY,
  amarketShopVirusPrice,
  AMARKET_SHOP_WEEK_CARD_COUNT,
  AMARKET_SHOP_WEEK_COMPONENT_COUNT,
  AMARKET_SHOP_WEEK_VIRUS_COUNT,
  AMARKET_SHOP_CARD_BAND_WEIGHTS,
  AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS,
  AMARKET_SHOP_VIRUS_TYPE_WEIGHTS,
  AMARKET_SUGGESTED_FLOOR_COMMON,
  AMARKET_SUGGESTED_FLOOR_RARE,
  AMARKET_SUGGESTED_FLOOR_UNCOMMON,
  AMARKET_SUGGESTED_MIN_SALES,
  AMARKET_SUGGESTED_SALES_WINDOW,
} from "./amarket.js";
import {
  VANITY_SPECIAL_DAILY_ONE_IN,
  VANITY_SPECIAL_PRICE,
  VANITY_SPECIAL_STOCK,
  VANITY_SPECIALS,
  VANITY_ULTRA_CARD_CHANCE,
  VANITY_ULTRA_CARD_PRICE,
  VANITY_ULTRA_CARD_STOCK,
  VANITY_ULTRA_CARDS,
} from "./vanity.js";
import {
  SERVER_COMPONENT_DECODER_MAX_LEVEL,
  SERVER_COMPONENT_PRICES,
  SERVER_COMPONENT_STOCK_PER_PLAYER,
  SERVER_COMPONENT_UPGRADE_FROM_LEVEL,
} from "./server-components.js";
import {
  bitchContinuousDeleteHourlyFee,
  bitchDeletePerHourRange,
  bitchDeleteUpgradeCost,
} from "./bitch.js";
import {
  DISINFO_DAILY_DRIFT_PCT,
  DISINFO_DATA_SOFT_CAP,
  DISINFO_SHIFT_FLOOR_PCT,
  DISINFO_STRENGTH_MULT_MAX,
  disinfoShiftPct,
} from "./disinfo.js";
import {
  NATION_ALLY_SIMILARITY_MIN,
  NATION_ENEMY_SIMILARITY_MAX,
  NATION_FRIEND_SIMILARITY_MIN,
} from "./nation-relations.js";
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
import { formatMoney } from "./format-number.js";
import { GAMBERO_FINAL_MISSION_REWARD } from "./gambero.js";
import { FAKENEWSER_PRICE } from "./fakenewser.js";
import {
  AI_HELPER_MAX_OWNED,
  AI_HELPER_PURCHASE_MULTIPLIER,
  AI_HELPER_RUN_COST_PER_DAY,
  AI_HELPER_RUN_DAYS_MAX,
  AI_HELPER_RUN_DAYS_MIN,
  AI_HELPERS_PRICE,
  HELPER_DATA_YIELD_MAX_LEVEL,
  HELPER_DATA_YIELD_START_LEVEL,
  HELPER_PAUSE_MAX_LEVEL,
  HELPER_PAUSE_MIN_MS,
  HELPER_PAUSE_START_LEVEL,
  HELPER_PAUSE_START_MS,
  HELPER_PAUSE_STEP_MS,
  aiHelperPurchaseCost,
  helperDataYieldUpgradeCost,
  helperPauseMs,
  helperPauseUpgradeCost,
} from "./ai-helpers.js";
import {
  CASYNO_JACKPOT_ONE_IN,
  CASYNO_JACKPOT_SHARE,
  CASYNO_MAX_BET,
  CASYNO_MIN_BET,
  CASYNO_WINS,
  casynoNormalReturn,
} from "./casyno.js";
import {
  ANTIVIRUS_PRICE,
  ANTIVIRUS_SCAN_BASE_MS,
  ANTIVIRUS_SCAN_PER_VIRUS_MS,
  MAIL_PRICE,
  VIRUS_CAMOUFLAGE_COST,
  VIRUS_CAMOUFLAGE_MS,
  VIRUS_CREATE_DATA_COST,
  VIRUS_CREATE_MS,
  VIRUS_HACK_DURATION_MULT,
  VIRUS_HACK_SUCCESS_DELTA_PP,
  VIRUS_MONEY_STEAL_FRACTION,
  VIRUS_PRICE,
  VIRUS_SIPHON_INTERVAL_MS,
  VIRUS_STEAL_LOOT_KEEP,
  VIRUS_TYPE_IDS,
  VIRUS_TYPE_NAMES,
} from "./virus.js";
import {
  BLOCK_SERVICES_COST,
  BLOCK_SERVICES_EFFECT_MS,
  BLOCK_SERVICES_INCOME_REDUCTION_PCT,
  COUNTER_HACK_COOLDOWN_MS,
  COUNTER_HACK_DURATION_ADD,
  COUNTER_HACK_EFFECT_MS,
  COUNTER_HACK_JOB_MS,
  COUNTER_HACK_MAX_ACTIVE,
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
  NEWBIE_PROTECTION_DAYS,
  NEWBIE_SERVER_LEVEL_EXIT,
  NEW_PLAYER_SCAM_DAILY_LIMIT_FRACTION,
  NEW_PLAYER_SCAM_LIMIT_DAYS,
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
  STEAL_LOOT_BASE_COST,
  STEAL_LOOT_COST_MULT,
  STEAL_LOOT_MAX_LEVEL,
  STEAL_QTY_MAX,
  STEAL_QTY_MIN,
  STEAL_TIME_MULT,
  hackSuccessChance,
  scamPctFromPackets,
  stealQtyMaxForLevel,
  stealQtyMinForLevel,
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
  COMPANY_CHAT_HISTORY_LIMIT,
  COMPANY_CHAT_MESSAGE_MAX,
} from "./company-chat.js";
import {
  SYNDICATE_CHAT_HISTORY_BASE,
  SYNDICATE_CHAT_HISTORY_PER_QUIET_LEVEL,
  SYNDICATE_COORDINATOR_PRICE,
  SYNDICATE_CREATE_COST,
  SYNDICATE_DISCOUNT_CAP,
  SYNDICATE_GROUP_ATTACK_PREP_MS,
  SYNDICATE_GROUP_ATTACK_SLOTS_COMPANY,
  SYNDICATE_GROUP_ATTACK_SLOTS_NATION,
  SYNDICATE_GROUP_STEAL_QTY_MAX,
  SYNDICATE_GROUP_STEAL_QTY_MIN,
  SYNDICATE_LEAVE_COOLDOWN_MS,
  SYNDICATE_MAX_CONCURRENT_GROUP_ATTACKS,
  SYNDICATE_MAX_MEMBERS,
  SYNDICATE_UPGRADE_COMBAT_BASE_COST,
  SYNDICATE_UPGRADE_COSMETIC_BASE_COST,
  SYNDICATE_UPGRADE_COST_MULT,
  SYNDICATE_UPGRADE_MAX_LEVEL,
} from "./syndicate.js";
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
import {
  MARKET_LISTING_MIN_PRICE,
  MARKET_LISTING_TTL_DAYS,
} from "./market.js";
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
  STOCK_NET_EMA_ALPHA,
  STOCK_MAX_TRADE_QTY,
  STOCK_PRICE_FLOOR,
  STOCK_TRADE_IMPACT_SCALE,
  stockIpoBankShares,
  stockIpoFounderShares,
} from "./stock-and-tonic.js";
import {
  AI_AGENTS_PRICE,
  BIG_BLACK_MARKET_FEE_RATE,
  BIG_BLACK_MARKET_PRICE,
  BITCH_CONTINUOUS_DELETE_DURATION_MAX_HOURS,
  BITCH_CONTINUOUS_DELETE_DURATION_MIN_HOURS,
  BITCH_CONTINUOUS_DELETE_HOURLY_FEE,
  BITCH_CONTINUOUS_DELETE_HOURLY_FEE_MULT,
  BITCH_DELETE_UPGRADE_BASE_COST,
  BITCH_DELETE_UPGRADE_COST_MULT,
  BITCH_DELETE_UPGRADE_MAX_LEVEL,
  BITCH_PRICE,
  ENTREPENIOUR_PRICE,
  FIGA_PRICE,
  MISSIONS_STORE_PRICE,
  STORE_CATALOG_LIST,
  WORKWORKWORK_PRICE,
} from "./store.js";
import {
  MISSIONS_DAILY_REWARD_DIVISOR,
  MISSIONS_TRADE_DATA_MIN,
  MISSIONS_SLIGHTLY_ABOVE_MAX_CHANCE,
  MISSIONS_SLIGHTLY_ABOVE_MIN_CHANCE,
  MISSIONS_STRONG_MAX_CHANCE,
  MISSIONS_STRONG_MIN_CHANCE,
  MISSIONS_WEEKLY_MULTI_COUNT,
  MISSIONS_WEEKLY_REWARD_DENOMINATOR,
  MISSIONS_WEEKLY_REWARD_NUMERATOR,
  MISSIONS_WEEKLY_BONUS_PACK,
  missionsPackCards,
  missionsPackLabel,
  MISSIONS_DAILY_BONUS_PACK,
  MISSIONS_WEEKLY_COUNT,
  MISSIONS_DAILY_COUNT,
} from "./missions.js";
import {
  HQ_NATION_MULT,
  NPC_COMPANY_LABELS,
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

export interface WikiTable {
  id: string;
  caption: string;
  headers: readonly string[];
  rows: readonly (readonly string[])[];
}

export interface WikiSection {
  id: string;
  title: string;
  /** Short label for the topic filter chips */
  chip: string;
  summary: string;
  /** Plain explanation of what to do and what happens */
  guide: readonly string[];
  /** A few tables for prices, lists, and other numbers that read better in columns */
  tables?: readonly WikiTable[];
  entries: WikiEntry[];
}

function money(n: number): string {
  return formatMoney(n);
}

function pct(fraction: number, digits = 0): string {
  const p = fraction * 100;
  return `${p.toFixed(digits)} percent`;
}

function msToMinutes(ms: number): string {
  const minutes = ms / 60_000;
  return minutes === 1 ? "1 minute" : `${minutes} minutes`;
}

function msToHours(ms: number): string {
  const hours = ms / 3_600_000;
  return hours === 1 ? "1 hour" : `${hours} hours`;
}

function msToDays(ms: number): string {
  const days = ms / 86_400_000;
  return days === 1 ? "1 day" : `${days} days`;
}

function ticksToSeconds(ticks: number): string {
  return `${(ticks / FIGA_TICK_HZ).toFixed(2)} seconds`;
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

function table(
  id: string,
  caption: string,
  headers: readonly string[],
  rows: readonly (readonly string[])[],
): WikiTable {
  return { id, caption, headers, rows };
}

function jobPerkNote(jobId: string, perkDeferred: boolean): string {
  if (jobId === "software_engineer") {
    return `Your hacks take ${pct(1 - SOFTWARE_ENGINEER_TIME_FACTOR)} less time.`;
  }
  if (jobId === "network_technician") {
    return `Your hacks get ${pct(NETWORK_TECH_SUCCESS_BONUS)} more chance to succeed.`;
  }
  if (jobId === "accountant") {
    return `Many in-game purchases cost ${pct(ACCOUNTANT_PURCHASE_DISCOUNT)} less.`;
  }
  if (perkDeferred) {
    return "This extra help is not in the game yet. You still get the daily pay.";
  }
  return "";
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
  "ACCOUNTANT_PURCHASE_DISCOUNT",
  "STEAL_QTY_MIN",
  "STEAL_QTY_MAX",
  "STEAL_LOOT_MAX_LEVEL",
  "STEAL_LOOT_BASE_COST",
  "STEAL_LOOT_COST_MULT",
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
  "MARKET_LISTING_MIN_PRICE",
  "BITCH_CONTINUOUS_DELETE_HOURLY_FEE",
  "BITCH_DELETE_UPGRADE_BASE_COST",
  "AI_AGENT_MAX_OWNED",
  "AI_AGENT_BASE_COST",
  "AI_AGENT_RUN_COST_DAY1",
  "CRAWLER_DATA_YIELD_START_LEVEL",
  "CRAWLER_DATA_YIELD_MAX_LEVEL",
  "crawlerDataYieldUpgradeCost",
  "crawlerStealQtyMinForLevel",
  "crawlerStealQtyMaxForLevel",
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
  "AMARKET_SHOP_CONNECTED_DAYS",
  "AMARKET_SHOP_PRICE_COMMON",
  "AMARKET_SHOP_PRICE_UNCOMMON",
  "AMARKET_SHOP_PRICE_RARE",
  "AMARKET_SHOP_CARD_STOCK_PER_PLAYER",
  "AMARKET_SHOP_VIRUS_PRICE_PER_CREATE_DAY",
  "AMARKET_SHOP_VIRUS_PLAYERS_PER_PIECE",
  "AMARKET_SHOP_WEEK_CARD_COUNT",
  "AMARKET_SHOP_WEEK_COMPONENT_COUNT",
  "AMARKET_SHOP_WEEK_VIRUS_COUNT",
  "AMARKET_SHOP_CARD_BAND_WEIGHTS",
  "AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS",
  "AMARKET_SHOP_VIRUS_TYPE_WEIGHTS",
  "SERVER_COMPONENT_STOCK_PER_PLAYER",
  "SERVER_COMPONENT_PRICES",
  "SERVER_COMPONENT_UPGRADE_FROM_LEVEL",
  "AMARKET_PLAY_DROP_CHANCE",
  "AMARKET_PLAY_DROP_ONE_IN",
  "JOB_LIST",
  "SALARY_PARTIAL_RATE",
  "WORLD_NATION_LIST",
  "WORLD_NPC_COMPANY_LIST",
  "FIRST_SERVER_COST",
  "AXIS_UPGRADE_BASE_COST",
  "AXIS_UPGRADE_COST_MULT",
  "SPEED_UPGRADE_COST_MULT",
  "MEMORY_CAP_FIRST_SERVER",
  "NEWBIE_PROTECTION_DAYS",
  "NEWBIE_SERVER_LEVEL_EXIT",
  "NEW_PLAYER_SCAM_LIMIT_DAYS",
  "NEW_PLAYER_SCAM_DAILY_LIMIT_FRACTION",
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
  "SYNDICATE_COORDINATOR_PRICE",
  "SYNDICATE_CREATE_COST",
  "SYNDICATE_MAX_MEMBERS",
  "SYNDICATE_GROUP_ATTACK_SLOTS_COMPANY",
  "SYNDICATE_GROUP_ATTACK_SLOTS_NATION",
  "SYNDICATE_GROUP_STEAL_QTY_MIN",
  "SYNDICATE_GROUP_STEAL_QTY_MAX",
  "SYNDICATE_DISCOUNT_CAP",
  "GAMBERO_FINAL_MISSION_REWARD",
  "MISSIONS_STORE_PRICE",
  "MISSIONS_DAILY_REWARD_DIVISOR",
  "MISSIONS_TRADE_DATA_MIN",
  "MISSIONS_WEEKLY_REWARD_NUMERATOR",
  "MISSIONS_WEEKLY_REWARD_DENOMINATOR",
  "MISSIONS_SLIGHTLY_ABOVE_MIN_CHANCE",
  "MISSIONS_SLIGHTLY_ABOVE_MAX_CHANCE",
  "MISSIONS_STRONG_MIN_CHANCE",
  "MISSIONS_STRONG_MAX_CHANCE",
  "MISSIONS_WEEKLY_MULTI_COUNT",
  "MISSIONS_DAILY_COUNT",
  "MISSIONS_WEEKLY_COUNT",
  "MISSIONS_DAILY_BONUS_PACK",
  "MISSIONS_WEEKLY_BONUS_PACK",
  "MAIL_PRICE",
  "VIRUS_PRICE",
  "ANTIVIRUS_PRICE",
  "FAKENEWSER_PRICE",
  "AI_HELPERS_PRICE",
  "CASYNO_PRICE",
  "CASYNO_MIN_BET",
  "CASYNO_MAX_BET",
  "CASYNO_JACKPOT_ONE_IN",
  "CASYNO_JACKPOT_SHARE",
  "VIRUS_CREATE_DATA_COST",
  "VIRUS_CAMOUFLAGE_COST",
  "VIRUS_CAMOUFLAGE_MS",
  "VIRUS_MONEY_STEAL_FRACTION",
  "VIRUS_HACK_DURATION_MULT",
  "VIRUS_HACK_SUCCESS_DELTA_PP",
  "VIRUS_STEAL_LOOT_KEEP",
  "VIRUS_SIPHON_INTERVAL_MS",
  "ANTIVIRUS_SCAN_BASE_MS",
  "ANTIVIRUS_SCAN_PER_VIRUS_MS",
  "HQ_NATION_MULT",
  "NATION_DAILY_FROM_COMPANY_PROD_FRAC",
  "DISINFO_DATA_SOFT_CAP",
  "HARDENED_RACK_NPC_SEC",
  "DUNA_THE_DOG_NPC_SEC",
  "FIGA_LEADERBOARD_TOP",
  "VANITY_SPECIALS",
  "VANITY_SPECIAL_DAILY_ONE_IN",
  "VANITY_SPECIAL_STOCK",
  "VANITY_SPECIAL_PRICE",
  "VANITY_ULTRA_CARDS",
  "VANITY_ULTRA_CARD_CHANCE",
  "VANITY_ULTRA_CARD_STOCK",
  "VANITY_ULTRA_CARD_PRICE",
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
  "ai-helpers",
  "stock-and-tonic",
  "entrepeniour",
  "figa",
  "casyno",
  "collectible-cards",
  "userfaces",
  "workworkwork",
  "world",
  "syndicate",
  "progression",
  "virus-mail",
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
    deaddropdonut: "DEAD_DROP_DONUT_PRICE",
    syndicatecoordinator: "SYNDICATE_COORDINATOR_PRICE",
    missions: "MISSIONS_STORE_PRICE",
    mail: "MAIL_PRICE",
    virus: "VIRUS_PRICE",
    antivirus: "ANTIVIRUS_PRICE",
    fakenewser: "FAKENEWSER_PRICE",
    aihelpers: "AI_HELPERS_PRICE",
    casyno: "CASYNO_PRICE",
    amarket: "AMARKET_PRICE",
  };
  const storeNotes: Record<string, string> = {
    moneybank:
      "This is where you see your money and every payment. Download it from the Store. It is not already on the home screen.",
    workworkwork:
      "Pick a job and get paid every day. Gambero can open this app for free during the tutorial.",
    h4ck: "Steal data, scam for money, spy, and do other hacks on people, companies, and nations. Nation Disinformation, Block Services, and Electoral Interference live in FakeNewser. Gambero can open this app for free during the tutorial.",
    serverhub:
      "Buy a server, grow Disk space, and make hacks faster and stronger. Gambero can open this app for free during the tutorial.",
    bitch: "See who holds copies of your data, then delete those copies.",
    aiagents:
      "Crawlers that steal data while you do other things.",
    bigblackmarket:
      "The market for data, collectible cards, packs, server parts, and ready viruses. Your inventory lives here too. Gambero can open this app for free during the tutorial.",
    amarket:
      `A free daily shop for cards, server parts, viruses, and rare special objects. Each game day it sells ${AMARKET_SHOP_WEEK_CARD_COUNT} cards, ${AMARKET_SHOP_WEEK_COMPONENT_COUNT} parts, and ${AMARKET_SHOP_WEEK_VIRUS_COUNT} virus types. Stock is shared. First buyer takes the piece. If you paid the old price, that money is not given back.`,
    entrepeniour: "Start your own company and look after your team.",
    globalnews23:
      "Read about the nations, what people like, and which nations are allies, friends, or enemies. Download it from the Store.",
    figa: "A one button fight. Guard when you wait. Strike when the other fighter is open. Download it from the Store.",
    stockandtonic:
      "Buy and sell shares in player companies and in world companies.",
    deaddropdonut:
      "Buy upgrades that make failed hacks raise Interception less.",
    syndicatecoordinator:
      "Make or join a hacker crew. Share a vault, attack together, and chat.",
    missions:
      "Daily and weekly jobs after the tutorial. Gambero opens this app at the end of the tutorial.",
    mail: "Write to other players. You can send money, data, cards, packs, server parts, or a virus.",
    virus: "Make a virus, wait while it builds, and camouflage it if you want.",
    antivirus: "Scan your system for viruses and remove the ones you pick.",
    fakenewser:
      "Run nation Disinformation, Block Services, and Electoral Interference. Download it from the Store.",
    aihelpers:
      "Helpers that repeat one chosen hack on one chosen target. Download it from the Store.",
    casyno:
      "A slot machine with one jackpot shared by all players. You can download it after the tutorial.",
  };
  const storeEntries: WikiEntry[] = STORE_CATALOG_LIST.map((listing) =>
    entry(
      `store-${listing.id}`,
      listing.name,
      listing.free ? "Free" : `${money(listing.price)} money`,
      [storeSourceById[listing.id] ?? "STORE_CATALOG"],
      [listing.price],
      storeNotes[listing.id] ?? listing.blurb,
    ),
  );

  storeEntries.push(
    entry(
      "store-accountant-discount",
      "Accountant job discount",
      pct(ACCOUNTANT_PURCHASE_DISCOUNT),
      ["ACCOUNTANT_PURCHASE_DISCOUNT"],
      [ACCOUNTANT_PURCHASE_DISCOUNT],
      "If you work as Accountant, many Store unlocks and other purchases cost a little less.",
    ),
  );

  const bandWords: Record<(typeof SECURITY_BAND_IDS)[number], string> = {
    soft: "soft",
    easy: "easy",
    mid: "medium",
    hard: "hard",
    elite: "elite",
  };

  const securityBandEntries: WikiEntry[] = SECURITY_BAND_IDS.flatMap((band) => [
    entry(
      `defense-npc-band-${band}`,
      `${bandWords[band]} people`,
      `Security level ${NPC_SECURITY_BANDS[band].minSec} to ${NPC_SECURITY_BANDS[band].maxSec}`,
      ["NPC_SECURITY_BANDS"],
      [
        NPC_SECURITY_BANDS[band].minSec,
        NPC_SECURITY_BANDS[band].maxSec,
        band,
      ],
      "A higher security level makes the hack harder and slower.",
    ),
    entry(
      `defense-company-band-${band}`,
      `${bandWords[band]} companies`,
      `Security level ${COMPANY_SECURITY_BANDS[band].minSec} to ${COMPANY_SECURITY_BANDS[band].maxSec}`,
      ["COMPANY_SECURITY_BANDS"],
      [
        COMPANY_SECURITY_BANDS[band].minSec,
        COMPANY_SECURITY_BANDS[band].maxSec,
        band,
      ],
      "Company security level is 100 plus how much the workers produce.",
    ),
  ]);

  const jobEntries: WikiEntry[] = JOB_LIST.map((job) =>
    entry(
      `www-job-${job.id}`,
      job.name,
      `${money(job.dailySalary)} money each day`,
      ["JOB_LIST"],
      [job.dailySalary, job.id],
      jobPerkNote(job.id, job.perkDeferred),
    ),
  );

  const nationEntries: WikiEntry[] = WORLD_NATION_LIST.map((nation) =>
    entry(
      `world-nation-${nation.id}`,
      nation.name,
      `${nation.size} nation, ${nation.hackDifficulty} to hack`,
      ["WORLD_NATION_LIST"],
      [
        nation.id,
        nation.name,
        nationSizeDataStock(nation.size),
        nationSizeMoney(nation.size),
      ],
      `Alliance follows live product tastes. At the start this nation holds ${nationSizeDataStock(nation.size)} data and ${money(nationSizeMoney(nation.size))} money.`,
    ),
  );

  const companyEntries: WikiEntry[] = WORLD_NPC_COMPANY_LIST.map((row) =>
    entry(
      `world-company-${row.companyId}`,
      row.companyLabel,
      `Sits in ${row.nationName}`,
      ["WORLD_NPC_COMPANY_LIST", "NPC_COMPANY_LABELS"],
      [row.companyId, row.companyLabel, row.nationId],
      "This is a world company, not a company started by a player.",
    ),
  );

  const seatedCompanyIds = new Set(
    WORLD_NPC_COMPANY_LIST.map((row) => row.companyId),
  );
  const extraCompanyEntries: WikiEntry[] = Object.entries(NPC_COMPANY_LABELS)
    .filter(([companyId]) => !seatedCompanyIds.has(companyId))
    .map(([companyId, label]) =>
      entry(
        `world-company-${companyId}`,
        label,
        "World company with no nation seat",
        ["NPC_COMPANY_LABELS"],
        [companyId, label],
        "You can still hack this company and buy its shares on Stock&Tonic.",
      ),
    );

  const worldCompanyCount =
    WORLD_NPC_COMPANY_LIST.length + extraCompanyEntries.length;

  const amarketSeriesEntries: WikiEntry[] = AMARKET_SERIES.map((series) =>
    entry(
      `amarket-series-${series.id}`,
      series.name,
      `${series.rarity}, ${series.cards.length} cards`,
      ["AMARKET_SERIES"],
      [series.id, series.rarity, series.cards.length],
      "Collect every card in this set to get the set prize.",
    ),
  );

  const storeTable = table(
    "store-apps",
    "Apps you can get from the Store",
    ["App", "Price", "What it is for"],
    STORE_CATALOG_LIST.map((listing) => [
      listing.name,
      listing.free ? "Free" : `${money(listing.price)} money`,
      listing.blurb,
    ]),
  );

  const securityBandTable = table(
    "defense-bands",
    "Security bands for people and companies",
    ["Band", "People", "Companies"],
    SECURITY_BAND_IDS.map((band) => [
      bandWords[band],
      `${NPC_SECURITY_BANDS[band].minSec} to ${NPC_SECURITY_BANDS[band].maxSec}`,
      `${COMPANY_SECURITY_BANDS[band].minSec} to ${COMPANY_SECURITY_BANDS[band].maxSec}`,
    ]),
  );

  const jobTable = table(
    "www-jobs",
    "Game jobs and daily pay",
    ["Job", "Pay each day", "Extra help"],
    JOB_LIST.map((job) => [
      job.name,
      `${money(job.dailySalary)} money`,
      jobPerkNote(job.id, job.perkDeferred) || "The daily pay is the whole job.",
    ]),
  );

  const bitchLevelTable = table(
    "bitch-levels",
    "B.I.T.C.H. continuous delete levels",
    ["Level", "Data each hour", "Money each hour", "Upgrade price"],
    Array.from({ length: BITCH_DELETE_UPGRADE_MAX_LEVEL + 1 }, (_, level) => {
      const range = bitchDeletePerHourRange(level);
      return [
        String(level),
        `${range.min} to ${range.max}`,
        money(bitchContinuousDeleteHourlyFee(level)),
        level === 0 ? "None" : money(bitchDeleteUpgradeCost(level)),
      ];
    }),
  );

  const nationTable = table(
    "world-nations",
    "Nations in the starting world",
    ["Nation", "Size", "Hack", "Starting data", "Starting money"],
    WORLD_NATION_LIST.map((nation) => [
      nation.name,
      nation.size,
      nation.hackDifficulty,
      String(nationSizeDataStock(nation.size)),
      money(nationSizeMoney(nation.size)),
    ]),
  );

  const companyTable = table(
    "world-companies",
    "World companies",
    ["Company", "Where it sits"],
    [
      ...WORLD_NPC_COMPANY_LIST.map((row) => [
        row.companyLabel,
        row.nationName,
      ]),
      ...extraCompanyEntries.map((row) => [row.label, "No nation seat"]),
    ],
  );

  const casynoWinTable = table(
    "casyno-wins",
    "Casyno wins and how often they land",
    ["Three matching symbols", "Paid back", "On average"],
    [
      ...CASYNO_WINS.map((win) => [
        win.symbol === "cherry" ? "cherries" : `${win.symbol}s`,
        `${money(win.multiplier)} times the bet`,
        `1 spin in ${money(win.oneIn)}`,
      ]),
      [
        "crowns",
        "The whole jackpot",
        `1 spin in ${money(CASYNO_JACKPOT_ONE_IN)}`,
      ],
    ],
  );

  const amarketPriceTable = table(
    "amarket-prices",
    "Amarket prices on a game day",
    ["Item", "Price"],
    [
      ["Common card", `${money(AMARKET_SHOP_PRICE_COMMON)} money`],
      ["Uncommon card", `${money(AMARKET_SHOP_PRICE_UNCOMMON)} money`],
      ["Rare card", `${money(AMARKET_SHOP_PRICE_RARE)} money`],
      [
        "Ultra rare card, when one appears",
        `${money(VANITY_ULTRA_CARD_PRICE)} money`,
      ],
      ["Server part level 1", `${money(SERVER_COMPONENT_PRICES[1]!)} money`],
      ["Server part level 2", `${money(SERVER_COMPONENT_PRICES[2]!)} money`],
      ["Server part level 3", `${money(SERVER_COMPONENT_PRICES[3]!)} money`],
      ["Server part level 4", `${money(SERVER_COMPONENT_PRICES[4]!)} money`],
      ["Server part level 5", `${money(SERVER_COMPONENT_PRICES[5]!)} money`],
      ...VIRUS_TYPE_IDS.map((id) => [
        VIRUS_TYPE_NAMES[id],
        `${money(amarketShopVirusPrice(id))} money`,
      ]),
      [
        "Special object, when one appears",
        `${money(VANITY_SPECIAL_PRICE)} money`,
      ],
    ],
  );

  const seriesTable = table(
    "amarket-sets",
    "Card sets and set prizes",
    ["Set", "Rarity", "Cards", "Prize"],
    AMARKET_SERIES.map((seriesRow) => [
      seriesRow.name,
      seriesRow.rarity,
      String(seriesRow.cards.length),
      `${money(
        seriesRow.rarity === "common"
          ? AMARKET_SERIES_PRIZE_COMMON
          : seriesRow.rarity === "uncommon"
            ? AMARKET_SERIES_PRIZE_UNCOMMON
            : AMARKET_SERIES_PRIZE_RARE,
      )} money`,
    ]),
  );

  return [
    {
      id: "store",
      title: "Store",
      chip: "Store",
      summary:
        "The Store is the shop for apps. Some apps cost nothing, and you still download them.",
      guide: [
        "Open the Store from the home screen when you want a new app. Tap the app, read what it does, then tap Get. A free app still needs that tap. It will not appear on the home screen by itself, except the apps Gambero already gives you during the tutorial.",
        "UserFaces is already on the home screen, so you can pick a public name and talk to other players from the start. Admin is only for administrators, so you will not find it in the Store.",
        "Amarket is free. It is a daily shop for cards, server parts, viruses, and rare special objects. If you once paid the old Amarket price, that money is not given back.",
        `If you work as Accountant, many Store unlocks and other purchases cost ${pct(ACCOUNTANT_PURCHASE_DISCOUNT)} less. The table lists every app you can get from the Store.`,
      ],
      tables: [storeTable],
      entries: storeEntries,
    },
    {
      id: "serverhub",
      title: "ServerHub",
      chip: "ServerHub",
      summary:
        "ServerHub is your computer. It holds data, makes hacks stronger, and can copy data so police cannot take that copy.",
      guide: [
        `Without a server you can hold only ${MEMORY_CAP_NO_SERVER} data, and your hack power stays at ${NO_SERVER_AXIS_STAT}. If Disk is full, you cannot steal more until you sell or delete some.`,
        `The first server costs ${money(FIRST_SERVER_COST)} money. After that, Disk on the first server holds ${money(MEMORY_CAP_FIRST_SERVER)} data. Each Disk level then multiplies that space by ${MEMORY_CAP_PER_LEVEL}, and each Disk upgrade costs ${MEMORY_COST_MULT} times the last one.`,
        "CPU is hack power. Bandwidth is hack speed. Firewall is your defense. Data Yield is how much data a steal you start yourself brings home. With a server, CPU, Bandwidth, and Firewall start at 10 and grow as you raise them.",
        `The first CPU, Bandwidth, or Firewall upgrade costs ${money(axisUpgradeCost(0, "power"))} money. Later CPU and Firewall upgrades cost ${AXIS_UPGRADE_COST_MULT} times the last one. Later Bandwidth upgrades cost ${SPEED_UPGRADE_COST_MULT} times the last one.`,
        `A Backup copies data so police cannot take that copy. A later Backup costs ${money(BACKUP_COST)} money. Gambero gives you the first Backup for free. At midnight the server asks for a daily fee that starts at ${SERVER_UPKEEP_BASE} money and grows as CPU, Bandwidth, and Firewall grow. Keep some money ready.`,
        `Raising any ServerHub upgrade to level ${NEWBIE_SERVER_LEVEL_EXIT} ends your new player shield for good. From level ${SERVER_COMPONENT_UPGRADE_FROM_LEVEL}, each upgrade also uses one matching server part from BigBlackMarket inventory. Disk uses a Hard Disk. CPU uses a Processor. Bandwidth uses a Network Card. Firewall uses a Firewall Module. Data Yield uses a Decoder. Levels 10 to 14 need part level 1, 15 to 19 need level 2, 20 to 24 need level 3, 25 to 29 need level 4, and 30 or higher need level 5. Data Yield stops at 20, so a Decoder only goes to level ${SERVER_COMPONENT_DECODER_MAX_LEVEL}.`,
      ],
      tables: [
        table(
          "serverhub-axes",
          "What each ServerHub upgrade does",
          ["Upgrade", "What it changes"],
          [
            ["Disk", "How much data you can hold"],
            ["CPU", "Hack power, so hacks succeed more often"],
            ["Bandwidth", "Hack speed, so the same target finishes sooner"],
            ["Firewall", "Your defense when someone hacks you"],
            ["Data Yield", "How much data one of your own steals brings"],
          ],
        ),
      ],
      entries: [
        entry(
          "serverhub-first-server",
          "First server",
          `${money(FIRST_SERVER_COST)} money`,
          ["FIRST_SERVER_COST"],
          [FIRST_SERVER_COST],
          "Pay this once to turn the server on.",
        ),
        entry(
          "serverhub-disk-no-server",
          "Disk space with no server",
          `${MEMORY_CAP_NO_SERVER} data`,
          ["MEMORY_CAP_NO_SERVER"],
          [MEMORY_CAP_NO_SERVER],
          "If Disk is full, you cannot steal more data until you sell or delete some.",
        ),
        entry(
          "serverhub-disk-first",
          "Disk space with the first server",
          `${money(MEMORY_CAP_FIRST_SERVER)} data`,
          ["MEMORY_CAP_FIRST_SERVER"],
          [MEMORY_CAP_FIRST_SERVER],
        ),
        entry(
          "serverhub-disk-per-level",
          "Each Disk level multiplies space by",
          `${MEMORY_CAP_PER_LEVEL} times`,
          ["MEMORY_CAP_PER_LEVEL"],
          [MEMORY_CAP_PER_LEVEL],
        ),
        entry(
          "serverhub-disk-cost-mult",
          "Each Disk upgrade costs this many times the last one",
          `${MEMORY_COST_MULT} times`,
          ["MEMORY_COST_MULT"],
          [MEMORY_COST_MULT],
        ),
        entry(
          "serverhub-axis-base",
          "CPU, Bandwidth, and Firewall with a server",
          String(SERVER_AXIS_BASE),
          ["SERVER_AXIS_BASE"],
          [SERVER_AXIS_BASE],
          "This is the starting value after you buy a server.",
        ),
        entry(
          "serverhub-axis-growth",
          "Each CPU, Bandwidth, or Firewall level grows the value by",
          `${SERVER_AXIS_GROWTH} times`,
          ["SERVER_AXIS_GROWTH"],
          [SERVER_AXIS_GROWTH],
        ),
        entry(
          "serverhub-no-server-axis",
          "CPU, Bandwidth, and Firewall with no server",
          String(NO_SERVER_AXIS_STAT),
          ["NO_SERVER_AXIS_STAT"],
          [NO_SERVER_AXIS_STAT],
        ),
        entry(
          "serverhub-part-from-level",
          "Server parts are needed from upgrade level",
          String(SERVER_COMPONENT_UPGRADE_FROM_LEVEL),
          ["SERVER_COMPONENT_UPGRADE_FROM_LEVEL"],
          [SERVER_COMPONENT_UPGRADE_FROM_LEVEL],
          "Each later upgrade also uses one matching part from BigBlackMarket inventory.",
        ),
        entry(
          "serverhub-upgrade-base",
          "First CPU, Bandwidth, or Firewall upgrade",
          `${money(axisUpgradeCost(0, "power"))} money`,
          ["AXIS_UPGRADE_BASE_COST", "axisUpgradeCost"],
          [AXIS_UPGRADE_BASE_COST, axisUpgradeCost(0, "power")],
        ),
        entry(
          "serverhub-cpu-firewall-mult",
          "Each later CPU or Firewall upgrade costs",
          `${AXIS_UPGRADE_COST_MULT} times the last one`,
          ["AXIS_UPGRADE_COST_MULT"],
          [AXIS_UPGRADE_COST_MULT],
        ),
        entry(
          "serverhub-bandwidth-mult",
          "Each later Bandwidth upgrade costs",
          `${SPEED_UPGRADE_COST_MULT} times the last one`,
          ["SPEED_UPGRADE_COST_MULT"],
          [SPEED_UPGRADE_COST_MULT],
        ),
        entry(
          "serverhub-sample-cpu0",
          "Example: first CPU upgrade",
          `${money(axisUpgradeCost(0, "power"))} money`,
          ["AXIS_UPGRADE_BASE_COST", "axisUpgradeCost"],
          [AXIS_UPGRADE_BASE_COST, axisUpgradeCost(0, "power")],
        ),
        entry(
          "serverhub-backup",
          "Backup",
          `${money(BACKUP_COST)} money. The first Backup is free from Gambero.`,
          ["BACKUP_COST"],
          [BACKUP_COST],
          "A Backup copies data so police cannot take that copy.",
        ),
        entry(
          "serverhub-upkeep-base",
          "Daily server fee starts at",
          `${SERVER_UPKEEP_BASE} money`,
          ["SERVER_UPKEEP_BASE"],
          [SERVER_UPKEEP_BASE],
          "The game takes this at midnight. The fee grows as CPU, Bandwidth, and Firewall grow.",
        ),
        entry(
          "serverhub-upkeep-growth",
          "Daily fee growth",
          `${SERVER_UPKEEP_GROWTH} times`,
          ["SERVER_UPKEEP_GROWTH"],
          [SERVER_UPKEEP_GROWTH],
        ),
      ],
    },
    {
      id: "hack",
      title: "H4CK",
      chip: "H4CK",
      summary:
        "H4CK is where you pick a person, a company, or a nation, then pick a job. You wait until the job ends, then you see if it worked.",
      guide: [
        "First pick who you want to hit. Then pick the job. Steal copies data. Scam uses data you already hold on that target to take money. Spy shows hidden facts about a person, costs no money, and uses no data. Hidden Port, if it works, makes later hacks on that same target easier and faster for a while. Sabotage works only on companies and also needs data from that company. Counter-hack is free: use it on yourself, your company, or another player.",
        `Disinformation, Block Services, and Electoral Interference run from FakeNewser, not from H4CK. They share the same slots as your manual hacks. With no Parallel Threads upgrade you can run ${PARALLEL_THREADS_BASE_SLOTS} manual hack at a time. The first Parallel Threads upgrade costs ${money(PARALLEL_THREADS_BASE_COST)} money, and each later one costs ${PARALLEL_THREADS_COST_MULTIPLIER} times the last, so you can run one more manual hack at the same time, even on the same target.`,
        `Steal takes ${STEAL_TIME_MULT} times the base time. Disinformation takes ${DISINFO_TIME_MULT} times the base time. After the tutorial, Steal, Spy, or Hidden Port against a person waits at least ${HACK_TIME_FLOOR_PLAYER_MIN} minutes. Steal against a company or a nation waits at least ${HACK_TIME_FLOOR_HARD_MIN} minutes. A Scam lasts ${SCAM_DURATION_MIN_MINUTES} to ${SCAM_DURATION_MAX_MINUTES} minutes. A harder target takes longer. Faster Bandwidth makes the same target faster.`,
        "Success uses your CPU against the target security level. More CPU helps. A higher security level hurts. There is no free success floor. Network Technician gives a little extra success. Software Engineer makes hacks finish a little sooner. Spy gets extra success on top of Steal, and Spy success cannot go above its cap.",
        "H4CK shows a time light and a success light before you start. Green time means the job should finish soon. Red time means it will take longer. Green success means the chance is high. Red success means the chance is low. You can stop a running manual hack. You get back the money and the reserved data, and nothing happens to the target. History shows hacks that already finished, including hacks from DataCrawlers.",
        `Hidden Port costs ${money(HIDDEN_PORT_COST)} money and lasts ${msToHours(HIDDEN_PORT_EFFECT_MS)}. Sabotage costs ${money(SABOTAGE_COST)} money, uses ${SABOTAGE_PACKETS_CONSUMED} data, and lasts ${msToHours(SABOTAGE_EFFECT_MS)}. Block Services costs ${money(BLOCK_SERVICES_COST)} money. Electoral Interference costs ${money(ELECTORAL_INTERFERENCE_COST)} money. Counter-hack takes ${msToMinutes(COUNTER_HACK_JOB_MS)}, and a successful shield lasts ${msToHours(COUNTER_HACK_EFFECT_MS)}. While the shield is on, attackers lose some success and their hacks take longer. A new success does not add a second shield and does not restart the shield that is already on.`,
      ],
      entries: [
        entry(
          "hack-time-sec-per-speed",
          "Base time grows with target security and shrinks with Bandwidth",
          String(HACK_TIME_SEC_PER_SPEED),
          ["HACK_TIME_SEC_PER_SPEED"],
          [HACK_TIME_SEC_PER_SPEED],
          "A harder target takes longer. Faster Bandwidth makes the same target faster.",
        ),
        entry(
          "hack-steal-time-mult",
          "Steal takes this many times the base time",
          `${STEAL_TIME_MULT} times`,
          ["STEAL_TIME_MULT"],
          [STEAL_TIME_MULT],
        ),
        entry(
          "hack-disinfo-time-mult",
          "Disinformation takes this many times the base time",
          `${DISINFO_TIME_MULT} times`,
          ["DISINFO_TIME_MULT"],
          [DISINFO_TIME_MULT],
        ),
        entry(
          "hack-floor-player",
          "Shortest Steal, Spy, or Hidden Port against a player or a game person",
          `${HACK_TIME_FLOOR_PLAYER_MIN} minutes`,
          ["HACK_TIME_FLOOR_PLAYER_MIN"],
          [HACK_TIME_FLOOR_PLAYER_MIN],
          "Even an easy person target waits at least this long, after the tutorial.",
        ),
        entry(
          "hack-floor-hard",
          "Shortest Steal against a company or a nation",
          `${HACK_TIME_FLOOR_HARD_MIN} minutes`,
          ["HACK_TIME_FLOOR_HARD_MIN"],
          [HACK_TIME_FLOOR_HARD_MIN],
        ),
        entry(
          "hack-scam-duration",
          "How long a Scam lasts",
          `${SCAM_DURATION_MIN_MINUTES} to ${SCAM_DURATION_MAX_MINUTES} minutes`,
          ["SCAM_DURATION_MIN_MINUTES", "SCAM_DURATION_MAX_MINUTES"],
          [SCAM_DURATION_MIN_MINUTES, SCAM_DURATION_MAX_MINUTES],
        ),
        entry(
          "hack-success-divisor",
          "Success uses your CPU against the target security level",
          String(HACK_SUCCESS_SEC_DIVISOR),
          ["HACK_SUCCESS_SEC_DIVISOR"],
          [HACK_SUCCESS_SEC_DIVISOR],
          "More CPU helps. A higher security level hurts. There is no free success floor.",
        ),
        entry(
          "hack-success-exponent",
          "Success curve strength",
          String(HACK_SUCCESS_EXPONENT),
          ["HACK_SUCCESS_EXPONENT"],
          [HACK_SUCCESS_EXPONENT],
        ),
        entry(
          "hack-sample-success-peer",
          "Example: your power 10 against security 10",
          pct(hackSuccessChance(10, 10), 1),
          ["HACK_SUCCESS_SEC_DIVISOR", "HACK_SUCCESS_EXPONENT", "hackSuccessChance"],
          [hackSuccessChance(10, 10)],
        ),
        entry(
          "hack-network-tech-bonus",
          "Network Technician extra success",
          pct(NETWORK_TECH_SUCCESS_BONUS),
          ["NETWORK_TECH_SUCCESS_BONUS"],
          [NETWORK_TECH_SUCCESS_BONUS],
        ),
        entry(
          "hack-software-engineer-time",
          "Software Engineer time",
          `${SOFTWARE_ENGINEER_TIME_FACTOR} times the usual time`,
          ["SOFTWARE_ENGINEER_TIME_FACTOR"],
          [SOFTWARE_ENGINEER_TIME_FACTOR],
          "Hacks finish a little sooner.",
        ),
        entry(
          "hack-spy-bonus",
          "Spy extra success on top of Steal",
          pct(SPY_SUCCESS_BONUS),
          ["SPY_SUCCESS_BONUS"],
          [SPY_SUCCESS_BONUS],
          "Spy works only on people. It costs no money and uses no data.",
        ),
        entry(
          "hack-spy-cap",
          "Spy success cannot go above",
          pct(SPY_SUCCESS_CHANCE_CAP),
          ["SPY_SUCCESS_CHANCE_CAP"],
          [SPY_SUCCESS_CHANCE_CAP],
        ),
        entry(
          "hack-eta-green",
          "Green time light: shorter than",
          msToMinutes(HACK_ETA_GREEN_MAX_MS),
          ["HACK_ETA_GREEN_MAX_MS"],
          [HACK_ETA_GREEN_MAX_MS],
        ),
        entry(
          "hack-eta-yellow",
          "Yellow time light: up to",
          msToMinutes(HACK_ETA_YELLOW_MAX_MS),
          ["HACK_ETA_YELLOW_MAX_MS"],
          [HACK_ETA_YELLOW_MAX_MS],
          "Longer than this is a red time light.",
        ),
        entry(
          "hack-success-green",
          "Green success light starts at",
          pct(HACK_SUCCESS_GREEN_MIN_CHANCE),
          ["HACK_SUCCESS_GREEN_MIN_CHANCE"],
          [HACK_SUCCESS_GREEN_MIN_CHANCE],
        ),
        entry(
          "hack-success-yellow",
          "Yellow success light starts at",
          pct(HACK_SUCCESS_YELLOW_MIN_CHANCE),
          ["HACK_SUCCESS_YELLOW_MIN_CHANCE"],
          [HACK_SUCCESS_YELLOW_MIN_CHANCE],
          "Below this is a red success light.",
        ),
        entry(
          "hack-parallel-base-slots",
          "Manual hacks you can run at once, with no upgrade",
          String(PARALLEL_THREADS_BASE_SLOTS),
          ["PARALLEL_THREADS_BASE_SLOTS"],
          [PARALLEL_THREADS_BASE_SLOTS],
        ),
        entry(
          "hack-parallel-base-cost",
          "First Parallel Threads upgrade",
          `${money(PARALLEL_THREADS_BASE_COST)} money`,
          ["PARALLEL_THREADS_BASE_COST"],
          [PARALLEL_THREADS_BASE_COST],
          "Each upgrade lets you run one more manual hack at the same time.",
        ),
        entry(
          "hack-parallel-mult",
          "Each later Parallel Threads upgrade costs",
          `${PARALLEL_THREADS_COST_MULTIPLIER} times the last one`,
          ["PARALLEL_THREADS_COST_MULTIPLIER"],
          [PARALLEL_THREADS_COST_MULTIPLIER],
        ),
        entry(
          "hack-parallel-sample",
          "Parallel Threads prices for upgrades 1 to 4",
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
          "If it works, later hacks on that same target are easier and faster for a while.",
        ),
        entry(
          "hack-hidden-port-effect",
          "Hidden Port lasts",
          msToHours(HIDDEN_PORT_EFFECT_MS),
          ["HIDDEN_PORT_EFFECT_MS"],
          [HIDDEN_PORT_EFFECT_MS],
        ),
        entry(
          "hack-hidden-port-delta",
          "Hidden Port extra success",
          `${HIDDEN_PORT_SUCCESS_DELTA_PP} percentage points`,
          ["HIDDEN_PORT_SUCCESS_DELTA_PP"],
          [HIDDEN_PORT_SUCCESS_DELTA_PP],
        ),
        entry(
          "hack-hidden-port-duration-mult",
          "Hidden Port later hack time",
          `${HIDDEN_PORT_DURATION_MULT} times the usual time`,
          ["HIDDEN_PORT_DURATION_MULT"],
          [HIDDEN_PORT_DURATION_MULT],
        ),
        entry(
          "hack-hidden-port-cap",
          "Hidden Port success cannot go above",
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
          "Sabotage works only on companies. You also need data from that company.",
        ),
        entry(
          "hack-sabotage-packets",
          "Sabotage data used",
          `${SABOTAGE_PACKETS_CONSUMED} data`,
          ["SABOTAGE_PACKETS_CONSUMED"],
          [SABOTAGE_PACKETS_CONSUMED],
        ),
        entry(
          "hack-sabotage-income",
          "Each Sabotage success cuts company income by",
          `${SABOTAGE_INCOME_REDUCTION_PCT} percent`,
          ["SABOTAGE_INCOME_REDUCTION_PCT"],
          [SABOTAGE_INCOME_REDUCTION_PCT],
        ),
        entry(
          "hack-sabotage-effect",
          "Sabotage lasts",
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
          "Block Services works only on nations.",
        ),
        entry(
          "hack-block-services-income",
          "Each Block Services success cuts income in that nation by",
          `${BLOCK_SERVICES_INCOME_REDUCTION_PCT} percent`,
          ["BLOCK_SERVICES_INCOME_REDUCTION_PCT"],
          [BLOCK_SERVICES_INCOME_REDUCTION_PCT],
        ),
        entry(
          "hack-block-services-effect",
          "Block Services lasts",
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
          "This makes your Disinformation on that nation stronger for a while.",
        ),
        entry(
          "hack-electoral-shift",
          "Electoral Interference makes Disinformation",
          `${ELECTORAL_DISINFO_SHIFT_MULT} times stronger`,
          ["ELECTORAL_DISINFO_SHIFT_MULT"],
          [ELECTORAL_DISINFO_SHIFT_MULT],
        ),
        entry(
          "hack-electoral-effect",
          "Electoral Interference lasts",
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
          "Counter-hack is free. Use it on yourself, your company, or another player.",
        ),
        entry(
          "hack-counter-job",
          "Counter-hack job time",
          msToMinutes(COUNTER_HACK_JOB_MS),
          ["COUNTER_HACK_JOB_MS"],
          [COUNTER_HACK_JOB_MS],
        ),
        entry(
          "hack-counter-effect",
          "Counter-hack shield lasts",
          msToHours(COUNTER_HACK_EFFECT_MS),
          ["COUNTER_HACK_EFFECT_MS"],
          [COUNTER_HACK_EFFECT_MS],
        ),
        entry(
          "hack-counter-cooldown",
          "Wait before the same person can Counter-hack the same target again",
          msToHours(COUNTER_HACK_COOLDOWN_MS),
          ["COUNTER_HACK_COOLDOWN_MS"],
          [COUNTER_HACK_COOLDOWN_MS],
        ),
        entry(
          "hack-counter-delta",
          "While the shield is on, attackers lose",
          `${Math.abs(COUNTER_HACK_SUCCESS_DELTA_PP)} percentage points of success`,
          ["COUNTER_HACK_SUCCESS_DELTA_PP"],
          [COUNTER_HACK_SUCCESS_DELTA_PP],
        ),
        entry(
          "hack-counter-floor",
          "Attacker success cannot fall below",
          pct(COUNTER_HACK_SUCCESS_FLOOR),
          ["COUNTER_HACK_SUCCESS_FLOOR"],
          [COUNTER_HACK_SUCCESS_FLOOR],
        ),
        entry(
          "hack-counter-duration-add",
          "While the shield is on, attacker hacks take",
          `${pct(COUNTER_HACK_DURATION_ADD)} longer`,
          ["COUNTER_HACK_DURATION_ADD"],
          [COUNTER_HACK_DURATION_ADD],
        ),
        entry(
          "hack-counter-max-active",
          "Counter-hack shields on one target",
          String(COUNTER_HACK_MAX_ACTIVE),
          ["COUNTER_HACK_MAX_ACTIVE"],
          [COUNTER_HACK_MAX_ACTIVE],
          "A new success does not add a second shield. It also does not restart the shield that is already on.",
        ),
      ],
    },
    {
      id: "defense",
      title: "Defense and security",
      chip: "Defense",
      summary:
        "Every target has a security level. A higher level makes hacks harder and slower.",
      guide: [
        "People, companies, and nations do not share the same security level. A player with no server is very easy. A player with a server uses Firewall as the security level. Company security level is 100 plus how much the workers produce.",
        `Game people can hold from ${money(NPC_AVAILABLE_MONEY_MIN)} to ${money(NPC_AVAILABLE_MONEY_MAX)} money, growing with security level. A scam does not empty that money. World companies can hold from ${money(COMPANY_AVAILABLE_MONEY_MIN)} to ${money(COMPANY_AVAILABLE_MONEY_MAX)} money.`,
        `${DUNA_THE_DOG_NPC_LABEL} is the tutorial person, with security level ${DUNA_THE_DOG_NPC_SEC} and ${money(DUNA_THE_DOG_NPC_MONEY)} money. During the Gambero tutorial, a Steal on DunaTheDog takes ${DUNA_THE_DOG_STEAL_DURATION_MS / 1000} seconds. After the tutorial it waits at least ${HACK_TIME_FLOOR_PLAYER_MIN} minutes, like other people. ${HARDENED_RACK_NPC_LABEL} is the hardest game person in the starting world, with security level ${HARDENED_RACK_NPC_SEC} and ${money(HARDENED_RACK_NPC_MONEY)} money.`,
        "The table lists the security bands for people and for companies.",
      ],
      tables: [securityBandTable],
      entries: [
        ...securityBandEntries,
        entry(
          "defense-npc-money-range",
          "Money a game person can have",
          `${money(NPC_AVAILABLE_MONEY_MIN)} to ${money(NPC_AVAILABLE_MONEY_MAX)}`,
          ["NPC_AVAILABLE_MONEY_MIN", "NPC_AVAILABLE_MONEY_MAX"],
          [NPC_AVAILABLE_MONEY_MIN, NPC_AVAILABLE_MONEY_MAX],
          `This grows with security level from ${NPC_MONEY_SEC_MIN} to ${NPC_MONEY_SEC_MAX}. A scam does not empty that money.`,
        ),
        entry(
          "defense-company-money-range",
          "Money a world company can have",
          `${money(COMPANY_AVAILABLE_MONEY_MIN)} to ${money(COMPANY_AVAILABLE_MONEY_MAX)}`,
          ["COMPANY_AVAILABLE_MONEY_MIN", "COMPANY_AVAILABLE_MONEY_MAX"],
          [COMPANY_AVAILABLE_MONEY_MIN, COMPANY_AVAILABLE_MONEY_MAX],
          `This grows with security level from ${COMPANY_MONEY_SEC_MIN} to ${COMPANY_MONEY_SEC_MAX}.`,
        ),
        entry(
          "defense-hardened-rack",
          HARDENED_RACK_NPC_LABEL,
          `Security level ${HARDENED_RACK_NPC_SEC}, money ${money(HARDENED_RACK_NPC_MONEY)}`,
          ["HARDENED_RACK_NPC_SEC", "HARDENED_RACK_NPC_MONEY"],
          [HARDENED_RACK_NPC_SEC, HARDENED_RACK_NPC_MONEY],
          "This is the hardest game person in the starting world.",
        ),
        entry(
          "defense-duna",
          DUNA_THE_DOG_NPC_LABEL,
          `Security level ${DUNA_THE_DOG_NPC_SEC}, money ${money(DUNA_THE_DOG_NPC_MONEY)}`,
          [
            "DUNA_THE_DOG_NPC_SEC",
            "DUNA_THE_DOG_NPC_MONEY",
            "DUNA_THE_DOG_STEAL_DURATION_MS",
            "HACK_TIME_FLOOR_PLAYER_MIN",
          ],
          [
            DUNA_THE_DOG_NPC_SEC,
            DUNA_THE_DOG_NPC_MONEY,
            DUNA_THE_DOG_STEAL_DURATION_MS,
            HACK_TIME_FLOOR_PLAYER_MIN,
          ],
          `During the Gambero tutorial, a Steal on DunaTheDog takes ${DUNA_THE_DOG_STEAL_DURATION_MS / 1000} seconds. After the tutorial it waits at least ${HACK_TIME_FLOOR_PLAYER_MIN} minutes, like other people.`,
        ),
      ],
    },
    {
      id: "steal-scam-data",
      title: "Steal, Scam, and data",
      chip: "Data",
      summary:
        "Steal copies data onto your Disk. Scam uses that data to take money, and a successful Scam uses the data up. You sell data in BigBlackMarket.",
      guide: [
        `A successful Steal copies data. The target does not lose that data, so you can steal the same target again. At Data Yield level 0, one Steal brings ${STEAL_QTY_MIN} to ${STEAL_QTY_MAX} data. Raise Data Yield in ServerHub to get more from each Steal you start yourself. The highest Data Yield level is ${STEAL_LOOT_MAX_LEVEL}. The first Data Yield upgrade costs ${money(STEAL_LOOT_BASE_COST)} money, then ${STEAL_LOOT_COST_MULT} times more each level, then the list price is rounded. Each crawler uses its own Data Yield. Group steals in a syndicate use their own amount.`,
        `Scam needs data you already hold on that target. Pick how much data to use. That data is locked while the Scam runs. If the Scam works, the data is used up. With 1 data the take is ${pct(SCAM_PCT_MIN, 2)}. With 100 data it is ${pct(scamPctFromPackets(100), 2)}. With 1.000 data it is ${pct(scamPctFromPackets(1000), 2)}. The biggest take is ${pct(SCAM_PCT_CAP)}, and you reach it at ${money(SCAM_PACKETS_FOR_CAP)} data. Between those amounts, each extra data raises the take by the same amount.`,
        `Sell data in BigBlackMarket. H4CK does not sell data. The game buyer pays ${money(NPC_DATA_SALE_PRICE_PER_UNIT)} money for each data, and that sale is instant.`,
        `New players have a shield. It ends when any ServerHub upgrade reaches level ${NEWBIE_SERVER_LEVEL_EXIT} or after ${NEWBIE_PROTECTION_DAYS} play days, whichever comes first. The data you hold does not end it, even if someone gives it to you or you buy it. After the shield ends, it never comes back. Direct attacks on a shielded player are blocked. Counter-hack is still allowed. Automations and Missions skip a shielded player.`,
        `For a player's first ${NEW_PLAYER_SCAM_LIMIT_DAYS} days, even after the shield ends, all Scams on that player together can take at most ${pct(NEW_PLAYER_SCAM_DAILY_LIMIT_FRACTION)} of their midnight balance each day. A Scam that would take more cannot start, and the amount is not reduced. If a running Scam would go over the limit when it ends, it fails, returns the data, and does not raise Interception. The count starts over at midnight. Steal, viruses, and Scams on companies are not limited.`,
        `Disinformation lives in FakeNewser. Holding more than ${money(DISINFO_DATA_SOFT_CAP)} data on a nation does not push harder. Each day what a nation likes can drift a little either way. Two nations are allies when their likes are at least ${NATION_ALLY_SIMILARITY_MIN} alike, friends from ${NATION_FRIEND_SIMILARITY_MIN} up to but not including ${NATION_ALLY_SIMILARITY_MIN}, enemies at ${NATION_ENEMY_SIMILARITY_MAX} or below, and otherwise indifferent. The relation is the same in both directions. When a relation changes, GlobalNews23 prints an article. Each day a nation also gains money from company work, and the companies do not lose that money.`,
      ],
      tables: [
        table(
          "scam-takes",
          "How much a Scam takes",
          ["Data used", "Share of available money"],
          [
            ["1", pct(SCAM_PCT_MIN, 2)],
            ["100", pct(scamPctFromPackets(100), 2)],
            ["1.000", pct(scamPctFromPackets(1000), 2)],
            [money(SCAM_PACKETS_FOR_CAP), pct(SCAM_PCT_CAP)],
          ],
        ),
      ],
      entries: [
        entry(
          "steal-qty",
          "Data from one Steal at Data Yield level 0",
          `${STEAL_QTY_MIN} to ${STEAL_QTY_MAX} data`,
          ["STEAL_QTY_MIN", "STEAL_QTY_MAX"],
          [STEAL_QTY_MIN, STEAL_QTY_MAX],
          "Raise Data Yield in ServerHub to get more data from each Steal you start yourself. Each crawler uses its own Data Yield. Group steals in a syndicate use their own amount.",
        ),
        entry(
          "steal-loot-max",
          "Highest Data Yield level",
          String(STEAL_LOOT_MAX_LEVEL),
          ["STEAL_LOOT_MAX_LEVEL"],
          [STEAL_LOOT_MAX_LEVEL],
        ),
        entry(
          "steal-loot-cost",
          "First Data Yield upgrade",
          `${money(STEAL_LOOT_BASE_COST)} money, then ${STEAL_LOOT_COST_MULT} times more each level, then the list price is rounded`,
          ["STEAL_LOOT_BASE_COST", "STEAL_LOOT_COST_MULT"],
          [STEAL_LOOT_BASE_COST, STEAL_LOOT_COST_MULT],
        ),
        entry(
          "steal-loot-sample-15",
          "Data from one Steal at Data Yield level 15",
          `${money(stealQtyMinForLevel(15))} to ${money(stealQtyMaxForLevel(15))} data`,
          ["stealQtyMinForLevel", "stealQtyMaxForLevel"],
          [stealQtyMinForLevel(15), stealQtyMaxForLevel(15)],
        ),
        entry(
          "steal-loot-sample-20",
          "Data from one Steal at Data Yield level 20",
          `${money(stealQtyMinForLevel(20))} to ${money(stealQtyMaxForLevel(20))} data`,
          ["stealQtyMinForLevel", "stealQtyMaxForLevel"],
          [stealQtyMinForLevel(20), stealQtyMaxForLevel(20)],
        ),
        entry(
          "steal-npc-sale",
          "Game buyer price in BigBlackMarket",
          `${money(NPC_DATA_SALE_PRICE_PER_UNIT)} money for each data`,
          ["NPC_DATA_SALE_PRICE_PER_UNIT"],
          [NPC_DATA_SALE_PRICE_PER_UNIT],
          "This sale is instant. You do not wait for another player.",
        ),
        entry(
          "scam-pct-min",
          "Scam take with 1 data",
          pct(SCAM_PCT_MIN, 2),
          ["SCAM_PCT_MIN"],
          [SCAM_PCT_MIN],
        ),
        entry(
          "scam-pct-cap",
          "Biggest Scam take",
          pct(SCAM_PCT_CAP),
          ["SCAM_PCT_CAP"],
          [SCAM_PCT_CAP],
          `You reach this take at ${money(SCAM_PACKETS_FOR_CAP)} data. Between the listed amounts, each extra data raises the take by the same amount. The data is used up when the Scam works.`,
        ),
        entry(
          "scam-packets-for-cap",
          "Data needed for the biggest Scam take",
          money(SCAM_PACKETS_FOR_CAP),
          ["SCAM_PACKETS_FOR_CAP"],
          [SCAM_PACKETS_FOR_CAP],
        ),
        entry(
          "scam-sample-15",
          "Example Scam take with 15 data",
          pct(scamPctFromPackets(15), 2),
          ["SCAM_PCT_MIN", "SCAM_PCT_CAP", "SCAM_PACKETS_FOR_CAP", "scamPctFromPackets"],
          [scamPctFromPackets(15)],
        ),
        entry(
          "scam-sample-100",
          "Example Scam take with 100 data",
          pct(scamPctFromPackets(100), 2),
          ["SCAM_PCT_AT_100", "scamPctFromPackets"],
          [scamPctFromPackets(100)],
        ),
        entry(
          "scam-sample-1000",
          "Example Scam take with 1.000 data",
          pct(scamPctFromPackets(1000), 2),
          ["SCAM_PCT_AT_1000", "scamPctFromPackets"],
          [scamPctFromPackets(1000)],
        ),
        entry(
          "disinfo-soft-cap",
          "Disinformation data that counts toward the full push",
          money(DISINFO_DATA_SOFT_CAP),
          ["DISINFO_DATA_SOFT_CAP"],
          [DISINFO_DATA_SOFT_CAP],
          "Holding more than this does not push harder.",
        ),
        entry(
          "disinfo-floor",
          "Smallest Disinformation push",
          `${DISINFO_SHIFT_FLOOR_PCT} percentage points`,
          ["DISINFO_SHIFT_FLOOR_PCT"],
          [DISINFO_SHIFT_FLOOR_PCT],
        ),
        entry(
          "disinfo-sample-shift",
          "Example Disinformation push with 1.000 data",
          `${disinfoShiftPct(1000).toFixed(3)} percentage points`,
          ["DISINFO_DATA_SOFT_CAP", "DISINFO_SHIFT_FLOOR_PCT", "disinfoShiftPct"],
          [disinfoShiftPct(1000)],
        ),
        entry(
          "disinfo-daily-drift",
          "Daily random change in what a nation likes",
          `up to ${DISINFO_DAILY_DRIFT_PCT} percentage points either way`,
          ["DISINFO_DAILY_DRIFT_PCT"],
          [DISINFO_DAILY_DRIFT_PCT],
        ),
        entry(
          "disinfo-strength-mult",
          "Hardest nations make Disinformation",
          `up to ${DISINFO_STRENGTH_MULT_MAX} times harder`,
          ["DISINFO_STRENGTH_MULT_MAX"],
          [DISINFO_STRENGTH_MULT_MAX],
        ),
        entry(
          "nation-ally-similarity",
          "Nations count as allies when likeness is at least",
          String(NATION_ALLY_SIMILARITY_MIN),
          ["NATION_ALLY_SIMILARITY_MIN"],
          [NATION_ALLY_SIMILARITY_MIN],
        ),
        entry(
          "nation-friend-similarity",
          "Nations count as friends when likeness is at least",
          String(NATION_FRIEND_SIMILARITY_MIN),
          ["NATION_FRIEND_SIMILARITY_MIN"],
          [NATION_FRIEND_SIMILARITY_MIN],
          "Below the ally floor.",
        ),
        entry(
          "nation-enemy-similarity",
          "Nations count as enemies when likeness is at most",
          String(NATION_ENEMY_SIMILARITY_MAX),
          ["NATION_ENEMY_SIMILARITY_MAX"],
          [NATION_ENEMY_SIMILARITY_MAX],
        ),
        entry(
          "nation-recharge-frac",
          "Nation money refill each day from company work",
          pct(NATION_DAILY_FROM_COMPANY_PROD_FRAC),
          ["NATION_DAILY_FROM_COMPANY_PROD_FRAC"],
          [NATION_DAILY_FROM_COMPANY_PROD_FRAC],
          "The companies do not lose that money. The nation gains it.",
        ),
        entry(
          "newbie-days",
          "New player shield lasts",
          `${NEWBIE_PROTECTION_DAYS} play days`,
          ["NEWBIE_PROTECTION_DAYS"],
          [NEWBIE_PROTECTION_DAYS],
          "Counted from registration. After the shield ends, it stays gone.",
        ),
        entry(
          "newbie-server-level-exit",
          "New player shield ends early when any ServerHub upgrade reaches",
          `Level ${NEWBIE_SERVER_LEVEL_EXIT}`,
          ["NEWBIE_SERVER_LEVEL_EXIT"],
          [NEWBIE_SERVER_LEVEL_EXIT],
          "One upgrade at this level is enough. The data you hold, buy, or receive as a gift does not end the shield.",
        ),
        entry(
          "new-player-scam-limit",
          "Most money Scams can take from a new player in one day",
          `${pct(NEW_PLAYER_SCAM_DAILY_LIMIT_FRACTION)} of their midnight balance`,
          ["NEW_PLAYER_SCAM_DAILY_LIMIT_FRACTION"],
          [NEW_PLAYER_SCAM_DAILY_LIMIT_FRACTION],
          "Scams from every attacker count together, including Scams still running. If a running Scam would go over the limit when it ends, it fails, returns the data, and does not raise Interception.",
        ),
        entry(
          "new-player-scam-limit-days",
          "The daily Scam limit protects a new player for",
          `${NEW_PLAYER_SCAM_LIMIT_DAYS} play days`,
          ["NEW_PLAYER_SCAM_LIMIT_DAYS"],
          [NEW_PLAYER_SCAM_LIMIT_DAYS],
          "Counted from registration. Losing the shield early does not end this limit.",
        ),
      ],
    },
    {
      id: "bigblackmarket",
      title: "BigBlackMarket",
      chip: "Market",
      summary:
        "BigBlackMarket is the only market and inventory for data, cards, packs, server parts, special objects, and viruses.",
      guide: [
        `Download BigBlackMarket from the Store for ${money(BIG_BLACK_MARKET_PRICE)} money. Gambero can open it for free during the tutorial. The app has three tabs: Store, Inventory, and Bounty. There is no Sell tab.`,
        "Store shows data, player cards, packs, server parts, special objects, and viruses in one list. Game cards, new parts, viruses, and special objects are sold in Amarket. Filters named All, Data, Cards, Viruses, Packs, Parts, and Specials show one kind. Player listings use the same tile, so you cannot tell a clean item from an infected item from the public tile. Only the seller sees whether a listed card, data group, pack, part, or special object has a virus.",
        "Inventory shows one data row for each target, with the total amount you hold. Cards, packs, parts, special objects, and viruses stay one row each. Inventory shows only the cards you own. The Binder sits in Inventory. It lists each series and the cards still missing. Missing cards show the name and a blurred preview. The Binder cannot be sold, traded, or discarded. If you own a card, the detail page tilts it, and View card opens it in three dimensions. In the data inventory, Select all unlocked data ticks the free data. Locked data stays out. Tap a row to open it. From that page you sell. A pack can also be opened there. Data can go to the game buyer, or onto a player list. A virus can be listed only if it is a ready virus that is not camouflaged. A camouflaged virus stays in Inventory. If a camouflaged virus was already listed, the list closes and the virus comes back to the seller.",
        `A player list stays up for ${MARKET_LISTING_TTL_DAYS} days. The buyer fee and the seller fee are each ${pct(BIG_BLACK_MARKET_FEE_RATE)}. A player list costs at least ${money(MARKET_LISTING_MIN_PRICE)} money. For data, the app asks for this much or more for each data. A Bounty is a buy order. You ask for data, a card, or a ready virus of the same type, not camouflaged, and you lock the money until someone fills it. Fill is all or nothing, at the posted price. If you cancel it, or it runs out of time, you get that money back. A Bounty can still be posted at 0. Then the object moves and no money changes hands.`,
        "An item you put on the UserFaces showcase leaves this inventory and stays locked until you take it back. You cannot sell it, list it, send it with Mail, or camouflage it while it is on the showcase.",
      ],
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
          "Buyer fee and seller fee",
          `${pct(BIG_BLACK_MARKET_FEE_RATE)} each`,
          ["BIG_BLACK_MARKET_FEE_RATE"],
          [BIG_BLACK_MARKET_FEE_RATE],
          "This fee is for player sales of data, cards, and viruses, and for Bounty.",
        ),
        entry(
          "bbm-min-price",
          "Lowest price on a player list",
          `${money(MARKET_LISTING_MIN_PRICE)} money`,
          ["MARKET_LISTING_MIN_PRICE"],
          [MARKET_LISTING_MIN_PRICE],
          "This applies to data, cards, and viruses. For data, the app asks for this much or more for each data.",
        ),
        entry(
          "bbm-ttl",
          "A list or a Bounty stays up for",
          `${MARKET_LISTING_TTL_DAYS} days`,
          ["MARKET_LISTING_TTL_DAYS"],
          [MARKET_LISTING_TTL_DAYS],
        ),
        entry(
          "bbm-npc-sale",
          "Game buyer pays",
          `${money(NPC_DATA_SALE_PRICE_PER_UNIT)} money for each data`,
          ["NPC_DATA_SALE_PRICE_PER_UNIT"],
          [NPC_DATA_SALE_PRICE_PER_UNIT],
          "Open the data row in Inventory, then sell to the game buyer.",
        ),
        entry(
          "bbm-inventory-group",
          "Inventory data rows",
          "One row for each target",
          ["MARKET_LISTING_TTL_DAYS"],
          ["one-row-per-target"],
          "The row shows the total data you hold from that target. Tap it to sell some or all of the free data.",
        ),
        entry(
          "bbm-store-one-list",
          "Store list",
          "Data, cards, and viruses together",
          ["BIG_BLACK_MARKET_PRICE"],
          ["one-store-list"],
          "All three kinds use the same tile. Game cards and player cards look the same.",
        ),
        entry(
          "bbm-virus-sale",
          "Selling a virus",
          "Only a ready virus that is not camouflaged",
          ["BIG_BLACK_MARKET_FEE_RATE"],
          ["ready-uncamouflaged"],
          "A camouflaged virus stays in Inventory. It cannot go on the market. If a camouflaged virus was already listed, the list closes and the virus comes back to the seller.",
        ),
        entry(
          "bbm-bounty-note",
          "Bounty fill rule",
          "All or nothing, at the posted price",
          ["MARKET_LISTING_TTL_DAYS", "BIG_BLACK_MARKET_FEE_RATE"],
          ["all-or-nothing"],
          "The money is locked when you post the Bounty. If you cancel it, or it runs out of time, you get that money back. Virus Bounty needs ready viruses of the same type, not camouflaged. A Bounty can still use price 0. The lowest price of 1 is only for a player list.",
        ),
      ],
    },
    {
      id: "bitch",
      title: "B.I.T.C.H.",
      chip: "B.I.T.C.H.",
      summary:
        "B.I.T.C.H. shows who holds copies of your data, and can delete those copies.",
      guide: [
        `Download B.I.T.C.H. from the Store for ${money(BITCH_PRICE)} money. Scan to see who holds copies of your data. Then delete copies if you want.`,
        `Continuous delete runs for ${BITCH_CONTINUOUS_DELETE_DURATION_MIN_HOURS} to ${BITCH_CONTINUOUS_DELETE_DURATION_MAX_HOURS} hours that you pay in advance. Stopping early does not give the money back. At level 0 it costs ${money(BITCH_CONTINUOUS_DELETE_HOURLY_FEE)} money each hour. At level 0 it deletes ${bitchDeletePerHourRange(0).min} to ${bitchDeletePerHourRange(0).max} data each hour. Data Yield does not change this amount. Showcased data is never deleted. If a BigBlackMarket listing loses only part of its data, the listing is cancelled and the rest stays with the seller.`,
        `You can upgrade continuous delete up to level ${BITCH_DELETE_UPGRADE_MAX_LEVEL}. The first upgrade costs ${money(BITCH_DELETE_UPGRADE_BASE_COST)} money. Each later upgrade costs ${BITCH_DELETE_UPGRADE_COST_MULT} times the last one. Each upgrade deletes more data each hour, and multiplies the hourly price by ${BITCH_CONTINUOUS_DELETE_HOURLY_FEE_MULT}.`,
      ],
      tables: [bitchLevelTable],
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
          "Continuous delete price each hour at level 0",
          `${money(BITCH_CONTINUOUS_DELETE_HOURLY_FEE)} money`,
          ["BITCH_CONTINUOUS_DELETE_HOURLY_FEE"],
          [BITCH_CONTINUOUS_DELETE_HOURLY_FEE],
          `Each upgrade multiplies this hourly price by ${BITCH_CONTINUOUS_DELETE_HOURLY_FEE_MULT}.`,
        ),
        entry(
          "bitch-hourly-l1",
          "Continuous delete price each hour at level 1",
          `${money(bitchContinuousDeleteHourlyFee(1))} money`,
          ["BITCH_CONTINUOUS_DELETE_HOURLY_FEE", "bitchContinuousDeleteHourlyFee"],
          [bitchContinuousDeleteHourlyFee(1)],
        ),
        entry(
          "bitch-duration",
          "Hours you can pay in advance",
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
          "Data deleted each hour at level 0",
          `${bitchDeletePerHourRange(0).min} to ${bitchDeletePerHourRange(0).max}`,
          ["BITCH_DELETE_DATA_PER_HOUR", "bitchDeletePerHourRange"],
          [bitchDeletePerHourRange(0).min, bitchDeletePerHourRange(0).max],
        ),
        entry(
          "bitch-delete-range-top",
          `Data deleted each hour at level ${BITCH_DELETE_UPGRADE_MAX_LEVEL}`,
          `${bitchDeletePerHourRange(BITCH_DELETE_UPGRADE_MAX_LEVEL).min} to ${bitchDeletePerHourRange(BITCH_DELETE_UPGRADE_MAX_LEVEL).max}`,
          ["BITCH_DELETE_DATA_PER_HOUR", "bitchDeletePerHourRange"],
          [
            bitchDeletePerHourRange(BITCH_DELETE_UPGRADE_MAX_LEVEL).min,
            bitchDeletePerHourRange(BITCH_DELETE_UPGRADE_MAX_LEVEL).max,
          ],
        ),
        entry(
          "bitch-upgrade-max-level",
          "Highest continuous delete level",
          String(BITCH_DELETE_UPGRADE_MAX_LEVEL),
          ["BITCH_DELETE_UPGRADE_MAX_LEVEL"],
          [BITCH_DELETE_UPGRADE_MAX_LEVEL],
        ),
        entry(
          "bitch-upgrade-base",
          "First continuous delete upgrade",
          `${money(BITCH_DELETE_UPGRADE_BASE_COST)} money`,
          ["BITCH_DELETE_UPGRADE_BASE_COST"],
          [BITCH_DELETE_UPGRADE_BASE_COST],
        ),
        entry(
          "bitch-upgrade-mult",
          "Each later upgrade costs",
          `${BITCH_DELETE_UPGRADE_COST_MULT} times the last one`,
          ["BITCH_DELETE_UPGRADE_COST_MULT"],
          [BITCH_DELETE_UPGRADE_COST_MULT],
        ),
        entry(
          "bitch-upgrade-sample",
          "Example: upgrade from level 0 to 1",
          `${money(bitchDeleteUpgradeCost(1))} money`,
          ["BITCH_DELETE_UPGRADE_BASE_COST", "bitchDeleteUpgradeCost"],
          [bitchDeleteUpgradeCost(1)],
        ),
      ],
    },
    {
      id: "ai-agents",
      title: "DataCrawlers",
      chip: "DataCrawlers",
      summary:
        "DataCrawlers steal data while you do other work. Each crawler only steals from easy targets.",
      guide: [
        `Download DataCrawlers from the Store for ${money(AI_AGENTS_PRICE)} money. The first crawler comes with the app. The second crawler costs ${money(AI_AGENT_BASE_COST)} money. After that, each new crawler costs ${AI_AGENT_COST_RADIX} times the one before. You can own up to ${AI_AGENT_MAX_OWNED} crawlers.`,
        `Pay in advance for ${AI_AGENT_RUN_DAYS_MIN} to ${AI_AGENT_RUN_DAYS_MAX} days. One day costs ${money(AI_AGENT_RUN_COST_DAY1)} money. A crawler always steals from easy targets. You cannot pick the job or the risk. Easy means success of at least ${pct(AI_RISK_EASY_MIN_CHANCE)}. The crawler picks a fair random target from the ones that fit. It does not switch to a harder target.`,
        "A crawler run needs a server. Without a server you can still buy a crawler and upgrade its Data Yield. A crawler steal needs H4CK. Without H4CK a run can still be paid. The crawler stays on the run and does not steal.",
        `Each crawler starts at Data Yield level ${CRAWLER_DATA_YIELD_START_LEVEL}. You can raise that crawler's Data Yield up to level ${CRAWLER_DATA_YIELD_MAX_LEVEL}. ServerHub Data Yield does not change crawler loot. The crawler upgrade does not need a server. Failed crawler hacks raise Interception the same way as your own failed hacks.`,
        "Crawlers skip you, your own company, and players who still have the new player shield. Hack alerts from crawlers start off. You can turn alerts on for one crawler.",
      ],
      tables: [
        table(
          "crawler-prices",
          "Price of the first crawlers",
          ["Crawler", "Price"],
          [1, 2, 3, 4, 5].map((n) => [
            String(n),
            `${money(aiAgentPurchaseCost(n))} money`,
          ]),
        ),
      ],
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
          "Most crawlers you can own",
          String(AI_AGENT_MAX_OWNED),
          ["AI_AGENT_MAX_OWNED"],
          [AI_AGENT_MAX_OWNED],
        ),
        entry(
          "ai-base-cost",
          "Second crawler",
          `${money(AI_AGENT_BASE_COST)} money`,
          ["AI_AGENT_BASE_COST"],
          [AI_AGENT_BASE_COST],
          `The first crawler is free with the app. After that, each new crawler costs ${AI_AGENT_COST_RADIX} times the one before.`,
        ),
        entry(
          "ai-radix",
          "Later crawler price grows by",
          `${AI_AGENT_COST_RADIX} times`,
          ["AI_AGENT_COST_RADIX"],
          [AI_AGENT_COST_RADIX],
        ),
        entry(
          "ai-purchase-table",
          "Price for crawlers 1 to 5",
          [1, 2, 3, 4, 5]
            .map((n) => `${n}: ${money(aiAgentPurchaseCost(n))}`)
            .join("; "),
          ["AI_AGENT_BASE_COST", "AI_AGENT_COST_RADIX", "aiAgentPurchaseCost"],
          [1, 2, 3, 4, 5].map((n) => aiAgentPurchaseCost(n)),
        ),
        entry(
          "ai-run-days",
          "Days you can pay in advance",
          `${AI_AGENT_RUN_DAYS_MIN} to ${AI_AGENT_RUN_DAYS_MAX} days`,
          ["AI_AGENT_RUN_DAYS_MIN", "AI_AGENT_RUN_DAYS_MAX"],
          [AI_AGENT_RUN_DAYS_MIN, AI_AGENT_RUN_DAYS_MAX],
        ),
        entry(
          "ai-run-day1",
          "Run price for 1 day",
          `${money(AI_AGENT_RUN_COST_DAY1)} money`,
          ["AI_AGENT_RUN_COST_DAY1"],
          [AI_AGENT_RUN_COST_DAY1],
        ),
        entry(
          "ai-run-day30",
          "Run price for 30 days",
          `${money(AI_AGENT_RUN_COST_DAY30)} money`,
          ["AI_AGENT_RUN_COST_DAY30"],
          [AI_AGENT_RUN_COST_DAY30],
        ),
        entry(
          "ai-run-sample",
          "Example run price for 7 days",
          `${money(aiAgentRunCost(7))} money`,
          ["AI_AGENT_RUN_COST_DAY1", "aiAgentRunCost"],
          [aiAgentRunCost(7)],
        ),
        entry(
          "ai-heat-scale",
          "Failed crawler hacks raise Interception",
          AI_AGENT_HEAT_SCALE === 1
            ? "the same as your own failed hacks"
            : `${AI_AGENT_HEAT_SCALE} times your own failed hacks`,
          ["AI_AGENT_HEAT_SCALE"],
          [AI_AGENT_HEAT_SCALE],
        ),
        entry(
          "ai-risk-easy",
          "Easy steal needs success of at least",
          pct(AI_RISK_EASY_MIN_CHANCE),
          ["AI_RISK_EASY_MIN_CHANCE"],
          [AI_RISK_EASY_MIN_CHANCE],
        ),
        entry(
          "crawler-yield-start",
          "Data Yield level of a new crawler",
          String(CRAWLER_DATA_YIELD_START_LEVEL),
          ["CRAWLER_DATA_YIELD_START_LEVEL"],
          [CRAWLER_DATA_YIELD_START_LEVEL],
        ),
        entry(
          "crawler-yield-max",
          "Highest crawler Data Yield level",
          String(CRAWLER_DATA_YIELD_MAX_LEVEL),
          ["CRAWLER_DATA_YIELD_MAX_LEVEL"],
          [CRAWLER_DATA_YIELD_MAX_LEVEL],
        ),
        entry(
          "crawler-yield-qty-1",
          "Data from one crawler Steal at Data Yield level 1",
          `${money(crawlerStealQtyMinForLevel(1))} to ${money(crawlerStealQtyMaxForLevel(1))} data`,
          ["crawlerStealQtyMinForLevel", "crawlerStealQtyMaxForLevel"],
          [crawlerStealQtyMinForLevel(1), crawlerStealQtyMaxForLevel(1)],
        ),
        entry(
          "crawler-yield-cost-1-2",
          "Crawler Data Yield upgrade from level 1 to 2",
          `${money(crawlerDataYieldUpgradeCost(1) ?? 0)} money`,
          ["crawlerDataYieldUpgradeCost"],
          [crawlerDataYieldUpgradeCost(1) ?? 0],
        ),
        entry(
          "crawler-yield-cost-19-20",
          "Crawler Data Yield upgrade from level 19 to 20",
          `${money(crawlerDataYieldUpgradeCost(19) ?? 0)} money`,
          ["crawlerDataYieldUpgradeCost"],
          [crawlerDataYieldUpgradeCost(19) ?? 0],
        ),
      ],
    },
    {
      id: "ai-helpers",
      title: "AIHelpers",
      chip: "AIHelpers",
      summary:
        "AIHelpers repeat one chosen hack on one chosen target while you do other work.",
      guide: [
        `Download AIHelpers from the Store for ${money(AI_HELPERS_PRICE)} money. The first helper comes with the app. The second helper costs ${money(aiHelperPurchaseCost(2))} money. From the third to the tenth helper, each one costs ${AI_HELPER_PURCHASE_MULTIPLIER} times the previous one. You can own up to ${AI_HELPER_MAX_OWNED} helpers, separate from your crawlers.`,
        "Pick one target and one hack that fits that target. Hidden Port is not on the helper list. For Scam you choose how many data units the helper uses. For Disinformation you choose the product and up or down.",
        `A run needs a server, plus H4CK or FakeNewser for the chosen hack. Pay in advance for ${AI_HELPER_RUN_DAYS_MIN} to ${AI_HELPER_RUN_DAYS_MAX} days, at ${money(AI_HELPER_RUN_COST_PER_DAY)} money each day. The helper strikes at the start, then waits its pause after each attack ends. The pause starts at ${msToHours(helperPauseMs(HELPER_PAUSE_START_LEVEL))} and can be shortened down to ${msToHours(HELPER_PAUSE_MIN_MS)}. The first pause upgrade costs ${money(helperPauseUpgradeCost(HELPER_PAUSE_START_LEVEL) ?? 0)} money. Each later pause upgrade costs three times the previous one, before discounts.`,
        "If the target cannot be hit, that strike is skipped and the helper tries again after the pause. Stop does not refund. Change the target, the hack, or an upgrade only while the helper is idle.",
        "Each attack pays the start costs already in the game for that hack, on top of the daily run cost. Accountant and Hub Subsidy apply to helper upgrades the same way they apply to crawler upgrades. Electoral Interference and Zombie Proxies apply to helper hits the same way they apply to your own hits and crawler hits. A Hidden Port you plant by hand still uses the Hidden Port rules already in the game. A successful hack from AIHelpers does finish a job.",
      ],
      entries: [
        entry(
          "aihelpers-unlock",
          "Store unlock",
          `${money(AI_HELPERS_PRICE)} money`,
          ["AI_HELPERS_PRICE"],
          [AI_HELPERS_PRICE],
        ),
        entry(
          "aihelpers-max",
          "Most helpers you can own",
          String(AI_HELPER_MAX_OWNED),
          ["AI_HELPER_MAX_OWNED"],
          [AI_HELPER_MAX_OWNED],
        ),
        entry(
          "aihelpers-first",
          "First helper",
          `${money(aiHelperPurchaseCost(1))} money`,
          ["aiHelperPurchaseCost"],
          [aiHelperPurchaseCost(1)],
        ),
        entry(
          "aihelpers-second",
          "Second helper",
          `${money(aiHelperPurchaseCost(2))} money`,
          ["aiHelperPurchaseCost"],
          [aiHelperPurchaseCost(2)],
        ),
        entry(
          "aihelpers-run",
          "Run cost per day",
          `${money(AI_HELPER_RUN_COST_PER_DAY)} money`,
          ["AI_HELPER_RUN_COST_PER_DAY"],
          [AI_HELPER_RUN_COST_PER_DAY],
          `A run lasts ${AI_HELPER_RUN_DAYS_MIN} to ${AI_HELPER_RUN_DAYS_MAX} days.`,
        ),
        entry(
          "aihelpers-yield",
          "Data Yield",
          `Level ${HELPER_DATA_YIELD_START_LEVEL} to ${HELPER_DATA_YIELD_MAX_LEVEL}`,
          ["HELPER_DATA_YIELD_START_LEVEL", "HELPER_DATA_YIELD_MAX_LEVEL"],
          [HELPER_DATA_YIELD_START_LEVEL, HELPER_DATA_YIELD_MAX_LEVEL],
          `The first Data Yield passage costs ${money(helperDataYieldUpgradeCost(HELPER_DATA_YIELD_START_LEVEL) ?? 0)} money before discounts.`,
        ),
        entry(
          "aihelpers-pause",
          "Pause between attacks",
          `${msToHours(helperPauseMs(HELPER_PAUSE_START_LEVEL))} at level ${HELPER_PAUSE_START_LEVEL}, down to ${msToHours(HELPER_PAUSE_MIN_MS)} at level ${HELPER_PAUSE_MAX_LEVEL}`,
          [
            "HELPER_PAUSE_START_MS",
            "HELPER_PAUSE_MIN_MS",
            "HELPER_PAUSE_STEP_MS",
            "HELPER_PAUSE_MAX_LEVEL",
          ],
          [
            HELPER_PAUSE_START_MS,
            HELPER_PAUSE_MIN_MS,
            HELPER_PAUSE_STEP_MS,
            HELPER_PAUSE_MAX_LEVEL,
          ],
          `The first pause passage costs ${money(helperPauseUpgradeCost(HELPER_PAUSE_START_LEVEL) ?? 0)} money. Each later pause passage costs three times the previous one, before discounts.`,
        ),
      ],
    },
    {
      id: "stock-and-tonic",
      title: "Stock&Tonic",
      chip: "Stock",
      summary:
        "Stock&Tonic is the share market for player companies and world companies.",
      guide: [
        `Download Stock&Tonic from the Store for ${money(STOCK_AND_TONIC_PRICE)} money. A player company can put shares on the market after it is ${STOCK_IPO_MIN_AGE_DAYS} days old and has at least ${money(STOCK_IPO_MIN_CASH)} money in cash. World companies are already on the market.`,
        `When a player company goes on the market, it makes ${money(STOCK_IPO_TOTAL_SHARES)} shares. The game bank keeps ${STOCK_IPO_BANK_SHARE_NUM} out of ${STOCK_IPO_BANK_SHARE_DEN}, which is ${money(stockIpoBankShares())} shares. The founder keeps ${money(stockIpoFounderShares())} shares.`,
        `Buying and selling both cost a fee of ${pct(STOCK_AND_TONIC_FEE_RATE)}. The money you pay for shares goes into the company cash. When you sell, the company cash pays you. If the cash does not cover every share you chose, the sale is refused. The share page shows how many shares the cash can cover. A founder who spends the cash leaves less for sales.`,
        `The fair price looks at company cash plus ${STOCK_EARNINGS_MULTIPLE_DAYS} days of recent daily profit, split over the shares. The lowest share price is ${STOCK_PRICE_FLOOR} money. Each player can trade at most ${money(STOCK_MAX_TRADE_QTY)} shares of one title in a day. Buys and sells count together, and the count resets at midnight.`,
        `The founder cannot sell for ${STOCK_FOUNDER_SELL_LOCK_DAYS} days after the company goes on the market, and cannot buy the founder own shares. An automatic dividend amount stays locked for ${STOCK_DIVIDEND_VALUE_LOCK_DAYS} days after each change.`,
      ],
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
          "Company cash needed to go on the market",
          `${money(STOCK_IPO_MIN_CASH)} money`,
          ["STOCK_IPO_MIN_CASH"],
          [STOCK_IPO_MIN_CASH],
        ),
        entry(
          "stock-ipo-age",
          "Company age needed to go on the market",
          `${STOCK_IPO_MIN_AGE_DAYS} days`,
          ["STOCK_IPO_MIN_AGE_DAYS"],
          [STOCK_IPO_MIN_AGE_DAYS],
        ),
        entry(
          "stock-shares",
          "Shares made when a player company goes on the market",
          money(STOCK_IPO_TOTAL_SHARES),
          ["STOCK_IPO_TOTAL_SHARES"],
          [STOCK_IPO_TOTAL_SHARES],
        ),
        entry(
          "stock-bank-share",
          "Shares the game bank keeps",
          `${STOCK_IPO_BANK_SHARE_NUM} out of ${STOCK_IPO_BANK_SHARE_DEN} (${money(stockIpoBankShares())} shares)`,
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
          `The founder keeps ${money(stockIpoFounderShares())} shares.`,
        ),
        entry(
          "stock-fee",
          "Buy fee and sell fee",
          pct(STOCK_AND_TONIC_FEE_RATE),
          ["STOCK_AND_TONIC_FEE_RATE"],
          [STOCK_AND_TONIC_FEE_RATE],
        ),
        entry(
          "stock-founder-lock",
          "Founder cannot sell for",
          `${STOCK_FOUNDER_SELL_LOCK_DAYS} days after the company goes on the market`,
          ["STOCK_FOUNDER_SELL_LOCK_DAYS"],
          [STOCK_FOUNDER_SELL_LOCK_DAYS],
        ),
        entry(
          "stock-founder-buy-own",
          "Founder can buy the founder own shares",
          STOCK_FOUNDER_CAN_BUY_OWN ? "Yes" : "No",
          ["STOCK_FOUNDER_CAN_BUY_OWN"],
          [STOCK_FOUNDER_CAN_BUY_OWN],
        ),
        entry(
          "stock-dividend-lock",
          "Automatic dividend amount stays locked for",
          `${STOCK_DIVIDEND_VALUE_LOCK_DAYS} days after each change`,
          ["STOCK_DIVIDEND_VALUE_LOCK_DAYS"],
          [STOCK_DIVIDEND_VALUE_LOCK_DAYS],
        ),
        entry(
          "stock-earnings-days",
          "Fair price looks at",
          `${STOCK_EARNINGS_MULTIPLE_DAYS} days of recent daily profit`,
          ["STOCK_EARNINGS_MULTIPLE_DAYS"],
          [STOCK_EARNINGS_MULTIPLE_DAYS],
        ),
        entry(
          "stock-ema",
          "Daily profit is smoothed with",
          String(STOCK_NET_EMA_ALPHA),
          ["STOCK_NET_EMA_ALPHA"],
          [STOCK_NET_EMA_ALPHA],
          "This mix keeps yesterday and today from jumping the fair price too hard.",
        ),
        entry(
          "stock-fair-blend",
          "Midnight fair price mix",
          String(STOCK_FAIR_BLEND_ALPHA),
          ["STOCK_FAIR_BLEND_ALPHA"],
          [STOCK_FAIR_BLEND_ALPHA],
        ),
        entry(
          "stock-trade-impact-scale",
          "Trade size that starts to move the price",
          money(STOCK_TRADE_IMPACT_SCALE),
          ["STOCK_TRADE_IMPACT_SCALE"],
          [STOCK_TRADE_IMPACT_SCALE],
          "The price moves by tanh of quantity divided by this size. There is no 2 percent cap on that move.",
        ),
        entry(
          "stock-daily-trade-limit",
          "Shares you can trade of one title in a day",
          money(STOCK_MAX_TRADE_QTY),
          ["STOCK_MAX_TRADE_QTY"],
          [STOCK_MAX_TRADE_QTY],
          "Buys and sells count together. The count resets at midnight.",
        ),
        entry(
          "stock-price-floor",
          "Lowest share price",
          `${STOCK_PRICE_FLOOR} money for each share`,
          ["STOCK_PRICE_FLOOR"],
          [STOCK_PRICE_FLOOR],
        ),
      ],
    },
    {
      id: "entrepeniour",
      title: "Entrepeniour and companies",
      chip: "Company",
      summary:
        "Entrepeniour is where you start a company, hire people, and pay them.",
      guide: [
        `Download Entrepeniour from the Store for ${money(ENTREPENIOUR_PRICE)} money. Starting a company is ${COMPANY_FOUNDING_COST === 0 ? "free" : `${money(COMPANY_FOUNDING_COST)} money`}. A new company starts with ${INITIAL_EMPLOYEE_CAP} worker seats. Each extra seat adds ${EMPLOYEE_CAP_PER_EXTRA_SEAT} workers. The first extra seat costs ${money(SEAT_OPEN_BASE_COST)} money, and each later extra seat costs ${SEAT_OPEN_COST_MULTIPLIER} times the last one. Each seat also costs ${money(SEAT_DAILY_MANAGEMENT_COST)} money each day.`,
        `You can set daily pay for one person from ${money(MIN_EMPLOYEE_DAILY_SALARY)} money upward. There is no game limit on the high side, only a computer number limit. A new worker starts at ${money(DEFAULT_EMPLOYEE_DAILY_SALARY)} money each day. Workers get paid at midnight. If the company cannot pay everyone, nobody is paid that day.`,
        `The smallest money gift into the company is ${money(MIN_COMPANY_INVEST)} money. Moving the main office costs ${money(HQ_MOVE_COST)} money. A company whose main office sits in a nation gets a nation bonus of ${HQ_NATION_MULT} times. If company cash stays below zero for ${COMPANY_NEGATIVE_WARNING_DAYS} days you get a warning. After ${COMPANY_NEGATIVE_CLOSE_DAYS} days below zero, the company closes.`,
        "A worker who logs in on a day gains output. A missed day loses output. Company chat opens from the top bar while you work at a player company.",
      ],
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
          "Cost to start a company",
          COMPANY_FOUNDING_COST === 0
            ? "Free"
            : `${money(COMPANY_FOUNDING_COST)} money`,
          ["COMPANY_FOUNDING_COST"],
          [COMPANY_FOUNDING_COST],
        ),
        entry(
          "entre-initial-cap",
          "Starting worker seats",
          String(INITIAL_EMPLOYEE_CAP),
          ["INITIAL_EMPLOYEE_CAP"],
          [INITIAL_EMPLOYEE_CAP],
        ),
        entry(
          "entre-cap-per-seat",
          "Extra workers from each extra seat",
          String(EMPLOYEE_CAP_PER_EXTRA_SEAT),
          ["EMPLOYEE_CAP_PER_EXTRA_SEAT"],
          [EMPLOYEE_CAP_PER_EXTRA_SEAT],
        ),
        entry(
          "entre-seat-open-base",
          "First extra seat",
          `${money(SEAT_OPEN_BASE_COST)} money`,
          ["SEAT_OPEN_BASE_COST"],
          [SEAT_OPEN_BASE_COST],
        ),
        entry(
          "entre-seat-open-mult",
          "Each later extra seat costs",
          `${SEAT_OPEN_COST_MULTIPLIER} times the last one`,
          ["SEAT_OPEN_COST_MULTIPLIER"],
          [SEAT_OPEN_COST_MULTIPLIER],
        ),
        entry(
          "entre-seat-sample",
          "Example first extra seat",
          `${money(nextSeatOpenCost(1))} money`,
          ["SEAT_OPEN_BASE_COST", "SEAT_OPEN_COST_MULTIPLIER", "nextSeatOpenCost"],
          [nextSeatOpenCost(1)],
        ),
        entry(
          "entre-seat-mgmt",
          "Daily cost for each seat",
          `${money(SEAT_DAILY_MANAGEMENT_COST)} money`,
          ["SEAT_DAILY_MANAGEMENT_COST"],
          [SEAT_DAILY_MANAGEMENT_COST],
        ),
        entry(
          "entre-hq-move",
          "Move the main office",
          `${money(HQ_MOVE_COST)} money`,
          ["HQ_MOVE_COST"],
          [HQ_MOVE_COST],
        ),
        entry(
          "entre-hq-nation-mult",
          "Main office nation bonus",
          `${HQ_NATION_MULT} times`,
          ["HQ_NATION_MULT"],
          [HQ_NATION_MULT],
        ),
        entry(
          "entre-salary-min",
          "Lowest daily pay for one person",
          `${money(MIN_EMPLOYEE_DAILY_SALARY)} money`,
          ["MIN_EMPLOYEE_DAILY_SALARY"],
          [MIN_EMPLOYEE_DAILY_SALARY],
        ),
        entry(
          "entre-salary-max",
          "Highest daily pay for one person",
          "No game limit. Only a computer number limit.",
          ["MAX_EMPLOYEE_DAILY_SALARY"],
          [MAX_EMPLOYEE_DAILY_SALARY],
        ),
        entry(
          "entre-salary-default",
          "Starting daily pay for a worker",
          `${money(DEFAULT_EMPLOYEE_DAILY_SALARY)} money`,
          ["DEFAULT_EMPLOYEE_DAILY_SALARY"],
          [DEFAULT_EMPLOYEE_DAILY_SALARY],
        ),
        entry(
          "entre-income-per-prod",
          "Income scale from worker output",
          String(COMPANY_INCOME_PER_PROD),
          ["COMPANY_INCOME_PER_PROD"],
          [COMPANY_INCOME_PER_PROD],
        ),
        entry(
          "entre-income-exponent",
          "Income curve from worker output",
          String(COMPANY_INCOME_PROD_EXPONENT),
          ["COMPANY_INCOME_PROD_EXPONENT"],
          [COMPANY_INCOME_PROD_EXPONENT],
        ),
        entry(
          "entre-prod-min",
          "Lowest worker output",
          String(EMPLOYEE_PROD_MIN),
          ["EMPLOYEE_PROD_MIN"],
          [EMPLOYEE_PROD_MIN],
        ),
        entry(
          "entre-prod-cap",
          "Usual top worker output",
          String(EMPLOYEE_PROD_BASE_CAP),
          ["EMPLOYEE_PROD_BASE_CAP"],
          [EMPLOYEE_PROD_BASE_CAP],
        ),
        entry(
          "entre-prod-login",
          "Output gained on a day the worker logs in",
          String(EMPLOYEE_PROD_LOGIN_GAIN),
          ["EMPLOYEE_PROD_LOGIN_GAIN"],
          [EMPLOYEE_PROD_LOGIN_GAIN],
        ),
        entry(
          "entre-prod-miss",
          "Output lost on a missed day",
          String(EMPLOYEE_PROD_MISS_LOSS),
          ["EMPLOYEE_PROD_MISS_LOSS"],
          [EMPLOYEE_PROD_MISS_LOSS],
        ),
        entry(
          "entre-prod-overdrive",
          "Extra output gain",
          String(EMPLOYEE_PROD_OVERDRIVE_GAIN),
          ["EMPLOYEE_PROD_OVERDRIVE_GAIN"],
          [EMPLOYEE_PROD_OVERDRIVE_GAIN],
        ),
        entry(
          "entre-invest-min",
          "Smallest money gift into the company",
          `${money(MIN_COMPANY_INVEST)} money`,
          ["MIN_COMPANY_INVEST"],
          [MIN_COMPANY_INVEST],
        ),
        entry(
          "entre-neg-warn",
          "Warning after this many days below zero",
          String(COMPANY_NEGATIVE_WARNING_DAYS),
          ["COMPANY_NEGATIVE_WARNING_DAYS"],
          [COMPANY_NEGATIVE_WARNING_DAYS],
        ),
        entry(
          "entre-neg-close",
          "Company closes after this many days below zero",
          String(COMPANY_NEGATIVE_CLOSE_DAYS),
          ["COMPANY_NEGATIVE_CLOSE_DAYS"],
          [COMPANY_NEGATIVE_CLOSE_DAYS],
        ),
      ],
    },
    {
      id: "figa",
      title: "F.I.G.A.",
      chip: "F.I.G.A.",
      summary:
        "F.I.G.A. is a one button fight. Wait to guard. Tap to strike.",
      guide: [
        `Download F.I.G.A. from the Store. It is free. The fight starts with ${FIGA_COUNTDOWN_LABELS.join(", ")}. If you do not tap, you guard. If you tap, you strike for ${ticksToSeconds(FIGA_ATTACK_TICKS)}, then you are open for ${ticksToSeconds(FIGA_EXPOSED_TICKS)}.`,
        `You start with ${FIGA_PLAYER_MAX_HP} health. The first enemy starts with ${FIGA_ENEMY_BASE_HP} health, and enemy health grows a little each round. One landed strike does ${FIGA_DAMAGE} damage. If the other fighter blocks you ${FIGA_GUARD_BREAK_HITS} times in a row, the guard breaks.`,
        `Win fights to climb levels and score. A fight gives ${FIGA_LEVEL_BASE_POINTS_PER_LEVEL} times the fight level as base points, plus a speed bonus if you finish quickly. The full speed bonus needs a fight of ${ticksToSeconds(FIGA_SPEED_BONUS_FULL_TICKS)} or less. There is no speed bonus if the fight lasts ${ticksToSeconds(FIGA_SPEED_BONUS_ZERO_TICKS)} or more. The best ${FIGA_LEADERBOARD_TOP} scores sit on the board. When first place changes, the new first place gets ${money(FIGA_CHAMPION_PRIZE)} money. The game will save at most ${FIGA_MAX_LEVEL} fights in one run. The fights themselves can keep going.`,
        "The computer fighter is imperfect. Early wins make it a bit sharper. Later wins add less. It reacts, and sometimes it misses when you are open.",
      ],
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
          "Prize when first place changes",
          `${money(FIGA_CHAMPION_PRIZE)} money`,
          ["FIGA_CHAMPION_PRIZE"],
          [FIGA_CHAMPION_PRIZE],
        ),
        entry(
          "figa-leaderboard",
          "Board size",
          `Top ${FIGA_LEADERBOARD_TOP}`,
          ["FIGA_LEADERBOARD_TOP"],
          [FIGA_LEADERBOARD_TOP],
        ),
        entry(
          "figa-points",
          "Base points for a fight",
          `${FIGA_LEVEL_BASE_POINTS_PER_LEVEL} times the fight level`,
          ["FIGA_LEVEL_BASE_POINTS_PER_LEVEL"],
          [FIGA_LEVEL_BASE_POINTS_PER_LEVEL],
        ),
        entry(
          "figa-speed-bonus-frac",
          "Biggest speed bonus",
          `${FIGA_SPEED_BONUS_MAX_FRAC_NUM} out of ${FIGA_SPEED_BONUS_MAX_FRAC_DEN} of the base points`,
          [
            "FIGA_SPEED_BONUS_MAX_FRAC_NUM",
            "FIGA_SPEED_BONUS_MAX_FRAC_DEN",
          ],
          [FIGA_SPEED_BONUS_MAX_FRAC_NUM, FIGA_SPEED_BONUS_MAX_FRAC_DEN],
        ),
        entry(
          "figa-speed-full",
          "Full speed bonus if the fight lasts",
          ticksToSeconds(FIGA_SPEED_BONUS_FULL_TICKS),
          ["FIGA_SPEED_BONUS_FULL_TICKS", "FIGA_TICK_HZ"],
          [FIGA_SPEED_BONUS_FULL_TICKS],
        ),
        entry(
          "figa-speed-zero",
          "No speed bonus if the fight lasts",
          ticksToSeconds(FIGA_SPEED_BONUS_ZERO_TICKS),
          ["FIGA_SPEED_BONUS_ZERO_TICKS", "FIGA_TICK_HZ"],
          [FIGA_SPEED_BONUS_ZERO_TICKS],
        ),
        entry(
          "figa-max-level",
          "Most fights the game will save in one run",
          String(FIGA_MAX_LEVEL),
          ["FIGA_MAX_LEVEL"],
          [FIGA_MAX_LEVEL],
          "The fights themselves can keep going. This is only a save limit.",
        ),
        entry(
          "figa-player-hp",
          "Your health",
          String(FIGA_PLAYER_MAX_HP),
          ["FIGA_PLAYER_MAX_HP"],
          [FIGA_PLAYER_MAX_HP],
        ),
        entry(
          "figa-enemy-hp",
          "First enemy health",
          String(FIGA_ENEMY_BASE_HP),
          ["FIGA_ENEMY_BASE_HP"],
          [FIGA_ENEMY_BASE_HP],
        ),
        entry(
          "figa-enemy-growth",
          "Enemy health growth each round",
          `${FIGA_ENEMY_HP_GROWTH_NUM} / ${FIGA_ENEMY_HP_GROWTH_DEN}`,
          ["FIGA_ENEMY_HP_GROWTH_NUM", "FIGA_ENEMY_HP_GROWTH_DEN"],
          [FIGA_ENEMY_HP_GROWTH_NUM, FIGA_ENEMY_HP_GROWTH_DEN],
        ),
        entry(
          "figa-damage",
          "Damage from one landed strike",
          String(FIGA_DAMAGE),
          ["FIGA_DAMAGE"],
          [FIGA_DAMAGE],
        ),
        entry(
          "figa-attack",
          "Strike time",
          ticksToSeconds(FIGA_ATTACK_TICKS),
          ["FIGA_ATTACK_TICKS", "FIGA_TICK_HZ"],
          [FIGA_ATTACK_TICKS],
        ),
        entry(
          "figa-exposed",
          "Open time after a strike",
          ticksToSeconds(FIGA_EXPOSED_TICKS),
          ["FIGA_EXPOSED_TICKS", "FIGA_TICK_HZ"],
          [FIGA_EXPOSED_TICKS],
        ),
        entry(
          "figa-guard-break",
          "Guard breaks after this many blocked hits in a row",
          String(FIGA_GUARD_BREAK_HITS),
          ["FIGA_GUARD_BREAK_HITS"],
          [FIGA_GUARD_BREAK_HITS],
        ),
        entry(
          "figa-countdown",
          "Start words",
          FIGA_COUNTDOWN_LABELS.join(", "),
          ["FIGA_COUNTDOWN_LABELS"],
          [...FIGA_COUNTDOWN_LABELS],
        ),
        entry(
          "figa-ai-tau",
          "Computer fighter gets harder slowly, first knob",
          String(FIGA_AI_LOG_TAU),
          ["FIGA_AI_LOG_TAU"],
          [FIGA_AI_LOG_TAU],
          "Early wins make the computer a bit sharper. Later wins add less.",
        ),
        entry(
          "figa-ai-kappa",
          "Computer fighter gets harder slowly, second knob",
          String(FIGA_AI_LOG_KAPPA),
          ["FIGA_AI_LOG_KAPPA"],
          [FIGA_AI_LOG_KAPPA],
        ),
        entry(
          "figa-ai-react-easy",
          "Easy computer reaction time",
          `${ticksToSeconds(FIGA_AI_REACT_MIN_TICKS_EASY)} to ${ticksToSeconds(FIGA_AI_REACT_MAX_TICKS_EASY)}`,
          [
            "FIGA_AI_REACT_MIN_TICKS_EASY",
            "FIGA_AI_REACT_MAX_TICKS_EASY",
          ],
          [FIGA_AI_REACT_MIN_TICKS_EASY, FIGA_AI_REACT_MAX_TICKS_EASY],
        ),
        entry(
          "figa-ai-react-hard",
          "Hard computer reaction time",
          `${ticksToSeconds(FIGA_AI_REACT_MIN_TICKS_HARD)} to ${ticksToSeconds(FIGA_AI_REACT_MAX_TICKS_HARD)}`,
          [
            "FIGA_AI_REACT_MIN_TICKS_HARD",
            "FIGA_AI_REACT_MAX_TICKS_HARD",
          ],
          [FIGA_AI_REACT_MIN_TICKS_HARD, FIGA_AI_REACT_MAX_TICKS_HARD],
        ),
        entry(
          "figa-ai-miss-easy",
          "Easy computer miss chance when you are open",
          pct(FIGA_AI_MISS_OPENING_CHANCE_EASY),
          ["FIGA_AI_MISS_OPENING_CHANCE_EASY"],
          [FIGA_AI_MISS_OPENING_CHANCE_EASY],
        ),
        entry(
          "figa-ai-miss-hard",
          "Hard computer miss chance when you are open",
          pct(FIGA_AI_MISS_OPENING_CHANCE_HARD),
          ["FIGA_AI_MISS_OPENING_CHANCE_HARD"],
          [FIGA_AI_MISS_OPENING_CHANCE_HARD],
        ),
      ],
    },
    {
      id: "casyno",
      title: "Casyno",
      chip: "Casyno",
      summary:
        "Casyno is a slot machine with wins from small to large and one jackpot shared by all players.",
      guide: [
        `You can download Casyno for free from the Store after the tutorial. Type any whole bet from ${money(CASYNO_MIN_BET)} to ${money(CASYNO_MAX_BET)} money and press Spin. Each press is one spin. There are no automatic spins.`,
        `Three matching symbols win. The prize is the total you get back, bet included. On average normal wins pay back about ${Math.round(casynoNormalReturn() * 100)} for every 100 bet.`,
        `Of every bet, ${pct(CASYNO_JACKPOT_SHARE)} goes into the shared jackpot and ${pct(1 - CASYNO_JACKPOT_SHARE)} is burned, whether the spin wins or loses.`,
        `Every spin has the same chances, whatever you bet. On average the jackpot comes out once in ${money(CASYNO_JACKPOT_ONE_IN)} spins. The winner takes the whole jackpot, and it starts again from zero. The table lists the normal wins and the jackpot.`,
        "Everyone can see the name of the latest jackpot winner and the amount in Casyno. GlobalNews23 also prints an article about it. Every bet and every win shows in MoneyBank. Only a jackpot sends an alert. Discounts do not apply to bets.",
      ],
      tables: [casynoWinTable],
      entries: [
        entry(
          "casyno-bet",
          "Bet for one spin",
          `${money(CASYNO_MIN_BET)} to ${money(CASYNO_MAX_BET)} money`,
          ["CASYNO_MIN_BET", "CASYNO_MAX_BET"],
          [CASYNO_MIN_BET, CASYNO_MAX_BET],
        ),
        ...CASYNO_WINS.map((win) =>
          entry(
            `casyno-win-${win.symbol}`,
            `Three ${win.symbol === "cherry" ? "cherries" : `${win.symbol}s`}`,
            `${money(win.multiplier)} times the bet`,
            ["CASYNO_WINS"],
            [win.multiplier, win.oneIn],
            `On average 1 spin in ${money(win.oneIn)}.`,
          ),
        ),
        entry(
          "casyno-return",
          "Average paid back by normal wins",
          `about ${pct(casynoNormalReturn())}`,
          ["casynoNormalReturn"],
          [casynoNormalReturn()],
        ),
        entry(
          "casyno-jackpot-share",
          "Share of every bet that goes to the jackpot",
          pct(CASYNO_JACKPOT_SHARE),
          ["CASYNO_JACKPOT_SHARE"],
          [CASYNO_JACKPOT_SHARE],
          `The other ${pct(1 - CASYNO_JACKPOT_SHARE)} is burned.`,
        ),
        entry(
          "casyno-jackpot-chance",
          "Jackpot chance, three crowns",
          `1 in ${money(CASYNO_JACKPOT_ONE_IN)} spins`,
          ["CASYNO_JACKPOT_ONE_IN"],
          [CASYNO_JACKPOT_ONE_IN],
          "The chance is the same for every bet.",
        ),
      ],
    },
    {
      id: "collectible-cards",
      title: "Amarket and collectible cards",
      chip: "Cards",
      summary:
        "Amarket is a free daily shop. Cards, Binder, packs, parts, viruses, and special objects live in BigBlackMarket.",
      guide: [
        `Download Amarket from the Store. It is free. You need BigBlackMarket installed to get cards from play, to open the Binder, to keep shop buys, and to claim set prizes. Each game day Amarket puts ${AMARKET_SHOP_WEEK_CARD_COUNT} cards, ${AMARKET_SHOP_WEEK_COMPONENT_COUNT} parts, and ${AMARKET_SHOP_WEEK_VIRUS_COUNT} virus types on sale. Each slot first picks a band, then one remaining item in that band. The rest stay off the shelf until a later day. The shelf mixes cards, parts, viruses, and special objects. That mixed order stays the same until the next restock. If the day is already open, the shelf stays the same until the next game day.`,
        `Stock is shared by every player. The first buyer takes the piece. Restock uses players connected in the last ${AMARKET_SHOP_CONNECTED_DAYS} days, with at least 1 piece for each card, each part, and each virus type on sale that day. Common cards get ${AMARKET_SHOP_CARD_STOCK_PER_PLAYER.common} for each connected player, uncommon ${AMARKET_SHOP_CARD_STOCK_PER_PLAYER.uncommon}, rare ${AMARKET_SHOP_CARD_STOCK_PER_PLAYER.rare}. Part stock for each connected player is level 1 ${SERVER_COMPONENT_STOCK_PER_PLAYER[1]}, level 2 ${SERVER_COMPONENT_STOCK_PER_PLAYER[2]}, level 3 ${SERVER_COMPONENT_STOCK_PER_PLAYER[3]}, level 4 half, level 5 one quarter. Virus stock is 1 for every ${AMARKET_SHOP_VIRUS_PLAYERS_PER_PIECE} connected players.`,
        `Card band chance for each shop slot is common ${AMARKET_SHOP_CARD_BAND_WEIGHTS.common} percent, uncommon ${AMARKET_SHOP_CARD_BAND_WEIGHTS.uncommon} percent, rare ${AMARKET_SHOP_CARD_BAND_WEIGHTS.rare} percent. Part band chance is level 1 ${AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS[1]} percent, level 2 ${AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS[2]} percent, level 3 ${AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS[3]} percent, level 4 ${AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS[4]} percent, level 5 ${AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS[5]} percent. Virus type chance is ${VIRUS_TYPE_NAMES.data_siphon} ${AMARKET_SHOP_VIRUS_TYPE_WEIGHTS.data_siphon} percent, ${VIRUS_TYPE_NAMES.thin_loot} ${AMARKET_SHOP_VIRUS_TYPE_WEIGHTS.thin_loot} percent, ${VIRUS_TYPE_NAMES.slow_hack} ${AMARKET_SHOP_VIRUS_TYPE_WEIGHTS.slow_hack} percent, ${VIRUS_TYPE_NAMES.dull_hack} ${AMARKET_SHOP_VIRUS_TYPE_WEIGHTS.dull_hack} percent, ${VIRUS_TYPE_NAMES.cash_siphon} ${AMARKET_SHOP_VIRUS_TYPE_WEIGHTS.cash_siphon} percent.`,
        `On Amarket, each virus shows as a USB stick that turns in the shop and in the detail page. A virus price is ${money(AMARKET_SHOP_VIRUS_PRICE_PER_CREATE_DAY)} money for each creation day of that type. The price table lists the cards, the parts, the viruses, and the rare extras.`,
        `There are ${VANITY_SPECIALS.length} special objects. Each game day, each one has 1 chance in ${money(VANITY_SPECIAL_DAILY_ONE_IN)} to appear on Amarket, with stock ${VANITY_SPECIAL_STOCK} and price ${money(VANITY_SPECIAL_PRICE)} money. Some are shown in three dimensions, some as a picture. You can sell them, send them with Mail, put them on the UserFaces showcase, and camouflage a virus onto them.`,
        `There are ${VANITY_ULTRA_CARDS.length} ultra rare cards: ${VANITY_ULTRA_CARDS.map((card) => card.name).join(", ")}. Each game day there is a ${pct(VANITY_ULTRA_CARD_CHANCE, 2)} chance that one of them appears on Amarket, in the Cards tab, beside the ${AMARKET_SHOP_WEEK_CARD_COUNT} regular cards. When one appears, stock is ${VANITY_ULTRA_CARD_STOCK} and the price is ${money(VANITY_ULTRA_CARD_PRICE)} money. They do not sit in the five Binder sets, and they do not come from play drops. If you own a card, the detail page in BigBlackMarket tilts it, and View card opens it in three dimensions. Series cards and ultra rare cards both use that view. An ultra rare card also has a strong effect on the detail page.`,
        `While you play, some actions can drop a card, at 1 in ${AMARKET_PLAY_DROP_ONE_IN}. A finished virus craft can drop a card too. When a card drops, it is common ${AMARKET_PLAY_RARITY_WEIGHTS.common} percent, uncommon ${AMARKET_PLAY_RARITY_WEIGHTS.uncommon} percent, rare ${AMARKET_PLAY_RARITY_WEIGHTS.rare} percent. Inventory shows only the cards you own. The Binder in Inventory lists each series and the cards still missing. When a set is complete, you get the prize, even if the last card arrived from Amarket or Mail, and even if you open the Binder after the set was already complete. Each card in the set loses one copy, so you can fill the set again.`,
        "Buy cards in Amarket, from players, or from a Bounty. Packs from Missions stay closed until you open them in Inventory. You can sell, mail, or camouflage a closed pack. Suggested prices look at recent sales, and fall back to a floor when there are not enough sales.",
      ],
      tables: [amarketPriceTable, seriesTable],
      entries: [
        entry(
          "amarket-prize-common",
          "Prize for a common set",
          `${money(AMARKET_SERIES_PRIZE_COMMON)} money`,
          ["AMARKET_SERIES_PRIZE_COMMON"],
          [AMARKET_SERIES_PRIZE_COMMON],
        ),
        entry(
          "amarket-prize-uncommon",
          "Prize for an uncommon set",
          `${money(AMARKET_SERIES_PRIZE_UNCOMMON)} money`,
          ["AMARKET_SERIES_PRIZE_UNCOMMON"],
          [AMARKET_SERIES_PRIZE_UNCOMMON],
        ),
        entry(
          "amarket-prize-rare",
          "Prize for a rare set",
          `${money(AMARKET_SERIES_PRIZE_RARE)} money`,
          ["AMARKET_SERIES_PRIZE_RARE"],
          [AMARKET_SERIES_PRIZE_RARE],
        ),
        entry(
          "amarket-play-drop",
          "Chance to get a card while playing",
          `1 in ${AMARKET_PLAY_DROP_ONE_IN}`,
          ["AMARKET_PLAY_DROP_CHANCE", "AMARKET_PLAY_DROP_ONE_IN"],
          [AMARKET_PLAY_DROP_CHANCE, AMARKET_PLAY_DROP_ONE_IN],
          "This needs BigBlackMarket installed. A finished virus craft can drop a card too.",
        ),
        entry(
          "amarket-play-weights",
          "When a card drops, the rarity chances are",
          `common ${AMARKET_PLAY_RARITY_WEIGHTS.common} percent, uncommon ${AMARKET_PLAY_RARITY_WEIGHTS.uncommon} percent, rare ${AMARKET_PLAY_RARITY_WEIGHTS.rare} percent`,
          ["AMARKET_PLAY_RARITY_WEIGHTS"],
          [
            AMARKET_PLAY_RARITY_WEIGHTS.common,
            AMARKET_PLAY_RARITY_WEIGHTS.uncommon,
            AMARKET_PLAY_RARITY_WEIGHTS.rare,
          ],
        ),
        entry(
          "amarket-shop-restock",
          "Amarket restocks",
          `Every game day, from players connected in the last ${AMARKET_SHOP_CONNECTED_DAYS} days`,
          ["AMARKET_SHOP_CONNECTED_DAYS"],
          [AMARKET_SHOP_CONNECTED_DAYS],
          "Stock is at least 1 for each card, each part, and each virus type on sale that day. The shop opens every game day.",
        ),
        entry(
          "amarket-shop-week-assortment",
          "Amarket puts on sale each game day",
          `${AMARKET_SHOP_WEEK_CARD_COUNT} cards, ${AMARKET_SHOP_WEEK_COMPONENT_COUNT} parts, and ${AMARKET_SHOP_WEEK_VIRUS_COUNT} virus types`,
          [
            "AMARKET_SHOP_WEEK_CARD_COUNT",
            "AMARKET_SHOP_WEEK_COMPONENT_COUNT",
            "AMARKET_SHOP_WEEK_VIRUS_COUNT",
          ],
          [
            AMARKET_SHOP_WEEK_CARD_COUNT,
            AMARKET_SHOP_WEEK_COMPONENT_COUNT,
            AMARKET_SHOP_WEEK_VIRUS_COUNT,
          ],
          "Each slot first picks a band, then one remaining item in that band. The other cards, parts, and virus types stay off the shelf until a later day. An ultra rare card, if it appears, sits beside those cards.",
        ),
        entry(
          "amarket-shop-card-bands",
          "Amarket card band chance for each shop slot",
          `common ${AMARKET_SHOP_CARD_BAND_WEIGHTS.common} percent, uncommon ${AMARKET_SHOP_CARD_BAND_WEIGHTS.uncommon} percent, rare ${AMARKET_SHOP_CARD_BAND_WEIGHTS.rare} percent`,
          ["AMARKET_SHOP_CARD_BAND_WEIGHTS"],
          [
            AMARKET_SHOP_CARD_BAND_WEIGHTS.common,
            AMARKET_SHOP_CARD_BAND_WEIGHTS.uncommon,
            AMARKET_SHOP_CARD_BAND_WEIGHTS.rare,
          ],
        ),
        entry(
          "amarket-shop-part-bands",
          "Amarket part band chance for each shop slot",
          `level 1 ${AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS[1]} percent, level 2 ${AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS[2]} percent, level 3 ${AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS[3]} percent, level 4 ${AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS[4]} percent, level 5 ${AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS[5]} percent`,
          ["AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS"],
          [
            AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS[1],
            AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS[2],
            AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS[3],
            AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS[4],
            AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS[5],
          ],
        ),
        entry(
          "amarket-shop-virus-bands",
          "Amarket virus type chance for each shop slot",
          `${VIRUS_TYPE_NAMES.data_siphon} ${AMARKET_SHOP_VIRUS_TYPE_WEIGHTS.data_siphon} percent, ${VIRUS_TYPE_NAMES.thin_loot} ${AMARKET_SHOP_VIRUS_TYPE_WEIGHTS.thin_loot} percent, ${VIRUS_TYPE_NAMES.slow_hack} ${AMARKET_SHOP_VIRUS_TYPE_WEIGHTS.slow_hack} percent, ${VIRUS_TYPE_NAMES.dull_hack} ${AMARKET_SHOP_VIRUS_TYPE_WEIGHTS.dull_hack} percent, ${VIRUS_TYPE_NAMES.cash_siphon} ${AMARKET_SHOP_VIRUS_TYPE_WEIGHTS.cash_siphon} percent`,
          ["AMARKET_SHOP_VIRUS_TYPE_WEIGHTS"],
          [
            AMARKET_SHOP_VIRUS_TYPE_WEIGHTS.data_siphon,
            AMARKET_SHOP_VIRUS_TYPE_WEIGHTS.thin_loot,
            AMARKET_SHOP_VIRUS_TYPE_WEIGHTS.slow_hack,
            AMARKET_SHOP_VIRUS_TYPE_WEIGHTS.dull_hack,
            AMARKET_SHOP_VIRUS_TYPE_WEIGHTS.cash_siphon,
          ],
        ),
        entry(
          "amarket-store-prices",
          "Amarket card prices",
          `common ${money(AMARKET_SHOP_PRICE_COMMON)}, uncommon ${money(AMARKET_SHOP_PRICE_UNCOMMON)}, rare ${money(AMARKET_SHOP_PRICE_RARE)}`,
          [
            "AMARKET_SHOP_PRICE_COMMON",
            "AMARKET_SHOP_PRICE_UNCOMMON",
            "AMARKET_SHOP_PRICE_RARE",
          ],
          [
            AMARKET_SHOP_PRICE_COMMON,
            AMARKET_SHOP_PRICE_UNCOMMON,
            AMARKET_SHOP_PRICE_RARE,
          ],
        ),
        entry(
          "amarket-shop-card-stock",
          "Daily card stock for each card on sale",
          `common ${AMARKET_SHOP_CARD_STOCK_PER_PLAYER.common} for each connected player, uncommon ${AMARKET_SHOP_CARD_STOCK_PER_PLAYER.uncommon}, rare ${AMARKET_SHOP_CARD_STOCK_PER_PLAYER.rare}`,
          ["AMARKET_SHOP_CARD_STOCK_PER_PLAYER"],
          [
            AMARKET_SHOP_CARD_STOCK_PER_PLAYER.common,
            AMARKET_SHOP_CARD_STOCK_PER_PLAYER.uncommon,
            AMARKET_SHOP_CARD_STOCK_PER_PLAYER.rare,
          ],
        ),
        entry(
          "amarket-shop-part-stock",
          "Daily part stock for each part on sale",
          `level 1 ${SERVER_COMPONENT_STOCK_PER_PLAYER[1]}, level 2 ${SERVER_COMPONENT_STOCK_PER_PLAYER[2]}, level 3 ${SERVER_COMPONENT_STOCK_PER_PLAYER[3]}, level 4 half, level 5 one quarter, for each connected player`,
          ["SERVER_COMPONENT_STOCK_PER_PLAYER"],
          [
            SERVER_COMPONENT_STOCK_PER_PLAYER[1],
            SERVER_COMPONENT_STOCK_PER_PLAYER[2],
            SERVER_COMPONENT_STOCK_PER_PLAYER[3],
            SERVER_COMPONENT_STOCK_PER_PLAYER[4],
            SERVER_COMPONENT_STOCK_PER_PLAYER[5],
          ],
        ),
        entry(
          "amarket-shop-part-prices",
          "Server part prices",
          `level 1 ${money(SERVER_COMPONENT_PRICES[1]!)}, level 2 ${money(SERVER_COMPONENT_PRICES[2]!)}, level 3 ${money(SERVER_COMPONENT_PRICES[3]!)}, level 4 ${money(SERVER_COMPONENT_PRICES[4]!)}, level 5 ${money(SERVER_COMPONENT_PRICES[5]!)}`,
          ["SERVER_COMPONENT_PRICES"],
          [
            SERVER_COMPONENT_PRICES[1]!,
            SERVER_COMPONENT_PRICES[2]!,
            SERVER_COMPONENT_PRICES[3]!,
            SERVER_COMPONENT_PRICES[4]!,
            SERVER_COMPONENT_PRICES[5]!,
          ],
        ),
        entry(
          "amarket-shop-virus",
          "Amarket virus price and stock for each virus type on sale",
          `${money(AMARKET_SHOP_VIRUS_PRICE_PER_CREATE_DAY)} money for each creation day: ${VIRUS_TYPE_IDS.map((id) => `${VIRUS_TYPE_NAMES[id]} ${money(amarketShopVirusPrice(id))}`).join(", ")}. Stock: 1 for every ${AMARKET_SHOP_VIRUS_PLAYERS_PER_PIECE} connected players`,
          [
            "AMARKET_SHOP_VIRUS_PRICE_PER_CREATE_DAY",
            "VIRUS_CREATE_MS",
            "AMARKET_SHOP_VIRUS_PLAYERS_PER_PIECE",
          ],
          [
            AMARKET_SHOP_VIRUS_PRICE_PER_CREATE_DAY,
            ...VIRUS_TYPE_IDS.map((id) => VIRUS_CREATE_MS[id]),
            ...VIRUS_TYPE_IDS.map((id) => amarketShopVirusPrice(id)),
            AMARKET_SHOP_VIRUS_PLAYERS_PER_PIECE,
          ],
        ),
        entry(
          "amarket-suggest-window",
          "Suggested price looks at",
          `The last ${AMARKET_SUGGESTED_SALES_WINDOW} sales. If there are fewer than ${AMARKET_SUGGESTED_MIN_SALES} sales, the floor price is used.`,
          ["AMARKET_SUGGESTED_SALES_WINDOW", "AMARKET_SUGGESTED_MIN_SALES"],
          [AMARKET_SUGGESTED_SALES_WINDOW, AMARKET_SUGGESTED_MIN_SALES],
        ),
        entry(
          "amarket-suggest-floors",
          "Suggested floor prices",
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
          "Card list and card Bounty stay up for",
          `${AMARKET_CARD_LISTING_TTL_DAYS} days`,
          ["AMARKET_CARD_LISTING_TTL_DAYS", "MARKET_LISTING_TTL_DAYS"],
          [AMARKET_CARD_LISTING_TTL_DAYS],
        ),
        entry(
          "amarket-fee",
          "Card trade fee on each side",
          pct(BIG_BLACK_MARKET_FEE_RATE),
          ["BIG_BLACK_MARKET_FEE_RATE"],
          [BIG_BLACK_MARKET_FEE_RATE],
        ),
        entry(
          "amarket-series-count",
          "Number of sets",
          String(AMARKET_SERIES.length),
          ["AMARKET_SERIES"],
          [AMARKET_SERIES.length],
        ),
        ...amarketSeriesEntries,
        entry(
          "vanity-special-count",
          "Special objects",
          String(VANITY_SPECIALS.length),
          ["VANITY_SPECIALS"],
          [VANITY_SPECIALS.length],
          `Each game day each special object has 1 chance in ${money(VANITY_SPECIAL_DAILY_ONE_IN)} to appear, with stock ${VANITY_SPECIAL_STOCK} and price ${money(VANITY_SPECIAL_PRICE)} money.`,
        ),
        entry(
          "vanity-special-chance",
          "Chance that one special object appears on a game day",
          `1 in ${money(VANITY_SPECIAL_DAILY_ONE_IN)}`,
          ["VANITY_SPECIAL_DAILY_ONE_IN"],
          [VANITY_SPECIAL_DAILY_ONE_IN],
        ),
        entry(
          "vanity-special-stock",
          "Stock of a special object when it appears",
          String(VANITY_SPECIAL_STOCK),
          ["VANITY_SPECIAL_STOCK"],
          [VANITY_SPECIAL_STOCK],
        ),
        entry(
          "vanity-special-price",
          "Price of a special object",
          `${money(VANITY_SPECIAL_PRICE)} money`,
          ["VANITY_SPECIAL_PRICE"],
          [VANITY_SPECIAL_PRICE],
        ),
        entry(
          "vanity-ultra-count",
          "Ultra rare cards",
          String(VANITY_ULTRA_CARDS.length),
          ["VANITY_ULTRA_CARDS"],
          [VANITY_ULTRA_CARDS.length],
          VANITY_ULTRA_CARDS.map((card) => card.name).join(", "),
        ),
        entry(
          "vanity-ultra-chance",
          "Chance that an ultra rare card appears on a game day",
          pct(VANITY_ULTRA_CARD_CHANCE, 2),
          ["VANITY_ULTRA_CARD_CHANCE"],
          [VANITY_ULTRA_CARD_CHANCE],
        ),
        entry(
          "vanity-ultra-stock",
          "Stock of an ultra rare card when it appears",
          String(VANITY_ULTRA_CARD_STOCK),
          ["VANITY_ULTRA_CARD_STOCK"],
          [VANITY_ULTRA_CARD_STOCK],
        ),
        entry(
          "vanity-ultra-price",
          "Price of an ultra rare card",
          `${money(VANITY_ULTRA_CARD_PRICE)} money`,
          ["VANITY_ULTRA_CARD_PRICE"],
          [VANITY_ULTRA_CARD_PRICE],
        ),
      ],
    },
    {
      id: "userfaces",
      title: "UserFaces",
      chip: "UserFaces",
      summary:
        "UserFaces is your public name, your chat, and the showcase of things you want other players to see.",
      guide: [
        "UserFaces is already on the home screen. Pick a public name, then search for people, send messages, and open profiles. Home shows showcase posts when someone adds an item. You can tap a heart on a post.",
        "A player profile has two tabs: Data and Photos. Without a successful Spy, the Data tab stays open, but the hidden stats stay scrambled and unread. After Spy, you see a frozen picture of those facts, including the ServerHub upgrades. Spy again in H4CK if you want a newer picture. You always see your own Data tab.",
        "Photos shows the showcase. Anyone who opens the profile can see those photos, even without Spy. To add, press Add to showcase in your Photos, or Add to your showcase on Home. You see your inventory and can select several items at once: data, cards, viruses, packs, server parts, and special objects. Locked, listed, and reserved items are not shown. Each item leaves your inventory and stays locked until you remove it from Photos. It then appears in Photos, and a post appears on Home.",
        "While an item is on the showcase, sale, Mail, virus camouflage, theft, and trades cannot touch it. You cannot unlock showcased data. A Steal copies new data and does not take the showcased copy. Police can still seize showcased data that is not in Backup.",
      ],
      entries: [
        entry(
          "userfaces-tabs",
          "Player profile tabs",
          "Data and Photos",
          ["VANITY_SPECIALS"],
          ["data-photos"],
          "Home shows showcase posts with a heart.",
        ),
        entry(
          "userfaces-data-spy",
          "Data tab without Spy",
          "Scrambled until Spy succeeds in H4CK",
          ["SPY_SUCCESS_BONUS"],
          [SPY_SUCCESS_BONUS],
          "You see your own Data tab. Other players see scrambled facts until Spy works.",
        ),
        entry(
          "userfaces-showcase-lock",
          "Item on the showcase",
          "Leaves inventory and stays locked",
          ["VANITY_SPECIAL_PRICE"],
          [VANITY_SPECIAL_PRICE],
          "Remove it from Photos to put it back in inventory. Sale, Mail, virus, theft, and trades cannot touch it while it is shown.",
        ),
      ],
    },
    {
      id: "workworkwork",
      title: "WorkWorkWork",
      chip: "Jobs",
      summary:
        "WorkWorkWork is the job board. Take a job, log in, and get paid.",
      guide: [
        `Download WorkWorkWork from the Store for ${money(WORKWORKWORK_PRICE)} money. Gambero can open it for free during the tutorial. Pick one game job, or work at a player company. You cannot do both at once. The table lists the game jobs, the daily pay, and the extra help when the job has one.`,
        `If you miss a day, you may still get ${pct(SALARY_PARTIAL_RATE)} of the pay, for up to ${SALARY_ABSENCE_CAP_DAYS} missed days. After that, missed days pay nothing until you log in again. The Gambero tutorial job step finishes with any current job, even a job at another player company.`,
      ],
      tables: [jobTable],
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
          "Pay after a missed day",
          pct(SALARY_PARTIAL_RATE),
          ["SALARY_PARTIAL_RATE"],
          [SALARY_PARTIAL_RATE],
        ),
        entry(
          "www-absence-cap",
          "Missed days that can still pay a part",
          `${SALARY_ABSENCE_CAP_DAYS} days`,
          ["SALARY_ABSENCE_CAP_DAYS"],
          [SALARY_ABSENCE_CAP_DAYS],
        ),
      ],
    },
    {
      id: "world",
      title: "World",
      chip: "World",
      summary:
        "The world has nations and world companies. Players can also start their own companies.",
      guide: [
        `There are ${WORLD_NATION_LIST.length} nations. Each nation has one world company that sits there. Two more world companies have no nation seat: SoftPay Inc. and QuickLoan Co. That makes ${worldCompanyCount} world companies in all. Stock&Tonic lists all of these world companies, plus player companies that go on the market. You can still hack a world company with no nation seat and buy its shares.`,
        "GlobalNews23 has three pages: Headlines, Map, and Nations. The map can color nations by alliances or by products. A nation page shows what that nation likes, a short history, and its live allies, friends, and enemies. Allies, friends, indifferent nations, and enemies come from how alike their likes are. The same pair always has the same relation in both directions. There is no cap on how many friends a nation can have.",
        "The first table lists the nations, their size, how hard they are to hack, and what they hold at the start. The second table lists the world companies.",
      ],
      tables: [nationTable, companyTable],
      entries: [
        entry(
          "world-nation-count",
          "Nations",
          String(WORLD_NATION_LIST.length),
          ["WORLD_NATION_LIST"],
          [WORLD_NATION_LIST.length],
        ),
        entry(
          "world-company-count",
          "World companies with a nation seat",
          String(WORLD_NPC_COMPANY_LIST.length),
          ["WORLD_NPC_COMPANY_LIST"],
          [WORLD_NPC_COMPANY_LIST.length],
        ),
        entry(
          "world-company-total",
          "All world companies",
          String(worldCompanyCount),
          ["NPC_COMPANY_LABELS", "WORLD_NPC_COMPANY_LIST"],
          [worldCompanyCount],
          "This count includes the two world companies that have no nation seat.",
        ),
        ...nationEntries,
        ...companyEntries,
        ...extraCompanyEntries,
      ],
    },
    {
      id: "syndicate",
      title: "Syndicate Coordinator",
      chip: "Syndicate",
      summary:
        "A syndicate is a hacker crew. You share a vault, attack together, and chat.",
      guide: [
        `Download Syndicate Coordinator from the Store for ${money(SYNDICATE_COORDINATOR_PRICE)} money. Then pay ${money(SYNDICATE_CREATE_COST)} money from your own wallet to start a crew, or search and ask to join. A crew can have up to ${SYNDICATE_MAX_MEMBERS} members. The leader or the Vice can accept or refuse a join request. After leaving or being kicked, you wait ${msToHours(SYNDICATE_LEAVE_COOLDOWN_MS)} before you can join another crew.`,
        `Group attacks need empty seats. A company group attack uses ${SYNDICATE_GROUP_ATTACK_SLOTS_COMPANY} seats. A nation group attack uses ${SYNDICATE_GROUP_ATTACK_SLOTS_NATION} seats. Group attacks can be a Steal or a Scam. After every seat is filled, the crew waits ${msToHours(SYNDICATE_GROUP_ATTACK_PREP_MS)}. At most ${SYNDICATE_MAX_CONCURRENT_GROUP_ATTACKS} group attacks can be open at once, including more than one on the same target.`,
        `A group Steal copies ${SYNDICATE_GROUP_STEAL_QTY_MIN} to ${SYNDICATE_GROUP_STEAL_QTY_MAX} data into the syndicate inventory, not onto your own Disk. A group Scam uses all the shared data on that target, up to the Scam limit. It takes the same share of money as a Scam in H4CK, and the same daily limit on a new player. Player companies and nations lose that money. World companies keep theirs. Group attacks do not finish Missions jobs.`,
        `Crew upgrades are paid from the vault. The first combat upgrade costs ${money(SYNDICATE_UPGRADE_COMBAT_BASE_COST)} money, then ${SYNDICATE_UPGRADE_COST_MULT} times more, up to level ${SYNDICATE_UPGRADE_MAX_LEVEL}. Quiet Channel follows the same price growth. The biggest purchase discount from the syndicate plus Accountant is ${pct(SYNDICATE_DISCOUNT_CAP)}. Cipher chat opens from the top bar while you are in a crew. Crew chat keeps ${SYNDICATE_CHAT_HISTORY_BASE} messages, plus ${SYNDICATE_CHAT_HISTORY_PER_QUIET_LEVEL} for each Quiet Channel level. Unread crew messages stay on the Cipher icon, not on the Messages tray.`,
      ],
      entries: [
        entry(
          "syn-unlock",
          "Store unlock",
          `${money(SYNDICATE_COORDINATOR_PRICE)} money`,
          ["SYNDICATE_COORDINATOR_PRICE"],
          [SYNDICATE_COORDINATOR_PRICE],
        ),
        entry(
          "syn-create-cost",
          "Start a syndicate",
          `${money(SYNDICATE_CREATE_COST)} money from your wallet`,
          ["SYNDICATE_CREATE_COST"],
          [SYNDICATE_CREATE_COST],
        ),
        entry(
          "syn-max-members",
          "Most members in one syndicate",
          String(SYNDICATE_MAX_MEMBERS),
          ["SYNDICATE_MAX_MEMBERS"],
          [SYNDICATE_MAX_MEMBERS],
        ),
        entry(
          "syn-leave-cooldown",
          "Wait after leaving or being kicked",
          msToHours(SYNDICATE_LEAVE_COOLDOWN_MS),
          ["SYNDICATE_LEAVE_COOLDOWN_MS"],
          [SYNDICATE_LEAVE_COOLDOWN_MS],
          "You cannot join another syndicate until this wait ends.",
        ),
        entry(
          "syn-slots-company",
          "Seats in a company group attack",
          String(SYNDICATE_GROUP_ATTACK_SLOTS_COMPANY),
          ["SYNDICATE_GROUP_ATTACK_SLOTS_COMPANY"],
          [SYNDICATE_GROUP_ATTACK_SLOTS_COMPANY],
        ),
        entry(
          "syn-slots-nation",
          "Seats in a nation group attack",
          String(SYNDICATE_GROUP_ATTACK_SLOTS_NATION),
          ["SYNDICATE_GROUP_ATTACK_SLOTS_NATION"],
          [SYNDICATE_GROUP_ATTACK_SLOTS_NATION],
        ),
        entry(
          "syn-max-attacks",
          "Most group attacks open at once",
          String(SYNDICATE_MAX_CONCURRENT_GROUP_ATTACKS),
          ["SYNDICATE_MAX_CONCURRENT_GROUP_ATTACKS"],
          [SYNDICATE_MAX_CONCURRENT_GROUP_ATTACKS],
        ),
        entry(
          "syn-prep",
          "Wait after every seat is filled",
          msToHours(SYNDICATE_GROUP_ATTACK_PREP_MS),
          ["SYNDICATE_GROUP_ATTACK_PREP_MS"],
          [SYNDICATE_GROUP_ATTACK_PREP_MS],
        ),
        entry(
          "syn-steal-qty",
          "Data from a group Steal",
          `${SYNDICATE_GROUP_STEAL_QTY_MIN} to ${SYNDICATE_GROUP_STEAL_QTY_MAX}`,
          ["SYNDICATE_GROUP_STEAL_QTY_MIN", "SYNDICATE_GROUP_STEAL_QTY_MAX"],
          [SYNDICATE_GROUP_STEAL_QTY_MIN, SYNDICATE_GROUP_STEAL_QTY_MAX],
          "This data goes to the syndicate inventory, not to your own Disk.",
        ),
        entry(
          "syn-discount-cap",
          "Biggest purchase discount from syndicate plus Accountant",
          pct(SYNDICATE_DISCOUNT_CAP),
          ["SYNDICATE_DISCOUNT_CAP"],
          [SYNDICATE_DISCOUNT_CAP],
        ),
        entry(
          "syn-upgrade-combat",
          "First combat upgrade from the vault",
          `${money(SYNDICATE_UPGRADE_COMBAT_BASE_COST)} money, then ${SYNDICATE_UPGRADE_COST_MULT} times more, up to level ${SYNDICATE_UPGRADE_MAX_LEVEL}`,
          [
            "SYNDICATE_UPGRADE_COMBAT_BASE_COST",
            "SYNDICATE_UPGRADE_COST_MULT",
            "SYNDICATE_UPGRADE_MAX_LEVEL",
          ],
          [
            SYNDICATE_UPGRADE_COMBAT_BASE_COST,
            SYNDICATE_UPGRADE_COST_MULT,
            SYNDICATE_UPGRADE_MAX_LEVEL,
          ],
        ),
        entry(
          "syn-upgrade-cosmetic",
          "First Quiet Channel upgrade from the vault",
          `${money(SYNDICATE_UPGRADE_COSMETIC_BASE_COST)} money, then ${SYNDICATE_UPGRADE_COST_MULT} times more, up to level ${SYNDICATE_UPGRADE_MAX_LEVEL}`,
          [
            "SYNDICATE_UPGRADE_COSMETIC_BASE_COST",
            "SYNDICATE_UPGRADE_COST_MULT",
            "SYNDICATE_UPGRADE_MAX_LEVEL",
          ],
          [
            SYNDICATE_UPGRADE_COSMETIC_BASE_COST,
            SYNDICATE_UPGRADE_COST_MULT,
            SYNDICATE_UPGRADE_MAX_LEVEL,
          ],
        ),
        entry(
          "syn-chat-history",
          "Crew chat keeps",
          `${SYNDICATE_CHAT_HISTORY_BASE} messages, plus ${SYNDICATE_CHAT_HISTORY_PER_QUIET_LEVEL} for each Quiet Channel level`,
          [
            "SYNDICATE_CHAT_HISTORY_BASE",
            "SYNDICATE_CHAT_HISTORY_PER_QUIET_LEVEL",
          ],
          [
            SYNDICATE_CHAT_HISTORY_BASE,
            SYNDICATE_CHAT_HISTORY_PER_QUIET_LEVEL,
          ],
          "Unread crew messages stay on the Cipher icon, not on the Messages tray.",
        ),
        entry(
          "company-chat-history",
          "Company chat keeps",
          String(COMPANY_CHAT_HISTORY_LIMIT),
          ["COMPANY_CHAT_HISTORY_LIMIT", "SYNDICATE_CHAT_HISTORY_BASE"],
          [COMPANY_CHAT_HISTORY_LIMIT],
          "Unread company messages stay on the company icon, not on the Messages tray.",
        ),
        entry(
          "company-chat-max",
          "Longest company chat message",
          String(COMPANY_CHAT_MESSAGE_MAX),
          ["COMPANY_CHAT_MESSAGE_MAX", "CHAT_MESSAGE_MAX"],
          [COMPANY_CHAT_MESSAGE_MAX],
        ),
      ],
    },
    {
      id: "progression",
      title: "Progress, Interception, and Missions",
      chip: "Progress",
      summary:
        "Failed hacks raise Interception. Police can lock you. Missions give jobs after the tutorial.",
      guide: [
        `When a hack fails, Interception goes up. The rise sits between a low number and a high number. A harder fail sits closer to the high number. Against people the rise is ${pct(INTERCEPTION_FAIL_PERSON_MIN)} to ${pct(INTERCEPTION_FAIL_PERSON_MAX)}. Against companies it is ${pct(INTERCEPTION_FAIL_COMPANY_MIN)} to ${pct(INTERCEPTION_FAIL_COMPANY_MAX)}. Against nations it is ${pct(INTERCEPTION_FAIL_NATION_MIN)} to ${pct(INTERCEPTION_FAIL_NATION_MAX)}. A failed Counter-hack does not raise Interception. If nothing else happens, Interception falls back to zero in ${msToDays(TRACKING_DECAY_MS)}. Lay Low makes this wait shorter.`,
        `If Interception gets high enough, police can lock you and take data that is not backed up, including data in camouflage and data on the UserFaces showcase. The lock starts at ${msToMinutes(POLICE_LOCK_BASE_MS)}, grows by ${msToMinutes(POLICE_LOCK_PER_10_DATA_MS)} for each 10 data taken, and cannot last longer than ${msToHours(POLICE_LOCK_CAP_MS)}. After a raid, Interception falls to ${pct(TRACKING_AFTER_POLICE)}. Burner Identity can lower this leftover amount. Backup copies stay.`,
        `Dead Drop Donut costs ${money(DEAD_DROP_DONUT_PRICE)} money in the Store. It has four upgrades: Log Wipe, Zombie Proxies, Lay Low, and Burner Identity. Each upgrade goes up to level ${DEAD_DROP_DONUT_MAX_LEVEL}. Each level cuts the matching effect by ${pct(DEAD_DROP_DONUT_REDUCTION_PER_LEVEL)}, so at the highest level half of the original effect is still left. The upgrades stay even if you remove the app. You need the app to buy more. Level prices are the same for all four upgrades: ${DEAD_DROP_DONUT_LEVEL_COSTS.map((c) => money(c)).join(", ")} money.`,
        `Gambero ends the tutorial with a last prize of ${money(GAMBERO_FINAL_MISSION_REWARD)} money, then opens Missions. Missions is free. There are ${MISSIONS_DAILY_COUNT} daily jobs and ${MISSIONS_WEEKLY_COUNT} weekly jobs, each group on its own page. Each job pays its own prize. A daily prize is 1/${MISSIONS_DAILY_REWARD_DIVISOR} of the cheapest ServerHub upgrade you can buy now. A weekly prize is ${MISSIONS_WEEKLY_REWARD_NUMERATOR}/${MISSIONS_WEEKLY_REWARD_DENOMINATOR} of that same cheapest upgrade, rounded. Finish all ${MISSIONS_DAILY_COUNT} daily jobs to get a ${missionsPackLabel(MISSIONS_DAILY_BONUS_PACK)}, and all ${MISSIONS_WEEKLY_COUNT} weekly jobs to get a ${missionsPackLabel(MISSIONS_WEEKLY_BONUS_PACK)}. The prize packs arrive closed.`,
        `The daily jobs ask for different actions on different targets. An action repeats only when there are not enough actions you can do. A daily job can also ask you to send a card or at least ${MISSIONS_TRADE_DATA_MIN} data to any player with Mail, or to buy a card on Amarket or BigBlackMarket, or to buy at least ${MISSIONS_TRADE_DATA_MIN} data. You only get these jobs when you can do them. Shop buys, player lists, and infected objects count. Bounties do not count. All of the data must go in a single Mail or come from a single purchase.`,
        "A job that asks for a hack finishes when that hack succeeds. A steal from DataCrawlers does not finish a job. A successful hack from AIHelpers does finish a job. Daily jobs, and weekly jobs with two targets, pick targets a little above your Firewall. A hard weekly job picks a stronger target. When too few targets fit, the closest ones fill the gap.",
      ],
      tables: [
        table(
          "dead-drop-prices",
          "Dead Drop Donut level prices, same for all four upgrades",
          ["Level", "Price"],
          DEAD_DROP_DONUT_LEVEL_COSTS.map((cost, index) => [
            String(index + 1),
            `${money(cost)} money`,
          ]),
        ),
      ],
      entries: [
        entry(
          "prog-intercept-formula",
          "How a failed hack raises Interception",
          "The rise sits between a low number and a high number. A harder fail sits closer to the high number.",
          ["interceptionFailBump", "hackSuccessChance"],
          [],
          "Dead Drop Donut can then shrink that rise. A failed Counter-hack does not raise Interception.",
        ),
        entry(
          "prog-intercept-person",
          "Failed hack Interception rise against people",
          `${pct(INTERCEPTION_FAIL_PERSON_MIN)} to ${pct(INTERCEPTION_FAIL_PERSON_MAX)}`,
          ["INTERCEPTION_FAIL_PERSON_MIN", "INTERCEPTION_FAIL_PERSON_MAX"],
          [INTERCEPTION_FAIL_PERSON_MIN, INTERCEPTION_FAIL_PERSON_MAX],
        ),
        entry(
          "prog-intercept-company",
          "Failed hack Interception rise against companies",
          `${pct(INTERCEPTION_FAIL_COMPANY_MIN)} to ${pct(INTERCEPTION_FAIL_COMPANY_MAX)}`,
          ["INTERCEPTION_FAIL_COMPANY_MIN", "INTERCEPTION_FAIL_COMPANY_MAX"],
          [INTERCEPTION_FAIL_COMPANY_MIN, INTERCEPTION_FAIL_COMPANY_MAX],
        ),
        entry(
          "prog-intercept-nation",
          "Failed hack Interception rise against nations",
          `${pct(INTERCEPTION_FAIL_NATION_MIN)} to ${pct(INTERCEPTION_FAIL_NATION_MAX)}`,
          ["INTERCEPTION_FAIL_NATION_MIN", "INTERCEPTION_FAIL_NATION_MAX"],
          [INTERCEPTION_FAIL_NATION_MIN, INTERCEPTION_FAIL_NATION_MAX],
        ),
        entry(
          "prog-tracking-decay",
          "Time for Interception to fall back to zero",
          msToDays(TRACKING_DECAY_MS),
          ["TRACKING_DECAY_MS"],
          [TRACKING_DECAY_MS],
          "Lay Low makes this wait shorter.",
        ),
        entry(
          "prog-tracking-after-police",
          "Interception left after a police raid",
          pct(TRACKING_AFTER_POLICE),
          ["TRACKING_AFTER_POLICE"],
          [TRACKING_AFTER_POLICE],
          "Burner Identity can lower this leftover amount.",
        ),
        entry(
          "prog-dead-drop-price",
          "Dead Drop Donut Store unlock",
          `${money(DEAD_DROP_DONUT_PRICE)} money`,
          ["DEAD_DROP_DONUT_PRICE"],
          [DEAD_DROP_DONUT_PRICE],
        ),
        entry(
          "prog-dead-drop-max",
          "Highest level on each Dead Drop Donut upgrade",
          String(DEAD_DROP_DONUT_MAX_LEVEL),
          ["DEAD_DROP_DONUT_MAX_LEVEL"],
          [DEAD_DROP_DONUT_MAX_LEVEL],
        ),
        entry(
          "prog-dead-drop-reduction",
          "Each Dead Drop Donut level cuts the effect by",
          pct(DEAD_DROP_DONUT_REDUCTION_PER_LEVEL),
          ["DEAD_DROP_DONUT_REDUCTION_PER_LEVEL"],
          [DEAD_DROP_DONUT_REDUCTION_PER_LEVEL],
          "At the highest level, half of the original effect is still left.",
        ),
        entry(
          "prog-dead-drop-costs",
          "Dead Drop Donut level prices, same for all four upgrades",
          DEAD_DROP_DONUT_LEVEL_COSTS.map((c) => money(c)).join(", "),
          ["DEAD_DROP_DONUT_LEVEL_COSTS"],
          [...DEAD_DROP_DONUT_LEVEL_COSTS],
          `${DEAD_DROP_DONUT_UPGRADE_NAMES.quiet_keys}, ${DEAD_DROP_DONUT_UPGRADE_NAMES.bot_blanket}, ${DEAD_DROP_DONUT_UPGRADE_NAMES.quick_cool}, ${DEAD_DROP_DONUT_UPGRADE_NAMES.soft_restart}.`,
        ),
        entry(
          "prog-company-level-proxy",
          "Old company level stand-in from data stock",
          String(COMPANY_LEVEL_PER_DATA_STOCK),
          ["COMPANY_LEVEL_PER_DATA_STOCK"],
          [COMPANY_LEVEL_PER_DATA_STOCK],
          "This is only a fallback for world companies that have no stored security level.",
        ),
        entry(
          "prog-police-base",
          "Police lock starts at",
          msToMinutes(POLICE_LOCK_BASE_MS),
          ["POLICE_LOCK_BASE_MS"],
          [POLICE_LOCK_BASE_MS],
        ),
        entry(
          "prog-police-per-data",
          "Extra police lock for each 10 data taken",
          msToMinutes(POLICE_LOCK_PER_10_DATA_MS),
          ["POLICE_LOCK_PER_10_DATA_MS"],
          [POLICE_LOCK_PER_10_DATA_MS],
        ),
        entry(
          "prog-police-cap",
          "Longest police lock",
          msToHours(POLICE_LOCK_CAP_MS),
          ["POLICE_LOCK_CAP_MS"],
          [POLICE_LOCK_CAP_MS],
        ),
        entry(
          "prog-gambero-final",
          "Gambero last tutorial prize",
          `${money(GAMBERO_FINAL_MISSION_REWARD)} money`,
          ["GAMBERO_FINAL_MISSION_REWARD"],
          [GAMBERO_FINAL_MISSION_REWARD],
        ),
        entry(
          "prog-missions-store",
          "Missions Store unlock",
          MISSIONS_STORE_PRICE === 0 ? "Free" : `${money(MISSIONS_STORE_PRICE)} money`,
          ["MISSIONS_STORE_PRICE"],
          [MISSIONS_STORE_PRICE],
        ),
        entry(
          "prog-missions-daily-share",
          "Prize for each daily Missions job",
          `1/${MISSIONS_DAILY_REWARD_DIVISOR} of the cheapest ServerHub upgrade you can buy now`,
          ["MISSIONS_DAILY_REWARD_DIVISOR"],
          [MISSIONS_DAILY_REWARD_DIVISOR],
        ),
        entry(
          "prog-missions-trade-data",
          "Data for a daily Mail or purchase job",
          `At least ${MISSIONS_TRADE_DATA_MIN} data`,
          ["MISSIONS_TRADE_DATA_MIN"],
          [MISSIONS_TRADE_DATA_MIN],
          "All of it must go in a single Mail or come from a single purchase. Data on any target counts.",
        ),
        entry(
          "prog-missions-weekly-share",
          "Prize for each weekly Missions job",
          `${MISSIONS_WEEKLY_REWARD_NUMERATOR}/${MISSIONS_WEEKLY_REWARD_DENOMINATOR} of that same cheapest upgrade, rounded`,
          [
            "MISSIONS_WEEKLY_REWARD_NUMERATOR",
            "MISSIONS_WEEKLY_REWARD_DENOMINATOR",
          ],
          [
            MISSIONS_WEEKLY_REWARD_NUMERATOR,
            MISSIONS_WEEKLY_REWARD_DENOMINATOR,
          ],
        ),
        entry(
          "prog-missions-daily-chance",
          "Daily Missions Steal success window",
          `${Math.round(MISSIONS_SLIGHTLY_ABOVE_MIN_CHANCE * 100)} percent to ${Math.round(MISSIONS_SLIGHTLY_ABOVE_MAX_CHANCE * 100)} percent`,
          [
            "MISSIONS_SLIGHTLY_ABOVE_MIN_CHANCE",
            "MISSIONS_SLIGHTLY_ABOVE_MAX_CHANCE",
          ],
          [
            MISSIONS_SLIGHTLY_ABOVE_MIN_CHANCE,
            MISSIONS_SLIGHTLY_ABOVE_MAX_CHANCE,
          ],
          "Daily jobs, and weekly jobs with two targets, pick targets a little above your Firewall. When too few targets fit, the closest ones fill the gap.",
        ),
        entry(
          "prog-missions-strong-chance",
          "Weekly hard Missions Steal success window",
          `${Math.round(MISSIONS_STRONG_MIN_CHANCE * 100)} percent to ${Math.round(MISSIONS_STRONG_MAX_CHANCE * 100)} percent`,
          ["MISSIONS_STRONG_MIN_CHANCE", "MISSIONS_STRONG_MAX_CHANCE"],
          [MISSIONS_STRONG_MIN_CHANCE, MISSIONS_STRONG_MAX_CHANCE],
        ),
        entry(
          "prog-missions-weekly-multi",
          "Weekly Missions two target count",
          String(MISSIONS_WEEKLY_MULTI_COUNT),
          ["MISSIONS_WEEKLY_MULTI_COUNT"],
          [MISSIONS_WEEKLY_MULTI_COUNT],
        ),
        entry(
          "prog-missions-count",
          "Missions jobs offered",
          `${MISSIONS_DAILY_COUNT} each day and ${MISSIONS_WEEKLY_COUNT} each week`,
          ["MISSIONS_DAILY_COUNT", "MISSIONS_WEEKLY_COUNT"],
          [MISSIONS_DAILY_COUNT, MISSIONS_WEEKLY_COUNT],
        ),
        entry(
          "prog-missions-daily-bonus",
          `Bonus for finishing all ${MISSIONS_DAILY_COUNT} daily jobs`,
          `${missionsPackLabel(MISSIONS_DAILY_BONUS_PACK)} with ${missionsPackCards(MISSIONS_DAILY_BONUS_PACK)} cards`,
          ["MISSIONS_DAILY_BONUS_PACK"],
          [MISSIONS_DAILY_BONUS_PACK],
        ),
        entry(
          "prog-missions-weekly-bonus",
          `Bonus for finishing all ${MISSIONS_WEEKLY_COUNT} weekly jobs`,
          `${missionsPackLabel(MISSIONS_WEEKLY_BONUS_PACK)} with ${missionsPackCards(MISSIONS_WEEKLY_BONUS_PACK)} cards`,
          ["MISSIONS_WEEKLY_BONUS_PACK"],
          [MISSIONS_WEEKLY_BONUS_PACK],
        ),
      ],
    },
    {
      id: "virus-mail",
      title: "Mail, Virus, and Antivirus",
      chip: "Mail",
      summary:
        "Mail sends letters and gifts. Virus makes trouble for other players. Antivirus finds and removes viruses.",
      guide: [
        "Mail is free. Write a title. Money, data, cards, packs, server parts, special objects, and viruses stay on the letter until the other player downloads them. A letter stays closed until you open it. You can reply from an open letter. On Compose, Attach from inventory opens the inventory window so you can choose the gifts. Who sends the letter can see whether a chosen copy has a virus. The player who receives the letter cannot see the virus before downloading.",
        `Download Virus from the Store for ${money(VIRUS_PRICE)} money. Virus uses tabs: Create, Camouflage, and Infections. If a virus is building, Crafting is the first tab and shows a dial. If nothing is building, Crafting is hidden. Making a virus uses ${money(VIRUS_CREATE_DATA_COST)} data. You choose which free data to use. The data can come from different targets. The table lists how long each virus takes to make.`,
        `Cash Siphon and Data Siphon run every ${msToHours(VIRUS_SIPHON_INTERVAL_MS)}. Each run delivers the same amount as before. The amount is not split across the hours. Cash Siphon takes ${pct(VIRUS_MONEY_STEAL_FRACTION)} of the infected player money, and the infected player is not told. Data Siphon copies data about the infected player, like a steal at the Data Yield of the player who delivered the virus. Their packets stay. Slow Hack makes the infected player hacks ${VIRUS_HACK_DURATION_MULT} times longer. Dull Hack cuts the infected player hack success by ${pct(VIRUS_HACK_SUCCESS_DELTA_PP)}. Thin Loot leaves the infected player with ${pct(VIRUS_STEAL_LOOT_KEEP)} of the data they steal. The loot of Cash Siphon and Data Siphon goes to the player who camouflaged the virus.`,
        `You sell viruses only in BigBlackMarket, and only if the virus is ready and not camouflaged. A virus in sale shows as disabled in the Virus app. Camouflage costs ${money(VIRUS_CAMOUFLAGE_COST)} money and takes ${msToHours(VIRUS_CAMOUFLAGE_MS)}. The virus is used up. The chosen data becomes one infected group, or the chosen card, pack, server part, or special object becomes infected. Each camouflage of cards infects one card. Each infected card is separate from clean copies, so you choose which copy to sell, send, or give to a Bounty. In Inventory, Mail, and Virus you can see which of your groups are infected. Other players cannot see those inventory marks. When you list a card, data, pack, part, or special object on BigBlackMarket, only you can see whether it has a virus attached. A shielded new player who receives an infected object still gets infected, and keeps the shield against attacks until the shield ends.`,
        `Download Antivirus from the Store for ${money(ANTIVIRUS_PRICE)} money. A scan costs half of the cheapest ServerHub upgrade you can buy now, rounded down. Removing one virus costs the same as a scan. Accountant still takes ${pct(ACCOUNTANT_PURCHASE_DISCOUNT)} off. Hub Subsidy does not change this price. A scan takes ${msToHours(ANTIVIRUS_SCAN_BASE_MS)}, plus ${msToHours(ANTIVIRUS_SCAN_PER_VIRUS_MS)} for each virus it finds. The scan shows the name of the player who camouflaged the virus. If you start a new scan, the last findings stay on screen until the new scan finishes. If police take an object that is in camouflage and not backed up, the virus is lost with the object.`,
        `FakeNewser costs ${money(FAKENEWSER_PRICE)} money. Nation Disinformation, Block Services, and Electoral Interference start there. The jobs keep the same costs, times, and results they had in H4CK.`,
      ],
      tables: [
        table(
          "virus-create-times",
          "Time to make each virus",
          ["Virus", "Time"],
          VIRUS_TYPE_IDS.map((id) => [
            VIRUS_TYPE_NAMES[id],
            msToDays(VIRUS_CREATE_MS[id]),
          ]),
        ),
      ],
      entries: [
        entry(
          "mail-unlock",
          "Mail Store unlock",
          MAIL_PRICE === 0 ? "Free" : `${money(MAIL_PRICE)} money`,
          ["MAIL_PRICE"],
          [MAIL_PRICE],
          "A letter stays closed until you open it. You can reply from an open letter.",
        ),
        entry(
          "virus-unlock",
          "Virus Store unlock",
          `${money(VIRUS_PRICE)} money`,
          ["VIRUS_PRICE"],
          [VIRUS_PRICE],
        ),
        entry(
          "antivirus-unlock",
          "Antivirus Store unlock",
          `${money(ANTIVIRUS_PRICE)} money`,
          ["ANTIVIRUS_PRICE"],
          [ANTIVIRUS_PRICE],
        ),
        entry(
          "fakenewser-unlock",
          "FakeNewser Store unlock",
          `${money(FAKENEWSER_PRICE)} money`,
          ["FAKENEWSER_PRICE"],
          [FAKENEWSER_PRICE],
          "Nation Disinformation, Block Services, and Electoral Interference start here. The jobs keep the same costs, times, and results they had in H4CK.",
        ),
        entry(
          "virus-tabs",
          "Virus tabs",
          "Create, Camouflage, Infections. Crafting only while a virus is building.",
          ["VIRUS_CREATE_MS"],
          ["crafting-tab-while-building"],
        ),
        entry(
          "virus-create-data",
          "Data needed to make a virus",
          `${money(VIRUS_CREATE_DATA_COST)} data`,
          ["VIRUS_CREATE_DATA_COST"],
          [VIRUS_CREATE_DATA_COST],
          "You choose which free data to use. The data can come from different targets.",
        ),
        ...VIRUS_TYPE_IDS.map((id) =>
          entry(
            `virus-create-${id}`,
            `Time to make ${VIRUS_TYPE_NAMES[id]}`,
            msToDays(VIRUS_CREATE_MS[id]),
            ["VIRUS_CREATE_MS"],
            [VIRUS_CREATE_MS[id], id],
          ),
        ),
        entry(
          "virus-siphon-interval",
          "Cash Siphon and Data Siphon run every",
          msToHours(VIRUS_SIPHON_INTERVAL_MS),
          ["VIRUS_SIPHON_INTERVAL_MS"],
          [VIRUS_SIPHON_INTERVAL_MS],
          "Each run delivers the same amount as before. The amount is not split across the hours.",
        ),
        entry(
          "virus-cash-siphon",
          "Cash Siphon takes each run",
          pct(VIRUS_MONEY_STEAL_FRACTION),
          ["VIRUS_MONEY_STEAL_FRACTION"],
          [VIRUS_MONEY_STEAL_FRACTION],
          "It takes this share of the infected player money. The infected player is not told.",
        ),
        entry(
          "virus-data-siphon",
          "Data Siphon copies each run",
          "The same quantity as a steal at the Data Yield of the player who delivered the virus",
          ["STEAL_QTY_MIN", "STEAL_QTY_MAX"],
          [STEAL_QTY_MIN, STEAL_QTY_MAX],
          "It copies data about the infected player. Their packets stay.",
        ),
        entry(
          "virus-slow-hack",
          "Slow Hack makes the infected player hacks",
          `${VIRUS_HACK_DURATION_MULT} times longer`,
          ["VIRUS_HACK_DURATION_MULT"],
          [VIRUS_HACK_DURATION_MULT],
        ),
        entry(
          "virus-dull-hack",
          "Dull Hack cuts the infected player hack success by",
          pct(VIRUS_HACK_SUCCESS_DELTA_PP),
          ["VIRUS_HACK_SUCCESS_DELTA_PP"],
          [VIRUS_HACK_SUCCESS_DELTA_PP],
        ),
        entry(
          "virus-thin-loot",
          "Thin Loot leaves the infected player with",
          pct(VIRUS_STEAL_LOOT_KEEP),
          ["VIRUS_STEAL_LOOT_KEEP"],
          [VIRUS_STEAL_LOOT_KEEP],
          "The infected player keeps this share of the data they steal.",
        ),
        entry(
          "virus-camouflage-cost",
          "Camouflage cost",
          `${money(VIRUS_CAMOUFLAGE_COST)} money`,
          ["VIRUS_CAMOUFLAGE_COST"],
          [VIRUS_CAMOUFLAGE_COST],
          `Camouflage takes ${msToHours(VIRUS_CAMOUFLAGE_MS)}. The virus is used up. The chosen data becomes one infected group, or the chosen card, pack, server part, or special object becomes infected.`,
        ),
        entry(
          "virus-camouflage-time",
          "Camouflage wait",
          msToHours(VIRUS_CAMOUFLAGE_MS),
          ["VIRUS_CAMOUFLAGE_MS"],
          [VIRUS_CAMOUFLAGE_MS],
        ),
        entry(
          "virus-sell-rule",
          "Selling a virus",
          "Only in BigBlackMarket, and only if it is ready and not camouflaged",
          ["VIRUS_PRICE"],
          ["ready-uncamouflaged"],
        ),
        entry(
          "virus-card-drop",
          "Card drop when a virus finishes building",
          `1 in ${AMARKET_PLAY_DROP_ONE_IN} if BigBlackMarket is installed`,
          ["AMARKET_PLAY_DROP_CHANCE", "AMARKET_PLAY_DROP_ONE_IN"],
          [AMARKET_PLAY_DROP_CHANCE, AMARKET_PLAY_DROP_ONE_IN],
          `The card is common ${AMARKET_PLAY_RARITY_WEIGHTS.common} percent, uncommon ${AMARKET_PLAY_RARITY_WEIGHTS.uncommon} percent, rare ${AMARKET_PLAY_RARITY_WEIGHTS.rare} percent.`,
        ),
        entry(
          "antivirus-scan-cost",
          "Antivirus scan price",
          "Half of the cheapest ServerHub upgrade you can buy now, rounded down",
          ["AXIS_UPGRADE_BASE_COST", "ACCOUNTANT_PURCHASE_DISCOUNT"],
          [AXIS_UPGRADE_BASE_COST, ACCOUNTANT_PURCHASE_DISCOUNT],
          `Accountant still takes ${pct(ACCOUNTANT_PURCHASE_DISCOUNT)} off. Hub Subsidy does not change this price.`,
        ),
        entry(
          "antivirus-scan-base",
          "Antivirus scan time",
          msToHours(ANTIVIRUS_SCAN_BASE_MS),
          ["ANTIVIRUS_SCAN_BASE_MS"],
          [ANTIVIRUS_SCAN_BASE_MS],
          "The scan also adds extra time for each virus it finds.",
        ),
        entry(
          "antivirus-scan-extra",
          "Extra scan time for each virus found",
          msToHours(ANTIVIRUS_SCAN_PER_VIRUS_MS),
          ["ANTIVIRUS_SCAN_PER_VIRUS_MS"],
          [ANTIVIRUS_SCAN_PER_VIRUS_MS],
        ),
        entry(
          "antivirus-remove",
          "Remove one virus",
          "The same price as a scan",
          ["AXIS_UPGRADE_BASE_COST", "ACCOUNTANT_PURCHASE_DISCOUNT"],
          [AXIS_UPGRADE_BASE_COST, ACCOUNTANT_PURCHASE_DISCOUNT],
          `Accountant still takes ${pct(ACCOUNTANT_PURCHASE_DISCOUNT)} off. Hub Subsidy does not change this price.`,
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

export function wikiTableBlob(tableRow: WikiTable): string {
  return [tableRow.caption, ...tableRow.headers, ...tableRow.rows.flat()].join(
    " ",
  );
}

function wikiSearchTokens(query: string): string[] {
  return query
    .trim()
    .toLowerCase()
    .replace(/\./g, "")
    .split(/\s+/)
    .filter((token) => token.length > 0);
}

function wikiSearchHaystack(text: string): string {
  return text.toLowerCase().replace(/\./g, "");
}

function wikiTokenStartsWord(blob: string, token: string): boolean {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^a-z0-9])${escaped}`).test(blob);
}

function wikiBlobMatches(blob: string, tokens: readonly string[]): boolean {
  const haystack = wikiSearchHaystack(blob);
  return tokens.every((token) => wikiTokenStartsWord(haystack, token));
}

function wikiSectionBlob(section: WikiSection): string {
  return [
    section.title,
    section.chip,
    section.summary,
    ...section.guide,
    ...(section.tables ?? []).map(wikiTableBlob),
  ].join(" ");
}

function wikiEntryBlob(row: WikiEntry): string {
  return [row.label, row.value, row.note ?? ""].join(" ");
}

/** Case-insensitive filter used by the Wiki UI search box. */
export function filterWikiSections(
  query: string,
  sections: readonly WikiSection[] = buildGameWiki(),
): WikiSection[] {
  const tokens = wikiSearchTokens(query);
  if (tokens.length === 0) return [...sections];
  return sections
    .map((section) => {
      const sectionHit = wikiBlobMatches(wikiSectionBlob(section), tokens);
      const entries = section.entries.filter((row) =>
        wikiBlobMatches(wikiEntryBlob(row), tokens),
      );
      if (sectionHit) return { ...section, entries: section.entries };
      if (entries.length === 0) return null;
      return { ...section, entries };
    })
    .filter((section): section is WikiSection => section !== null);
}
