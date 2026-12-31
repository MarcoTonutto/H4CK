import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "./pool.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

interface Migration {
  id: string;
  resolveSql: () => string;
}

function resolvePath(candidates: string[]): string {
  const found = candidates.find((p) => existsSync(p));
  if (!found) {
    throw new Error(`File not found (tried: ${candidates.join(", ")})`);
  }
  return found;
}

function migrationFile(name: string): string {
  return readFileSync(
    resolvePath([
      join(__dirname, "migrations", name),
      join(__dirname, "../../src/db/migrations", name),
      join(process.cwd(), "src/db/migrations", name),
    ]),
    "utf8",
  );
}

/**
 * 001 bootstraps accounts/sessions/player_state (original alpha skeleton).
 * 002 adds employment columns + money_ledger + world_state.
 * 003 adds Store installs + ServerHub backups.
 * 004 adds UserFaces nick/profile/chat + mute/block/report.
 * 005 adds H4CK packets, hack jobs, world targets.
 * 006 adds OS notification log.
 * 007 adds Gambero system NPC + onboarding progress + early targets.
 * 008 adds BigBlackMarket P2P listings.
 * 009 adds tracking_updated_at for police heat decay.
 * 010 adds ServerHub four-axis levels (memory/power/speed/security).
 * 011 adds world_targets.sec_rating + pyramid NPC/company seeds.
 * 012 adds player_companies + company_employees (Entrepeniour).
 * 013 adds company cash, seats, salaries, company_cash_ledger.
 * 014 replaces Portalia/Nordwick with 23 nation state targets (Sec = 250×temp power).
 * 015 adds P2P company employment (hire/apply/leave unique job).
 * 016 adds Gambero post-onboarding daily jobs (1/day, NPC-only).
 * 017 adds AI Agents bots + parallel hack job slots.
 * 018 adds B.I.T.C.H. settings + holder snapshots.
 * 019 drops employee daily salary upper bound (no max; floor 0 remains).
 * 020 adds nation_sector_prefs + disinfo hack/AI agent fields.
 * 021 adds AI agent history fields (if present as SQL).
 * 022 sets NPC/company world_targets.money from sec_rating (10k–100k / 100k–1M).
 *     Later 087 raises company range to 5M–100M.
 * 023 lowers NPC money floor to 1k–100k (companies unchanged).
 * 024 adds HardenedRack_NPC (Sec 62, fixed money 500k — provisional strongest person).
 * 025 drops AI agent slot_index upper bound (floor 1 remains; no design roster max).
 * 026 restores AI agent slot_index upper bound (≤ 10; design roster max).
 * 027 softens CafeWiFi_NPC to Sec 1 (legacy soft seed; Gambero first Steal moved to DunaTheDog).
 * 028 adds DunaTheDog (Sec 1, fixed money 10; Steal duration fixed 10s in shared).
 * 029 adds profile_intel_unlocks (spy unlock scaffold; no duration/cost yet).
 * 030 adds spy hack type + unlock snapshot columns (company/state kinds reserved).
 * 031 adds UserFaces one-way friends + private attack-target list (player/npc).
 * 032 adds temporary_effects (generic timed buffs/debuffs on attack subjects).
 * 033 adds hidden_port hack type + hidden_port_probe notification kind.
 * 034 adds sabotage hack type + company_sabotage / company_income_reduced kinds.
 * 035 adds block_services hack type + nation_services_blocked notification kind.
 * 036 adds electoral_interference hack type.
 * 037 adds counter_hack hack type + counter_hack_active notification kind.
 * 038 adds Gambero onboarding step `market` (BigBlackMarket after Steal).
 * 039 adds player_state.home_layout (per-player home grid order).
 * 040 adds money_move OS notification kind (ledger-driven money alerts).
 * 041 preinstalls GlobalNews23 for existing accounts (ON CONFLICT DO NOTHING; no refund).
 * 042 adds Gambero onboarding step `final_mission` (sample daily after police tips).
 * 043 keeps existing GlobalNews23 installs; new accounts download it free from Store (no DELETE).
 * 044 adds F.I.G.A. scores, runs, and champion prize meta.
 * 045 allows negative company cash, lifetime seats_opened_count, red-day tracking,
 *     and company cash negative / auto-close notification kinds.
 * 046 makes F.I.G.A. best scores always appear on the leaderboard.
 * 047 sets F.I.G.A. champion prize to a fixed 10 000 (no ×10 ladder).
 * 048 adds admin role, blocked accounts, and admin_audit_log.
 * 049 adds BigBlackMarket data bounties (buy orders with escrow).
 * 050 adds player_state.parallel_threads_level (H4CK concurrent manual slots).
 * 051–053 add Stock&Tonic listings, archive, and buyback reserve.
 * 054 adds H4CK operation history log.
 * 055 adds ServerHub axis levels on profile_intel_unlocks Spy snapshots.
 * 084 adds ServerHub Data Yield (`loot_level` on player_state + spy snapshots).
 * 056 reserves data packets for running Scam/Sabotage jobs.
 * 057–058 F.I.G.A. score numeric / linear reconvert.
 * 059 adds Amarket collectible cards.
 * 060 Amarket official Store featured purchases (per cycle).
 * 061 B.I.T.C.H. prepaid continuous delete + permanent upgrades.
 * 062 widens company_employees.daily_salary to BIGINT (no design max;
 *     technical stop = Number.MAX_SAFE_INTEGER in shared).
 * 063 adds hack_jobs status `cancelled` (player cancel with full refund).
 * 064 adds Dead Drop Donut permanent Interception upgrade levels on player_state.
 * 065 adds Syndicate Coordinator (roster, vault, inventory, upgrades,
 *     group attacks, group chat) plus leave cooldown on player_state.
 * 071 adds Stock&Tonic NPC (world company) listing columns + shape check.
 * 075 rotates Gambero password hash (system account, not a player login).
 * 076 adds hashed one-time invite codes for new registration.
 * 077 F.I.G.A. anti-bot: run token, client IP, figa_audit_log.
 * 078 moderation queue (report status, global mute, growth indexes).
 * 079 Gambero is_npc mailbox (not a player account).
 * 080 Admin player list indexes (sessions last access, money sort).
 * 081 stores Terms and Privacy acceptance (time and text versions)
 *     and a one-time alpha welcome dismissal.
 * 085 adds player_state.newbie_shield_ended (once lost, forever).
 * 086 adds labeled player bots (`accounts.is_bot`, `player_bots`) and
 *     allows UserFaces names that end in `-bot`.
 * 087 sets NPC company world_targets.money to 5M–100M linear on Sec 100…320
 *     and rebases listed world-company Stock&Tonic cash/prices. Player
 *     company cash is not touched.
 * 088 keeps at most one active Counter-hack shield per subject.
 * 089 allows repeatable Amarket set prizes and Amarket card/pack notifications.
 * 090 adds Missions (daily / weekly / secret jobs after Gambero tutorial).
 * 091 adds Mail, Virus, Antivirus tables, infections, and mail messages.
 * 093 adds per-agent hack notification preference (default off).
 * 094 moves card trade onto BigBlackMarket and adds virus bounties.
 * 095 closes BigBlackMarket listings of camouflaged viruses and returns them.
 * 097 adds inventory_item_locks for BigBlackMarket data, card, and virus lock.
 * 115 adds nation_relations and nation_relation_news for taste-based alliances.
 * 098 rebases Stock&Tonic prices onto the corrected scale: player × 1 000
 *     from the pre-098 production prices (fair divisor 1 000), world ÷ 10
 *     (fair divisor 10 000). If the unused 10 000 player rebase already ran
 *     on a test database, player prices are divided by 10 instead.
 * 099 records who delivered a virus infection, so Antivirus names that
 *     player. Siphon loot goes to that same player.
 * 100 stores the 3 hour siphon window on each infection.
 * 101 turns owned AI Agents into DataCrawlers at Data Yield level 1.
 * 102 adds AIHelpers, helper jobs, and a separate roster from DataCrawlers.
 *     No refund. An active run keeps the job already started, then continues
 *     as easy Steal until the prepaid time ends.
 * 103 splits infected card groups, keeping the virus on one card per group.
 * 106 returns Stock&Tonic buyback reserves to company cash and rescales saved
 *     prices to fair divisor 1 000 000 (player ÷ 1 000, world ÷ 100).
 * `schema.sql` is the cumulative human-readable shape.
 */
