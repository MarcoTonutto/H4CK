-- Stock&Tonic: old price scale and no buyback reserve (Marco 2026-12-29).
-- Fair / IPO divisor is 1 000 000 for every listing. Sales are now paid from
-- company cash, so both reserves go back into that cash.
--
-- Saved prices move to the new scale: player titles / 1 000, world titles
-- / 100 (integer, floor 1). This applies to listed titles and the delist
-- archive. Wallets, share counts, dividends, and historical trade cash
-- (notional, fee) stay as they are.

INSERT INTO company_cash_ledger
  (company_id, amount, balance_after, kind, memo, game_day)
SELECT
  id,
  stock_buyback_reserve,
  cash + stock_buyback_reserve,
  'stock_buyback_reserve_release',
  'Release buyback reserve into company cash',
  (now() AT TIME ZONE 'UTC')::date
FROM player_companies
WHERE stock_buyback_reserve > 0;

UPDATE player_companies
SET
  cash = cash + stock_buyback_reserve,
  stock_buyback_reserve = 0,
  updated_at = now()
WHERE stock_buyback_reserve > 0;

UPDATE stock_listings
SET
  npc_free_cash = npc_free_cash + npc_buyback_reserve,
  npc_buyback_reserve = 0,
  updated_at = now()
WHERE npc_buyback_reserve > 0;

UPDATE stock_listings
SET
  price = GREATEST(1, price / CASE listing_kind WHEN 'npc' THEN 100 ELSE 1000 END),
  fair_value = GREATEST(1, fair_value / CASE listing_kind WHEN 'npc' THEN 100 ELSE 1000 END),
  day_close_reference = GREATEST(1, day_close_reference / CASE listing_kind WHEN 'npc' THEN 100 ELSE 1000 END),
  updated_at = now();

UPDATE stock_price_history h
SET
  price = GREATEST(1, h.price / CASE sl.listing_kind WHEN 'npc' THEN 100 ELSE 1000 END),
  fair_value = GREATEST(1, h.fair_value / CASE sl.listing_kind WHEN 'npc' THEN 100 ELSE 1000 END)
FROM stock_listings sl
WHERE h.listing_id = sl.id;

UPDATE stock_holdings sh
SET
  avg_cost = GREATEST(1, sh.avg_cost / CASE sl.listing_kind WHEN 'npc' THEN 100 ELSE 1000 END),
  updated_at = now()
FROM stock_listings sl
WHERE sh.listing_id = sl.id
  AND sh.avg_cost > 0;

UPDATE stock_trades t
SET price = GREATEST(1, t.price / CASE sl.listing_kind WHEN 'npc' THEN 100 ELSE 1000 END)
FROM stock_listings sl
WHERE t.listing_id = sl.id;
