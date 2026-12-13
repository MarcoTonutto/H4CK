-- Stock&Tonic: rebase seeded world (NPC) listing prices onto CHOICE divisor 1000.
-- Player listings untouched. Trade impact / rounding formulas unchanged.
--
-- Holdings: set avg_cost = new listing price so mark-to-market P&L is ~0 at
-- rebase (players bought at price 1 when the integer price could not move;
-- keeping avg_cost=1 would invent a huge unrealized gain overnight).
-- Share counts and cash paid historically are unchanged.

WITH rebased AS (
  SELECT
    id,
    GREATEST(
      1,
      FLOOR(
        (
          npc_free_cash
          + npc_buyback_reserve
          + GREATEST(0, FLOOR(net_ema)) * 30
        ) / 1000
      )
    )::bigint AS new_price
  FROM stock_listings
  WHERE listing_kind = 'npc' AND status = 'listed'
)
UPDATE stock_listings sl
SET
  price = r.new_price,
  fair_value = r.new_price,
  day_close_reference = r.new_price,
  updated_at = now()
FROM rebased r
WHERE sl.id = r.id;

UPDATE stock_holdings sh
SET
  avg_cost = sl.price,
  updated_at = now()
FROM stock_listings sl
WHERE sh.listing_id = sl.id
  AND sl.listing_kind = 'npc'
  AND sh.shares > 0;

INSERT INTO stock_price_history (listing_id, price, fair_value, reason, game_day)
SELECT
  sl.id,
  sl.price,
  sl.fair_value,
  'npc_price_rebase',
  CURRENT_DATE
FROM stock_listings sl
WHERE sl.listing_kind = 'npc' AND sl.status = 'listed';
