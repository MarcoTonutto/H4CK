/**
 * Wiki drift guard: every required shared constant must stay wired into
 * buildGameWiki with a matching live value.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AI_AGENTS_PRICE,
  AI_AGENT_BASE_COST,
  AI_AGENT_MAX_OWNED,
  AI_AGENT_RUN_COST_DAY1,
  AMARKET_PLAY_DROP_CHANCE,
  AMARKET_PLAY_DROP_ONE_IN,
  ANTIVIRUS_PRICE,
  FAKENEWSER_PRICE,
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
  AMARKET_SHOP_CONNECTED_DAYS,
  AMARKET_SHOP_PRICE_COMMON,
  AMARKET_SHOP_PRICE_UNCOMMON,
  AMARKET_SHOP_PRICE_RARE,
  AMARKET_SHOP_CARD_STOCK_PER_PLAYER,
  AMARKET_SHOP_VIRUS_PRICE_PER_CREATE_DAY,
  AMARKET_SHOP_VIRUS_PLAYERS_PER_PIECE,
  AMARKET_SHOP_WEEK_CARD_COUNT,
  AMARKET_SHOP_WEEK_COMPONENT_COUNT,
  AMARKET_SHOP_WEEK_VIRUS_COUNT,
  AMARKET_SHOP_CARD_BAND_WEIGHTS,
  AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS,
  AMARKET_SHOP_VIRUS_TYPE_WEIGHTS,
  SERVER_COMPONENT_STOCK_PER_PLAYER,
  SERVER_COMPONENT_PRICES,
  SERVER_COMPONENT_UPGRADE_FROM_LEVEL,
  ACCOUNTANT_PURCHASE_DISCOUNT,
  AXIS_UPGRADE_BASE_COST,
  AXIS_UPGRADE_COST_MULT,
  BIG_BLACK_MARKET_FEE_RATE,
  BIG_BLACK_MARKET_PRICE,
  BITCH_CONTINUOUS_DELETE_HOURLY_FEE,
  BITCH_DELETE_UPGRADE_BASE_COST,
  BITCH_PRICE,
  COMPANY_FOUNDING_COST,
  COMPANY_SECURITY_BANDS,
  DISINFO_DATA_SOFT_CAP,
  DISINFO_TIME_MULT,
  DUNA_THE_DOG_NPC_SEC,
  ENTREPENIOUR_PRICE,
  FIGA_CHAMPION_PRIZE,
  FIGA_GUARD_BREAK_HITS,
  FIGA_LEADERBOARD_TOP,
  FIGA_LEVEL_BASE_POINTS_PER_LEVEL,
  FIGA_MAX_LEVEL,
  FIGA_PRICE,
  FIRST_SERVER_COST,
  GAMBERO_FINAL_MISSION_REWARD,
  MISSIONS_STORE_PRICE,
  MISSIONS_DAILY_REWARD_DIVISOR,
  MISSIONS_TRADE_DATA_MIN,
  MISSIONS_WEEKLY_REWARD_DENOMINATOR,
  MISSIONS_WEEKLY_REWARD_NUMERATOR,
  MISSIONS_SLIGHTLY_ABOVE_MIN_CHANCE,
  MISSIONS_SLIGHTLY_ABOVE_MAX_CHANCE,
  MISSIONS_STRONG_MIN_CHANCE,
  MISSIONS_STRONG_MAX_CHANCE,
  MISSIONS_WEEKLY_MULTI_COUNT,
  MISSIONS_DAILY_COUNT,
  MISSIONS_WEEKLY_COUNT,
  MISSIONS_DAILY_BONUS_PACK,
  MISSIONS_WEEKLY_BONUS_PACK,
  GLOBALNEWS23_PRICE,
  HACK_SUCCESS_EXPONENT,
  HACK_SUCCESS_SEC_DIVISOR,
  HARDENED_RACK_NPC_SEC,
  H4CK_PRICE,
  HQ_NATION_MULT,
  JOB_LIST,
  MARKET_LISTING_MIN_PRICE,
  MARKET_LISTING_TTL_DAYS,
  MAX_EMPLOYEE_DAILY_SALARY,
  MEMORY_CAP_FIRST_SERVER,
  MIN_EMPLOYEE_DAILY_SALARY,
  NATION_DAILY_FROM_COMPANY_PROD_FRAC,
  DEAD_DROP_DONUT_LEVEL_COSTS,
  DEAD_DROP_DONUT_MAX_LEVEL,
  DEAD_DROP_DONUT_PRICE,
  DEAD_DROP_DONUT_REDUCTION_PER_LEVEL,
  INTERCEPTION_FAIL_COMPANY_MAX,
  INTERCEPTION_FAIL_COMPANY_MIN,
  INTERCEPTION_FAIL_NATION_MAX,
  INTERCEPTION_FAIL_NATION_MIN,
  INTERCEPTION_FAIL_PERSON_MAX,
  INTERCEPTION_FAIL_PERSON_MIN,
  NEWBIE_SERVER_LEVEL_EXIT,
  NEWBIE_PROTECTION_DAYS,
  NEW_PLAYER_SCAM_DAILY_LIMIT_FRACTION,
  NEW_PLAYER_SCAM_LIMIT_DAYS,
  NPC_DATA_SALE_PRICE_PER_UNIT,
  NPC_SECURITY_BANDS,
  PARALLEL_THREADS_BASE_COST,
  PARALLEL_THREADS_COST_MULTIPLIER,
  POLICE_LOCK_BASE_MS,
  SALARY_PARTIAL_RATE,
  SCAM_PACKETS_FOR_CAP,
  SCAM_PCT_CAP,
  SCAM_PCT_MIN,
  SEAT_OPEN_BASE_COST,
  SEAT_OPEN_COST_MULTIPLIER,
  SERVERHUB_PRICE,
  SPEED_UPGRADE_COST_MULT,
  STEAL_LOOT_BASE_COST,
  STEAL_LOOT_COST_MULT,
  STEAL_LOOT_MAX_LEVEL,
  STEAL_QTY_MAX,
  STEAL_QTY_MIN,
  STEAL_TIME_MULT,
  STOCK_AND_TONIC_FEE_RATE,
  STOCK_AND_TONIC_PRICE,
  STOCK_IPO_MIN_CASH,
  STOCK_IPO_TOTAL_SHARES,
  TRACKING_DECAY_MS,
  WORKWORKWORK_PRICE,
  WORLD_NATION_LIST,
  WORLD_NPC_COMPANY_LIST,
  WIKI_REQUIRED_SOURCES,
  WIKI_SECTION_IDS,
  VANITY_SPECIAL_DAILY_ONE_IN,
  VANITY_SPECIAL_PRICE,
  VANITY_SPECIAL_STOCK,
  VANITY_SPECIALS,
  VANITY_ULTRA_CARD_CHANCE,
  VANITY_ULTRA_CARD_PRICE,
  VANITY_ULTRA_CARD_STOCK,
  VANITY_ULTRA_CARDS,
  buildGameWiki,
  flattenWikiEntries,
  filterWikiSections,
  wikiSourceSet,
} from "@h4ck/shared";

const LIVE_BY_SOURCE: Record<string, readonly (number | string | boolean)[]> = {
  WORKWORKWORK_PRICE: [WORKWORKWORK_PRICE],
  H4CK_PRICE: [H4CK_PRICE],
  SERVERHUB_PRICE: [SERVERHUB_PRICE],
  GLOBALNEWS23_PRICE: [GLOBALNEWS23_PRICE],
  FIGA_PRICE: [FIGA_PRICE],
  BIG_BLACK_MARKET_PRICE: [BIG_BLACK_MARKET_PRICE],
  AI_AGENTS_PRICE: [AI_AGENTS_PRICE],
  STOCK_AND_TONIC_PRICE: [STOCK_AND_TONIC_PRICE],
  BITCH_PRICE: [BITCH_PRICE],
  ENTREPENIOUR_PRICE: [ENTREPENIOUR_PRICE],
  ACCOUNTANT_PURCHASE_DISCOUNT: [ACCOUNTANT_PURCHASE_DISCOUNT],
  STEAL_QTY_MIN: [STEAL_QTY_MIN],
  STEAL_QTY_MAX: [STEAL_QTY_MAX],
  STEAL_LOOT_MAX_LEVEL: [STEAL_LOOT_MAX_LEVEL],
  STEAL_LOOT_BASE_COST: [STEAL_LOOT_BASE_COST],
  STEAL_LOOT_COST_MULT: [STEAL_LOOT_COST_MULT],
  NPC_DATA_SALE_PRICE_PER_UNIT: [NPC_DATA_SALE_PRICE_PER_UNIT],
  SCAM_PCT_MIN: [SCAM_PCT_MIN],
  SCAM_PCT_CAP: [SCAM_PCT_CAP],
  SCAM_PACKETS_FOR_CAP: [SCAM_PACKETS_FOR_CAP],
  HACK_SUCCESS_SEC_DIVISOR: [HACK_SUCCESS_SEC_DIVISOR],
  HACK_SUCCESS_EXPONENT: [HACK_SUCCESS_EXPONENT],
  STEAL_TIME_MULT: [STEAL_TIME_MULT],
  DISINFO_TIME_MULT: [DISINFO_TIME_MULT],
  PARALLEL_THREADS_BASE_COST: [PARALLEL_THREADS_BASE_COST],
  PARALLEL_THREADS_COST_MULTIPLIER: [PARALLEL_THREADS_COST_MULTIPLIER],
  NPC_SECURITY_BANDS: [
    NPC_SECURITY_BANDS.soft.minSec,
    NPC_SECURITY_BANDS.elite.minSec,
  ],
  COMPANY_SECURITY_BANDS: [
    COMPANY_SECURITY_BANDS.soft.minSec,
    COMPANY_SECURITY_BANDS.elite.minSec,
  ],
  BIG_BLACK_MARKET_FEE_RATE: [BIG_BLACK_MARKET_FEE_RATE],
  MARKET_LISTING_MIN_PRICE: [MARKET_LISTING_MIN_PRICE],
  MARKET_LISTING_TTL_DAYS: [MARKET_LISTING_TTL_DAYS],
  BITCH_CONTINUOUS_DELETE_HOURLY_FEE: [BITCH_CONTINUOUS_DELETE_HOURLY_FEE],
  BITCH_DELETE_UPGRADE_BASE_COST: [BITCH_DELETE_UPGRADE_BASE_COST],
  AI_AGENT_MAX_OWNED: [AI_AGENT_MAX_OWNED],
  AI_AGENT_BASE_COST: [AI_AGENT_BASE_COST],
  AI_AGENT_RUN_COST_DAY1: [AI_AGENT_RUN_COST_DAY1],
  STOCK_IPO_MIN_CASH: [STOCK_IPO_MIN_CASH],
  STOCK_AND_TONIC_FEE_RATE: [STOCK_AND_TONIC_FEE_RATE],
  STOCK_IPO_TOTAL_SHARES: [STOCK_IPO_TOTAL_SHARES],
  COMPANY_FOUNDING_COST: [COMPANY_FOUNDING_COST],
  SEAT_OPEN_BASE_COST: [SEAT_OPEN_BASE_COST],
  SEAT_OPEN_COST_MULTIPLIER: [SEAT_OPEN_COST_MULTIPLIER],
  MAX_EMPLOYEE_DAILY_SALARY: [MAX_EMPLOYEE_DAILY_SALARY],
  MIN_EMPLOYEE_DAILY_SALARY: [MIN_EMPLOYEE_DAILY_SALARY],
  FIGA_CHAMPION_PRIZE: [FIGA_CHAMPION_PRIZE],
  FIGA_LEVEL_BASE_POINTS_PER_LEVEL: [FIGA_LEVEL_BASE_POINTS_PER_LEVEL],
  FIGA_MAX_LEVEL: [FIGA_MAX_LEVEL],
  FIGA_GUARD_BREAK_HITS: [FIGA_GUARD_BREAK_HITS],
  AMARKET_SHOP_CONNECTED_DAYS: [AMARKET_SHOP_CONNECTED_DAYS],
  AMARKET_SHOP_PRICE_COMMON: [AMARKET_SHOP_PRICE_COMMON],
  AMARKET_SHOP_PRICE_UNCOMMON: [AMARKET_SHOP_PRICE_UNCOMMON],
  AMARKET_SHOP_PRICE_RARE: [AMARKET_SHOP_PRICE_RARE],
  AMARKET_SHOP_CARD_STOCK_PER_PLAYER: [
    AMARKET_SHOP_CARD_STOCK_PER_PLAYER.common,
    AMARKET_SHOP_CARD_STOCK_PER_PLAYER.uncommon,
    AMARKET_SHOP_CARD_STOCK_PER_PLAYER.rare,
  ],
  AMARKET_SHOP_VIRUS_PRICE_PER_CREATE_DAY: [
    AMARKET_SHOP_VIRUS_PRICE_PER_CREATE_DAY,
  ],
  AMARKET_SHOP_VIRUS_PLAYERS_PER_PIECE: [AMARKET_SHOP_VIRUS_PLAYERS_PER_PIECE],
  AMARKET_SHOP_WEEK_CARD_COUNT: [AMARKET_SHOP_WEEK_CARD_COUNT],
  AMARKET_SHOP_WEEK_COMPONENT_COUNT: [AMARKET_SHOP_WEEK_COMPONENT_COUNT],
  AMARKET_SHOP_WEEK_VIRUS_COUNT: [AMARKET_SHOP_WEEK_VIRUS_COUNT],
  AMARKET_SHOP_CARD_BAND_WEIGHTS: [
    AMARKET_SHOP_CARD_BAND_WEIGHTS.common,
    AMARKET_SHOP_CARD_BAND_WEIGHTS.uncommon,
    AMARKET_SHOP_CARD_BAND_WEIGHTS.rare,
  ],
  AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS: [
    AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS[1],
    AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS[2],
    AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS[3],
    AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS[4],
    AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS[5],
  ],
  AMARKET_SHOP_VIRUS_TYPE_WEIGHTS: [
    AMARKET_SHOP_VIRUS_TYPE_WEIGHTS.data_siphon,
    AMARKET_SHOP_VIRUS_TYPE_WEIGHTS.thin_loot,
    AMARKET_SHOP_VIRUS_TYPE_WEIGHTS.slow_hack,
    AMARKET_SHOP_VIRUS_TYPE_WEIGHTS.dull_hack,
    AMARKET_SHOP_VIRUS_TYPE_WEIGHTS.cash_siphon,
  ],
  SERVER_COMPONENT_STOCK_PER_PLAYER: [
    SERVER_COMPONENT_STOCK_PER_PLAYER[1],
    SERVER_COMPONENT_STOCK_PER_PLAYER[2],
    SERVER_COMPONENT_STOCK_PER_PLAYER[3],
    SERVER_COMPONENT_STOCK_PER_PLAYER[4],
    SERVER_COMPONENT_STOCK_PER_PLAYER[5],
  ],
  SERVER_COMPONENT_PRICES: [
    SERVER_COMPONENT_PRICES[1]!,
    SERVER_COMPONENT_PRICES[2]!,
    SERVER_COMPONENT_PRICES[3]!,
    SERVER_COMPONENT_PRICES[4]!,
    SERVER_COMPONENT_PRICES[5]!,
  ],
  SERVER_COMPONENT_UPGRADE_FROM_LEVEL: [SERVER_COMPONENT_UPGRADE_FROM_LEVEL],
  AMARKET_PLAY_DROP_CHANCE: [AMARKET_PLAY_DROP_CHANCE],
  AMARKET_PLAY_DROP_ONE_IN: [AMARKET_PLAY_DROP_ONE_IN],
  JOB_LIST: JOB_LIST.map((job) => job.dailySalary),
  SALARY_PARTIAL_RATE: [SALARY_PARTIAL_RATE],
  WORLD_NATION_LIST: [WORLD_NATION_LIST.length],
  WORLD_NPC_COMPANY_LIST: [WORLD_NPC_COMPANY_LIST.length],
  FIRST_SERVER_COST: [FIRST_SERVER_COST],
  AXIS_UPGRADE_BASE_COST: [AXIS_UPGRADE_BASE_COST],
  AXIS_UPGRADE_COST_MULT: [AXIS_UPGRADE_COST_MULT],
  SPEED_UPGRADE_COST_MULT: [SPEED_UPGRADE_COST_MULT],
  MEMORY_CAP_FIRST_SERVER: [MEMORY_CAP_FIRST_SERVER],
  NEWBIE_SERVER_LEVEL_EXIT: [NEWBIE_SERVER_LEVEL_EXIT],
  NEWBIE_PROTECTION_DAYS: [NEWBIE_PROTECTION_DAYS],
  NEW_PLAYER_SCAM_LIMIT_DAYS: [NEW_PLAYER_SCAM_LIMIT_DAYS],
  NEW_PLAYER_SCAM_DAILY_LIMIT_FRACTION: [NEW_PLAYER_SCAM_DAILY_LIMIT_FRACTION],
  POLICE_LOCK_BASE_MS: [POLICE_LOCK_BASE_MS],
  TRACKING_DECAY_MS: [TRACKING_DECAY_MS],
  INTERCEPTION_FAIL_PERSON_MIN: [INTERCEPTION_FAIL_PERSON_MIN],
  INTERCEPTION_FAIL_PERSON_MAX: [INTERCEPTION_FAIL_PERSON_MAX],
  INTERCEPTION_FAIL_COMPANY_MIN: [INTERCEPTION_FAIL_COMPANY_MIN],
  INTERCEPTION_FAIL_COMPANY_MAX: [INTERCEPTION_FAIL_COMPANY_MAX],
  INTERCEPTION_FAIL_NATION_MIN: [INTERCEPTION_FAIL_NATION_MIN],
  INTERCEPTION_FAIL_NATION_MAX: [INTERCEPTION_FAIL_NATION_MAX],
  DEAD_DROP_DONUT_PRICE: [DEAD_DROP_DONUT_PRICE],
  DEAD_DROP_DONUT_MAX_LEVEL: [DEAD_DROP_DONUT_MAX_LEVEL],
  DEAD_DROP_DONUT_REDUCTION_PER_LEVEL: [DEAD_DROP_DONUT_REDUCTION_PER_LEVEL],
  DEAD_DROP_DONUT_LEVEL_COSTS: [...DEAD_DROP_DONUT_LEVEL_COSTS],
  GAMBERO_FINAL_MISSION_REWARD: [GAMBERO_FINAL_MISSION_REWARD],
  MISSIONS_STORE_PRICE: [MISSIONS_STORE_PRICE],
  MISSIONS_DAILY_REWARD_DIVISOR: [MISSIONS_DAILY_REWARD_DIVISOR],
  MISSIONS_TRADE_DATA_MIN: [MISSIONS_TRADE_DATA_MIN],
  MISSIONS_WEEKLY_REWARD_NUMERATOR: [MISSIONS_WEEKLY_REWARD_NUMERATOR],
  MISSIONS_WEEKLY_REWARD_DENOMINATOR: [MISSIONS_WEEKLY_REWARD_DENOMINATOR],
  MISSIONS_SLIGHTLY_ABOVE_MIN_CHANCE: [MISSIONS_SLIGHTLY_ABOVE_MIN_CHANCE],
  MISSIONS_SLIGHTLY_ABOVE_MAX_CHANCE: [MISSIONS_SLIGHTLY_ABOVE_MAX_CHANCE],
  MISSIONS_STRONG_MIN_CHANCE: [MISSIONS_STRONG_MIN_CHANCE],
  MISSIONS_STRONG_MAX_CHANCE: [MISSIONS_STRONG_MAX_CHANCE],
  MISSIONS_WEEKLY_MULTI_COUNT: [MISSIONS_WEEKLY_MULTI_COUNT],
  MISSIONS_DAILY_COUNT: [MISSIONS_DAILY_COUNT],
  MISSIONS_WEEKLY_COUNT: [MISSIONS_WEEKLY_COUNT],
  MISSIONS_DAILY_BONUS_PACK: [MISSIONS_DAILY_BONUS_PACK],
  MISSIONS_WEEKLY_BONUS_PACK: [MISSIONS_WEEKLY_BONUS_PACK],
  HQ_NATION_MULT: [HQ_NATION_MULT],
  NATION_DAILY_FROM_COMPANY_PROD_FRAC: [NATION_DAILY_FROM_COMPANY_PROD_FRAC],
  DISINFO_DATA_SOFT_CAP: [DISINFO_DATA_SOFT_CAP],
  HARDENED_RACK_NPC_SEC: [HARDENED_RACK_NPC_SEC],
  DUNA_THE_DOG_NPC_SEC: [DUNA_THE_DOG_NPC_SEC],
  FIGA_LEADERBOARD_TOP: [FIGA_LEADERBOARD_TOP],
  MAIL_PRICE: [MAIL_PRICE],
  VIRUS_PRICE: [VIRUS_PRICE],
  ANTIVIRUS_PRICE: [ANTIVIRUS_PRICE],
  FAKENEWSER_PRICE: [FAKENEWSER_PRICE],
  VIRUS_CREATE_DATA_COST: [VIRUS_CREATE_DATA_COST],
  VIRUS_CAMOUFLAGE_COST: [VIRUS_CAMOUFLAGE_COST],
  VIRUS_CAMOUFLAGE_MS: [VIRUS_CAMOUFLAGE_MS],
  VIRUS_MONEY_STEAL_FRACTION: [VIRUS_MONEY_STEAL_FRACTION],
  VIRUS_HACK_DURATION_MULT: [VIRUS_HACK_DURATION_MULT],
  VIRUS_HACK_SUCCESS_DELTA_PP: [VIRUS_HACK_SUCCESS_DELTA_PP],
  VIRUS_STEAL_LOOT_KEEP: [VIRUS_STEAL_LOOT_KEEP],
  VIRUS_SIPHON_INTERVAL_MS: [VIRUS_SIPHON_INTERVAL_MS],
  ANTIVIRUS_SCAN_BASE_MS: [ANTIVIRUS_SCAN_BASE_MS],
  ANTIVIRUS_SCAN_PER_VIRUS_MS: [ANTIVIRUS_SCAN_PER_VIRUS_MS],
  VIRUS_CREATE_MS: [
    VIRUS_CREATE_MS.cash_siphon,
    VIRUS_CREATE_MS.data_siphon,
    VIRUS_CREATE_MS.slow_hack,
    VIRUS_CREATE_MS.dull_hack,
    VIRUS_CREATE_MS.thin_loot,
  ],
  VANITY_SPECIALS: [VANITY_SPECIALS.length],
  VANITY_SPECIAL_DAILY_ONE_IN: [VANITY_SPECIAL_DAILY_ONE_IN],
  VANITY_SPECIAL_STOCK: [VANITY_SPECIAL_STOCK],
  VANITY_SPECIAL_PRICE: [VANITY_SPECIAL_PRICE],
  VANITY_ULTRA_CARDS: [VANITY_ULTRA_CARDS.length],
  VANITY_ULTRA_CARD_CHANCE: [VANITY_ULTRA_CARD_CHANCE],
  VANITY_ULTRA_CARD_STOCK: [VANITY_ULTRA_CARD_STOCK],
  VANITY_ULTRA_CARD_PRICE: [VANITY_ULTRA_CARD_PRICE],
};

describe("Game Wiki catalog", () => {
  it("exposes every expected section id", () => {
    const sections = buildGameWiki();
    const ids = sections.map((section) => section.id);
    assert.deepEqual(ids, [...WIKI_SECTION_IDS]);
  });

  it("keeps every required constant source wired", () => {
    const sources = wikiSourceSet();
    for (const name of WIKI_REQUIRED_SOURCES) {
      assert.equal(
        sources.has(name),
        true,
        `Wiki lost constant source ${name}`,
      );
    }
  });

  it("keeps live shared values on rows that reference them", () => {
    const entries = flattenWikiEntries();
    for (const [source, expectedValues] of Object.entries(LIVE_BY_SOURCE)) {
      const hits = entries.filter((row) => row.sources.includes(source));
      assert.ok(hits.length > 0, `No Wiki row references ${source}`);
      for (const expected of expectedValues) {
        const found = hits.some((row) => row.rawValues.includes(expected));
        assert.equal(
          found,
          true,
          `Wiki row for ${source} missing live value ${String(expected)}`,
        );
      }
    }
  });

  it("lists all 23 nations and every world company", () => {
    assert.equal(WORLD_NATION_LIST.length, 23);
    assert.equal(WORLD_NPC_COMPANY_LIST.length, 23);
    const entries = flattenWikiEntries();
    for (const nation of WORLD_NATION_LIST) {
      assert.ok(
        entries.some((row) => row.id === `world-nation-${nation.id}`),
        `Missing nation ${nation.id}`,
      );
    }
    for (const company of WORLD_NPC_COMPANY_LIST) {
      assert.ok(
        entries.some((row) => row.id === `world-company-${company.companyId}`),
        `Missing company ${company.companyId}`,
      );
    }
    assert.ok(entries.some((row) => row.id === "world-company-company-softpay"));
    assert.ok(
      entries.some((row) => row.id === "world-company-company-quickloan"),
    );
  });

  it("does not expose sensitive admin or auth symbols", () => {
    const blob = flattenWikiEntries()
      .flatMap((row) => [row.label, row.value, row.note ?? "", ...row.sources])
      .join(" ")
      .toLowerCase();
    for (const banned of [
      "session_secret",
      "bcrypt",
      "is_admin",
      "admin:grant",
      "rate_limit",
      "figa_submit_min_interval",
      "figa_timing_min_ratio",
      "figa_starts_per_account",
      "password_hash",
    ]) {
      assert.equal(
        blob.includes(banned),
        false,
        `Wiki must not mention ${banned}`,
      );
    }
  });

  it("describes dynamic Interception bands and Dead Drop Donut", () => {
    const progression = buildGameWiki().find(
      (section) => section.id === "progression",
    );
    assert.ok(progression);
    const blob = progression.entries
      .flatMap((row) => [row.label, row.value, row.note ?? "", ...row.sources])
      .join(" ")
      .toLowerCase();
    assert.equal(blob.includes("heat_player_min"), false);
    assert.equal(blob.includes("heat_much_stronger_ratio"), false);
    assert.ok(
      progression.entries.some((row) =>
        row.sources.includes("INTERCEPTION_FAIL_PERSON_MIN"),
      ),
    );
    assert.ok(
      progression.entries.some((row) =>
        row.sources.includes("INTERCEPTION_FAIL_COMPANY_MAX"),
      ),
    );
    assert.ok(
      progression.entries.some((row) =>
        row.sources.includes("INTERCEPTION_FAIL_NATION_MAX"),
      ),
    );
    assert.ok(
      progression.entries.some((row) =>
        row.sources.includes("DEAD_DROP_DONUT_PRICE"),
      ),
    );
  });

  it("writes percentages as the word percent, with no percent sign", () => {
    const sections = buildGameWiki();
    const texts = sections.flatMap((section) => [
      section.title,
      section.chip,
      section.summary,
      ...section.guide,
      ...(section.tables ?? []).flatMap((wikiTable) => [
        wikiTable.caption,
        ...wikiTable.headers,
        ...wikiTable.rows.flat(),
      ]),
      ...section.entries.flatMap((row) => [
        row.label,
        row.value,
        row.note ?? "",
      ]),
    ]);
    for (const text of texts) {
      assert.equal(text.includes("%"), false, `percent sign in: ${text}`);
    }
    assert.ok(texts.some((text) => text.includes("3 percent")));
    assert.ok(texts.some((text) => text.includes("2 percent")));
  });

  it("uses no long dash characters in player-facing copy", () => {
    const sections = buildGameWiki();
    for (const section of sections) {
      for (const text of [
        section.title,
        section.chip,
        section.summary,
        ...section.guide,
        ...(section.tables ?? []).flatMap((wikiTable) => [
          wikiTable.caption,
          ...wikiTable.headers,
          ...wikiTable.rows.flat(),
        ]),
      ]) {
        assert.equal(text.includes("—"), false, `em dash in ${section.id}`);
        assert.equal(text.includes("–"), false, `en dash in ${section.id}`);
      }
      for (const row of section.entries) {
        for (const text of [row.label, row.value, row.note ?? ""]) {
          assert.equal(
            text.includes("—"),
            false,
            `em dash in ${row.id}`,
          );
          assert.equal(
            text.includes("–"),
            false,
            `en dash in ${row.id}`,
          );
        }
      }
    }
  });

  it("explains recent BigBlackMarket, Virus, and Antivirus rules", () => {
    const sections = buildGameWiki();
    const blob = sections
      .flatMap((section) => [
        section.title,
        section.summary,
        ...section.guide,
        ...(section.tables ?? []).flatMap((wikiTable) => [
          wikiTable.caption,
          ...wikiTable.headers,
          ...wikiTable.rows.flat(),
        ]),
        ...section.entries.flatMap((row) => [
          row.label,
          row.value,
          row.note ?? "",
        ]),
      ])
      .join(" ")
      .toLowerCase();
    assert.equal(blob.includes("daily shop"), true);
    assert.equal(blob.includes("weekly shop"), false);
    assert.equal(blob.includes("amarket is free"), true);
    assert.equal(blob.includes("4 cards"), true);
    assert.equal(blob.includes("8 cards"), false);
    assert.equal(
      blob.includes("that mixed order stays the same until the next restock"),
      true,
    );
    assert.equal(blob.includes("ultra rare"), true);
    assert.equal(blob.includes("special object"), true);
    assert.equal(blob.includes("data and photos"), true);
    assert.equal(blob.includes("scrambled"), true);
    assert.equal(blob.includes("usb stick"), true);
    assert.equal(blob.includes("one row for each target"), true);
    assert.equal(blob.includes("the binder sits in inventory"), true);
    assert.equal(blob.includes("view card"), true);
    assert.equal(
      blob.includes("the binder cannot be sold, traded, or discarded"),
      true,
    );
    assert.equal(blob.includes("same tile"), true);
    assert.equal(blob.includes("ready virus"), true);
    assert.equal(blob.includes("not camouflaged"), true);
    assert.equal(blob.includes("crafting"), true);
    assert.equal(
      blob.includes("half of the cheapest serverhub upgrade"),
      true,
    );
    assert.equal(blob.includes("most expensive"), false);
    assert.equal(blob.includes("a bounty can still be posted at 0"), true);
    assert.equal(
      blob.includes("a successful hack from aihelpers does finish a job"),
      true,
    );
    assert.equal(
      blob.includes("without h4ck a run can still be paid"),
      true,
    );
  });

  it("filters by every search word and keeps topic hits", () => {
    const virusHits = filterWikiSections("ready virus");
    assert.ok(virusHits.length > 0);
    assert.ok(
      virusHits.some((section) =>
        section.entries.some((row) =>
          `${row.label} ${row.value} ${row.note ?? ""}`
            .toLowerCase()
            .includes("ready"),
        ),
      ),
    );
    const none = filterWikiSections("zzzz-no-such-wiki-word");
    assert.equal(none.length, 0);
    const market = filterWikiSections("bigblackmarket");
    assert.ok(market.some((section) => section.id === "bigblackmarket"));
    const readyVirus = filterWikiSections("ready virus");
    const storeHit = readyVirus.find((section) => section.id === "store");
    assert.ok(storeHit);
    assert.equal(storeHit.entries.length, 1);
    assert.equal(storeHit.entries[0]?.id, "store-bigblackmarket");
    assert.ok(readyVirus.some((section) => section.id === "bigblackmarket"));
    const already = filterWikiSections("already");
    assert.ok(already.some((section) => section.id === "store"));
    const readyOnly = filterWikiSections("ready");
    assert.equal(
      readyOnly.some(
        (section) =>
          section.id === "store" &&
          section.guide.some((line) =>
            line.toLowerCase().includes("already"),
          ) &&
          section.entries.length === buildGameWiki()[0]?.entries.length,
      ),
      false,
    );
    const bitch = filterWikiSections("bitch");
    assert.ok(bitch.some((section) => section.id === "bitch"));
    const showcase = filterWikiSections("showcase");
    assert.ok(showcase.some((section) => section.id === "userfaces"));
  });

  it("keeps a few tables and longer guide paragraphs", () => {
    const sections = buildGameWiki();
    const tables = sections.flatMap((section) => section.tables ?? []);
    assert.ok(tables.length >= 6);
    assert.ok(tables.some((wikiTable) => wikiTable.id === "store-apps"));
    assert.ok(tables.some((wikiTable) => wikiTable.id === "casyno-wins"));
    assert.ok(tables.some((wikiTable) => wikiTable.id === "amarket-prices"));
    for (const section of sections) {
      assert.ok(
        section.guide.length >= 2,
        `${section.id} needs a readable guide`,
      );
      for (const paragraph of section.guide) {
        assert.ok(
          paragraph.length >= 40,
          `${section.id} has a short guide line: ${paragraph}`,
        );
      }
    }
  });
});
