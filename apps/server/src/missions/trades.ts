/**
 * Which Mail and BigBlackMarket daily jobs a player can finish right now.
 * Infected items count like clean ones, so the offer never hints at a virus.
 */
import {
  AMARKET_CARDS_BY_ID,
  MISSIONS_TRADE_DATA_MIN,
  amarketCardBuyerTotal,
  amarketStoreCycleIndex,
  amarketStoreOffersForCycle,
  bigBlackMarketBuyerTotal,
  isMemoryFull,
  type MissionTradeKind,
} from "@h4ck/shared";
import { getGlobalClock } from "../clock.js";
import { query } from "../db/pool.js";
import { PACKET_NOT_LOCKED_SQL } from "../economy/itemLock.js";
import { isAppInstalled } from "../economy/store.js";

/** Same window of card listings that BigBlackMarket shows. */
const CARD_LISTINGS_SHOWN = 200;

async function hasMailRecipient(accountId: string): Promise<boolean> {
  const { rows } = await query(
    `SELECT 1
     FROM userfaces_profiles uf
     JOIN accounts a ON a.id = uf.account_id
     WHERE uf.account_id <> $1
       AND a.is_npc = FALSE
       AND a.anonymized_at IS NULL
       AND a.blocked_at IS NULL
     LIMIT 1`,
    [accountId],
  );
  return rows.length > 0;
}

async function canMailCard(accountId: string): Promise<boolean> {
  const { rows } = await query<{ card_id: string }>(
    `SELECT h.card_id
     FROM amarket_holdings h
     WHERE h.account_id = $1
       AND h.qty > h.listed_qty
       AND NOT EXISTS (
         SELECT 1 FROM inventory_item_locks lk
         WHERE lk.account_id = h.account_id
           AND lk.item_kind = 'card'
           AND lk.item_key = h.card_id
       )`,
    [accountId],
  );
  return rows.some((row) => AMARKET_CARDS_BY_ID.has(row.card_id));
}

/** One Mail carries clean data of one target, or one whole infected group. */
async function canMailData(accountId: string): Promise<boolean> {
  const { rows } = await query(
    `SELECT 1
     FROM data_packets dp
     WHERE dp.owner_account_id = $1
       AND dp.still_occupies_memory = TRUE
       AND dp.reserved_by_job_id IS NULL
       AND dp.reserved_by_virus_id IS NULL
       AND NOT EXISTS (
         SELECT 1 FROM market_listings ml
         WHERE ml.packet_id = dp.id
           AND ml.status = 'active'
           AND ml.expires_at > now()
       )
       AND ${PACKET_NOT_LOCKED_SQL}
     GROUP BY dp.subject_kind, dp.subject_id,
              CASE WHEN dp.infection_active THEN dp.id END
     HAVING SUM(dp.qty) >= $2
     LIMIT 1`,
    [accountId, MISSIONS_TRADE_DATA_MIN],
  );
  return rows.length > 0;
}

async function canBuyData(
  accountId: string,
  money: number,
  freeDisk: number,
): Promise<boolean> {
  if (freeDisk < MISSIONS_TRADE_DATA_MIN) return false;
  const { rows } = await query<{ price: string }>(
    `SELECT MIN(ml.price)::text AS price
     FROM market_listings ml
     JOIN accounts seller ON seller.id = ml.seller_account_id
       AND seller.anonymized_at IS NULL
     JOIN data_packets dp ON dp.id = ml.packet_id
       AND dp.owner_account_id = ml.seller_account_id
       AND dp.still_occupies_memory = TRUE
     WHERE ml.status = 'active'
       AND ml.expires_at > now()
       AND ml.seller_account_id <> $1
       AND ml.data_qty >= $2
       AND ml.data_qty <= $3
       AND NOT (
         ml.subject_kind = 'player'
         AND EXISTS (
           SELECT 1 FROM accounts subj
           WHERE subj.id::text = ml.subject_id
             AND subj.anonymized_at IS NOT NULL
         )
       )
       AND ${PACKET_NOT_LOCKED_SQL}
     HAVING COUNT(*) > 0`,
    [accountId, MISSIONS_TRADE_DATA_MIN, freeDisk],
  );
  const cheapest = rows[0];
  return (
    cheapest != null &&
    bigBlackMarketBuyerTotal(Number(cheapest.price)) <= money
  );
}

async function canBuyCard(accountId: string, money: number): Promise<boolean> {
  const cycle = amarketStoreCycleIndex(getGlobalClock().gameDayUtc);
  const affordable = amarketStoreOffersForCycle(cycle).filter(
    (offer) => offer.price <= money,
  );
  if (affordable.length > 0) {
    const { rows } = await query<{ card_id: string }>(
      `SELECT card_id FROM amarket_store_purchases
       WHERE account_id = $1 AND cycle_index = $2`,
      [accountId, cycle],
    );
    const bought = new Set(rows.map((row) => row.card_id));
    if (affordable.some((offer) => !bought.has(offer.cardId))) return true;
  }
  const { rows } = await query<{ price: string }>(
    `SELECT MIN(shown.price)::text AS price
     FROM (
       SELECT l.seller_account_id, l.card_id, l.price
       FROM amarket_card_listings l
       JOIN accounts seller ON seller.id = l.seller_account_id
         AND seller.anonymized_at IS NULL
       WHERE l.status = 'active'
         AND l.expires_at > now()
       ORDER BY l.created_at DESC
       LIMIT $2
     ) shown
     WHERE shown.seller_account_id <> $1
       -- Buying a card listing priced at 0 fails in the ledger.
       AND shown.price > 0
       AND NOT EXISTS (
         SELECT 1 FROM inventory_item_locks lk
         WHERE lk.account_id = shown.seller_account_id
           AND lk.item_kind = 'card'
           AND lk.item_key = shown.card_id
       )
     HAVING COUNT(*) > 0`,
    [accountId, CARD_LISTINGS_SHOWN],
  );
  const cheapest = rows[0];
  return (
    cheapest != null && amarketCardBuyerTotal(Number(cheapest.price)) <= money
  );
}

export async function listFeasibleTradeMissions(
  accountId: string,
): Promise<MissionTradeKind[]> {
  const [mail, market] = await Promise.all([
    isAppInstalled(accountId, "mail"),
    isAppInstalled(accountId, "bigblackmarket"),
  ]);
  const out: MissionTradeKind[] = [];
  if (mail && (await hasMailRecipient(accountId))) {
    if (await canMailCard(accountId)) out.push("mail_card");
    if (await canMailData(accountId)) out.push("mail_data");
  }
  if (market) {
    const { rows } = await query<{
      money: string;
      memory_cap: number;
      memory_used: number;
    }>(
      `SELECT money::text, memory_cap, memory_used
       FROM player_state WHERE account_id = $1`,
      [accountId],
    );
    const state = rows[0];
    if (!state) return out;
    const money = Math.max(0, Number(state.money));
    const freeDisk = isMemoryFull(state.memory_used, state.memory_cap)
      ? 0
      : state.memory_cap - state.memory_used;
    if (await canBuyData(accountId, money, freeDisk)) out.push("buy_data");
    if (await canBuyCard(accountId, money)) out.push("buy_card");
  }
  return out;
}
