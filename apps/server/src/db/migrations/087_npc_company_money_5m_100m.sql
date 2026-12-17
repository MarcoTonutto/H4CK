-- NPC company available money: 5_000_000..100_000_000 linear Sec 100..320.
-- Person NPC balances unchanged. Player company cash (player_companies) untouched.
-- Stock&Tonic world listings rebase valuation cash and prices onto the new
-- curve. Player listings stay as they are. Holdings avg_cost is set to the
-- new listing price so mark-to-market P&L is ~0 at rebase (same pattern as 073).

UPDATE world_targets
SET money = ROUND(
  5000000 + LEAST(1.0, GREATEST(0.0, (sec_rating - 100)::float / 220.0)) * 95000000
)::BIGINT
WHERE kind = 'company';

WITH rebased AS (
  SELECT
    sl.id,
    wt.money AS new_cash,
    FLOOR(wt.money * 30 / 100)::bigint AS new_reserve,
    GREATEST(
      1,
      FLOOR(
        (
          wt.money
          + GREATEST(0, FLOOR(sl.net_ema)) * 30
        ) / 1000
      )
    )::bigint AS new_price
  FROM stock_listings sl
  JOIN world_targets wt ON wt.id = sl.world_target_id
  WHERE sl.listing_kind = 'npc'
    AND sl.status = 'listed'
    AND wt.kind = 'company'
)
UPDATE stock_listings sl
SET
  npc_buyback_reserve = r.new_reserve,
  npc_free_cash = r.new_cash - r.new_reserve,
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