const MIGRATIONS: Migration[] = [
  {
    id: "001_minimal_alpha",
    resolveSql: () => `
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS accounts (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email           TEXT NOT NULL UNIQUE,
  password_hash   TEXT NOT NULL,
  google_sub      TEXT UNIQUE,
  apple_sub       TEXT UNIQUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id      UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  token_hash      TEXT NOT NULL UNIQUE,
  expires_at      TIMESTAMPTZ NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sessions_account_id_idx ON sessions(account_id);
CREATE INDEX IF NOT EXISTS sessions_expires_at_idx ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS player_state (
  account_id      UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  money           BIGINT NOT NULL DEFAULT 0 CHECK (money >= 0),
  fame            BIGINT NOT NULL DEFAULT 0 CHECK (fame >= 0),
  tracking        REAL NOT NULL DEFAULT 0 CHECK (tracking >= 0 AND tracking <= 1),
  memory_cap      INT NOT NULL DEFAULT 100,
  memory_used     INT NOT NULL DEFAULT 0 CHECK (memory_used >= 0),
  has_server      BOOLEAN NOT NULL DEFAULT FALSE,
  police_lock_until TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS schema_migrations (
  id              TEXT PRIMARY KEY,
  applied_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
`,
  },
  {
    id: "002_work_money",
    resolveSql: () => migrationFile("002_work_money.sql"),
  },
  {
    id: "003_store_serverhub",
    resolveSql: () => migrationFile("003_store_serverhub.sql"),
  },
  {
    id: "004_userfaces",
    resolveSql: () => migrationFile("004_userfaces.sql"),
  },
  {
    id: "005_h4ck",
    resolveSql: () => migrationFile("005_h4ck.sql"),
  },
  {
    id: "006_notifications",
    resolveSql: () => migrationFile("006_notifications.sql"),
  },
  {
    id: "007_gambero",
    resolveSql: () => migrationFile("007_gambero.sql"),
  },
  {
    id: "008_bigblackmarket",
    resolveSql: () => migrationFile("008_bigblackmarket.sql"),
  },
  {
    id: "009_police_heat",
    resolveSql: () => migrationFile("009_police_heat.sql"),
  },
  {
    id: "010_server_axes",
    resolveSql: () => migrationFile("010_server_axes.sql"),
  },
  {
    id: "011_security_bands",
    resolveSql: () => migrationFile("011_security_bands.sql"),
  },
  {
    id: "012_entrepeniour_globalnews23",
    resolveSql: () => migrationFile("012_entrepeniour_globalnews23.sql"),
  },
  {
    id: "013_company_dashboard",
    resolveSql: () => migrationFile("013_company_dashboard.sql"),
  },
  {
    id: "014_state_targets_23",
    resolveSql: () => migrationFile("014_state_targets_23.sql"),
  },
  {
    id: "015_company_employment",
    resolveSql: () => migrationFile("015_company_employment.sql"),
  },
  {
    id: "016_gambero_daily",
    resolveSql: () => migrationFile("016_gambero_daily.sql"),
  },
  {
    id: "017_ai_agents",
    resolveSql: () => migrationFile("017_ai_agents.sql"),
  },
  {
    id: "018_bitch",
    resolveSql: () => migrationFile("018_bitch.sql"),
  },
  {
    id: "019_employee_salary_no_max",
    resolveSql: () => migrationFile("019_employee_salary_no_max.sql"),
  },
  {
    id: "020_disinfo",
    resolveSql: () => migrationFile("020_disinfo.sql"),
  },
  {
    id: "021_ai_agent_history",
    resolveSql: () => migrationFile("021_ai_agent_history.sql"),
  },
  {
    id: "022_npc_company_money",
    resolveSql: () => migrationFile("022_npc_company_money.sql"),
  },
  {
    id: "023_npc_money_1k_floor",
    resolveSql: () => migrationFile("023_npc_money_1k_floor.sql"),
  },
  {
    id: "024_hardened_rack_npc",
    resolveSql: () => migrationFile("024_hardened_rack_npc.sql"),
  },
  {
    id: "025_ai_agents_slot_no_max",
    resolveSql: () => migrationFile("025_ai_agents_slot_no_max.sql"),
  },
  {
    id: "026_ai_agents_slot_max_10",
    resolveSql: () => migrationFile("026_ai_agents_slot_max_10.sql"),
  },
  {
    id: "027_cafe_wifi_sec1",
    resolveSql: () => migrationFile("027_cafe_wifi_sec1.sql"),
  },
  {
    id: "028_duna_the_dog_npc",
    resolveSql: () => migrationFile("028_duna_the_dog_npc.sql"),
  },
  {
    id: "029_profile_intel_unlocks",
    resolveSql: () => migrationFile("029_profile_intel_unlocks.sql"),
  },
  {
    id: "030_spy_hack",
    resolveSql: () => migrationFile("030_spy_hack.sql"),
  },
  {
    id: "031_userfaces_friends_targets",
    resolveSql: () => migrationFile("031_userfaces_friends_targets.sql"),
  },
  {
    id: "032_temporary_effects",
    resolveSql: () => migrationFile("032_temporary_effects.sql"),
  },
  {
    id: "033_hidden_port",
    resolveSql: () => migrationFile("033_hidden_port.sql"),
  },
  {
    id: "034_sabotage",
    resolveSql: () => migrationFile("034_sabotage.sql"),
  },
  {
    id: "035_block_services",
    resolveSql: () => migrationFile("035_block_services.sql"),
  },
  {
    id: "036_electoral_interference",
    resolveSql: () => migrationFile("036_electoral_interference.sql"),
  },
  {
    id: "037_counter_hack",
    resolveSql: () => migrationFile("037_counter_hack.sql"),
  },
  {
    id: "038_gambero_market_step",
    resolveSql: () => migrationFile("038_gambero_market_step.sql"),
  },
  {
    id: "039_home_layout",
    resolveSql: () => migrationFile("039_home_layout.sql"),
  },
  {
    id: "040_money_move_notifications",
    resolveSql: () => migrationFile("040_money_move_notifications.sql"),
  },
  {
    id: "041_globalnews23_preinstall",
    resolveSql: () => migrationFile("041_globalnews23_preinstall.sql"),
  },
  {
    id: "042_gambero_final_mission",
    resolveSql: () => migrationFile("042_gambero_final_mission.sql"),
  },
  {
    id: "043_globalnews23_store_download",
    resolveSql: () => migrationFile("043_globalnews23_store_download.sql"),
  },
  {
    id: "044_figa",
    resolveSql: () => migrationFile("044_figa.sql"),
  },
  {
    id: "045_company_seats_negative_cash",
    resolveSql: () => migrationFile("045_company_seats_negative_cash.sql"),
  },
  {
    id: "046_figa_always_leaderboard",
    resolveSql: () => migrationFile("046_figa_always_leaderboard.sql"),
  },
  {
    id: "047_figa_fixed_champion_prize",
    resolveSql: () => migrationFile("047_figa_fixed_champion_prize.sql"),
  },
  {
    id: "048_admin",
    resolveSql: () => migrationFile("048_admin.sql"),
  },
  {
    id: "049_market_bounties",
    resolveSql: () => migrationFile("049_market_bounties.sql"),
  },
  {
    id: "050_parallel_threads",
    resolveSql: () => migrationFile("050_parallel_threads.sql"),
  },
  {
    id: "051_stock_and_tonic",
    resolveSql: () => migrationFile("051_stock_and_tonic.sql"),
  },
  {
    id: "052_stock_listing_archive",
    resolveSql: () => migrationFile("052_stock_listing_archive.sql"),
  },
  {
    id: "053_stock_buyback_reserve",
    resolveSql: () => migrationFile("053_stock_buyback_reserve.sql"),
  },
  {
    id: "054_h4ck_history",
    resolveSql: () => migrationFile("054_h4ck_history.sql"),
  },
  {
    id: "055_profile_intel_server_levels",
    resolveSql: () => migrationFile("055_profile_intel_server_levels.sql"),
  },
  {
    id: "056_scam_packet_reserve",
    resolveSql: () => migrationFile("056_scam_packet_reserve.sql"),
  },
  {
    id: "057_figa_score_numeric",
    resolveSql: () => migrationFile("057_figa_score_numeric.sql"),
  },
  {
    id: "058_figa_linear_score_reconvert",
    resolveSql: () => migrationFile("058_figa_linear_score_reconvert.sql"),
  },
  {
    id: "059_amarket",
    resolveSql: () => migrationFile("059_amarket.sql"),
  },
  {
    id: "060_amarket_store_offers",
    resolveSql: () => migrationFile("060_amarket_store_offers.sql"),
  },
  {
    id: "061_bitch_continuous_delete_prepaid",
    resolveSql: () => migrationFile("061_bitch_continuous_delete_prepaid.sql"),
  },
  {
    id: "062_employee_salary_bigint",
    resolveSql: () => migrationFile("062_employee_salary_bigint.sql"),
  },
  {
    id: "063_h4ck_cancel",
    resolveSql: () => migrationFile("063_h4ck_cancel.sql"),
  },
  {
    id: "064_dead_drop_donut",
    resolveSql: () => migrationFile("064_dead_drop_donut.sql"),
  },
  {
    id: "065_syndicate_coordinator",
    resolveSql: () => migrationFile("065_syndicate_coordinator.sql"),
  },
  {
    id: "066_syndicate_join_requests",
    resolveSql: () => migrationFile("066_syndicate_join_requests.sql"),
  },
  {
    id: "067_userfaces_avatar_gallery",
    resolveSql: () => migrationFile("067_userfaces_avatar_gallery.sql"),
  },
  {
    id: "068_userfaces_avatar_mixed_11",
    resolveSql: () => migrationFile("068_userfaces_avatar_mixed_11.sql"),
  },
  {
    id: "069_syndicate_chat_last_read",
    resolveSql: () => migrationFile("069_syndicate_chat_last_read.sql"),
  },
  {
    id: "070_company_chat",
    resolveSql: () => migrationFile("070_company_chat.sql"),
  },
  {
    id: "071_stock_npc_companies",
    resolveSql: () => migrationFile("071_stock_npc_companies.sql"),
  },
  {
    id: "072_stock_holdings_avg_cost",
    resolveSql: () => migrationFile("072_stock_holdings_avg_cost.sql"),
  },
  {
    id: "073_stock_npc_price_rebase",
    resolveSql: () => migrationFile("073_stock_npc_price_rebase.sql"),
  },
  {
    id: "074_syndicate_group_attacks_repeat_target",
    resolveSql: () =>
      migrationFile("074_syndicate_group_attacks_repeat_target.sql"),
  },
  {
    id: "075_gambero_unusable_password",
    resolveSql: () => migrationFile("075_gambero_unusable_password.sql"),
  },
  {
    id: "076_invite_codes",
    resolveSql: () => migrationFile("076_invite_codes.sql"),
  },
  {
    id: "077_figa_antibot",
    resolveSql: () => migrationFile("077_figa_antibot.sql"),
  },
  {
    id: "078_moderation_queue",
    resolveSql: () => migrationFile("078_moderation_queue.sql"),
  },
  {
    id: "079_gambero_is_npc",
    resolveSql: () => migrationFile("079_gambero_is_npc.sql"),
  },
  {
    id: "080_admin_player_list_indexes",
    resolveSql: () => migrationFile("080_admin_player_list_indexes.sql"),
  },
  {
    id: "081_account_legal",
    resolveSql: () => migrationFile("081_account_legal.sql"),
  },
  {
    id: "082_gambero_tutorial_unlock",
    resolveSql: () => migrationFile("082_gambero_tutorial_unlock.sql"),
  },
  {
    id: "083_os_first_install",
    resolveSql: () => migrationFile("083_os_first_install.sql"),
  },
  {
    id: "084_serverhub_steal_loot",
    resolveSql: () => migrationFile("084_serverhub_steal_loot.sql"),
  },
  {
    id: "085_newbie_shield_ended",
    resolveSql: () => migrationFile("085_newbie_shield_ended.sql"),
  },
  {
    id: "086_player_bots",
    resolveSql: () => migrationFile("086_player_bots.sql"),
  },
  {
    id: "087_npc_company_money_5m_100m",
    resolveSql: () => migrationFile("087_npc_company_money_5m_100m.sql"),
  },
  {
    id: "088_counter_hack_one_shield",
    resolveSql: () => migrationFile("088_counter_hack_one_shield.sql"),
  },
  {
    id: "089_amarket_inventory_sets",
    resolveSql: () => migrationFile("089_amarket_inventory_sets.sql"),
  },
  {
    id: "090_missions",
    resolveSql: () => migrationFile("090_missions.sql"),
  },
  {
    id: "091_virus_mail_antivirus",
    resolveSql: () => migrationFile("091_virus_mail_antivirus.sql"),
  },
  {
    id: "092_mail_open_download",
    resolveSql: () => migrationFile("092_mail_open_download.sql"),
  },
  {
    id: "093_ai_agent_hack_notifications",
    resolveSql: () => migrationFile("093_ai_agent_hack_notifications.sql"),
  },
  {
    id: "094_bbm_cards_virus_bounties",
    resolveSql: () => migrationFile("094_bbm_cards_virus_bounties.sql"),
  },
  {
    id: "095_unlist_camouflaged_viruses",
    resolveSql: () => migrationFile("095_unlist_camouflaged_viruses.sql"),
  },
  {
    id: "096_camouflage_object_infection",
    resolveSql: () => migrationFile("096_camouflage_object_infection.sql"),
  },
  {
    id: "097_inventory_item_locks",
    resolveSql: () => migrationFile("097_inventory_item_locks.sql"),
  },
  {
    id: "098_stock_price_scale_player_x1000_world_div10",
    resolveSql: () =>
      migrationFile("098_stock_price_scale_player_x1000_world_div10.sql"),
  },
  {
    id: "099_virus_infection_infector",
    resolveSql: () => migrationFile("099_virus_infection_infector.sql"),
  },
  {
    id: "100_virus_siphon_slot",
    resolveSql: () => migrationFile("100_virus_siphon_slot.sql"),
  },
  {
    id: "101_datacrawlers_yield",
    resolveSql: () => migrationFile("101_datacrawlers_yield.sql"),
  },
  {
    id: "102_aihelpers",
    resolveSql: () => migrationFile("102_aihelpers.sql"),
  },
  {
    id: "103_split_infected_card_groups",
    resolveSql: () => migrationFile("103_split_infected_card_groups.sql"),
  },
  {
    id: "104_virus_infection_by_camouflager",
    resolveSql: () =>
      migrationFile("104_virus_infection_by_camouflager.sql"),
  },  {
    id: "105_account_email",
    resolveSql: () => migrationFile("105_account_email.sql"),
  },
  {
    id: "106_stock_cash_old_scale",
    resolveSql: () => migrationFile("106_stock_cash_old_scale.sql"),
  },
  {
    id: "107_stock_daily_trade_idx",
    resolveSql: () => migrationFile("107_stock_daily_trade_idx.sql"),
  },
  {
    id: "108_casyno",
    resolveSql: () => migrationFile("108_casyno.sql"),
  },
  {
    id: "109_withdraw_zero_price_listings",
    resolveSql: () => migrationFile("109_withdraw_zero_price_listings.sql"),
  },
  {
    id: "110_missions_three_per_period",
    resolveSql: () => migrationFile("110_missions_three_per_period.sql"),
  },
  {
    id: "111_casyno_jackpot_precision",
    resolveSql: () => migrationFile("111_casyno_jackpot_precision.sql"),
  },
  {
    id: "112_amarket_components_packs",
    resolveSql: () => migrationFile("112_amarket_components_packs.sql"),
  },
  {
    id: "113_vanity_showcase_specials",
    resolveSql: () => migrationFile("113_vanity_showcase_specials.sql"),
  },
  {
    id: "114_amarket_daily_shop",
    resolveSql: () => migrationFile("114_amarket_daily_shop.sql"),
  },
  {
    id: "115_nation_relations",
    resolveSql: () => migrationFile("115_nation_relations.sql"),
  },
];

async function migrate() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    for (const migration of MIGRATIONS) {
      const { rows } = await client.query<{ id: string }>(
        "SELECT id FROM schema_migrations WHERE id = $1",
        [migration.id],
      );
      if (rows.length > 0) {
        console.log(`Migration ${migration.id} already applied`);
        continue;
      }

      const sql = migration.resolveSql();
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          "INSERT INTO schema_migrations (id) VALUES ($1) ON CONFLICT DO NOTHING",
          [migration.id],
        );
        await client.query("COMMIT");
        console.log(`Applied migration ${migration.id}`);
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
    }
  } finally {
    client.release();
    await pool.end();
  }
}

migrate().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
