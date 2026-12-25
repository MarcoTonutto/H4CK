-- Stock&Tonic: corrected share-price scale (Marco 2026-12-25).
-- Player companies: market and fair price 1 000 times the original
-- cash / 1 000 000 scale (fair / IPO divisor 1 000). World companies:
-- divisor 10 000, so production prices drop by one order of magnitude
-- (about 99 000 becomes about 9 900).
--
-- Production is still on migration 097. This rebase therefore starts from
-- those saved prices: player × 1 000, world ÷ 10 (integer, floor 1).
--
-- The previous 098 on main multiplied player prices by 10 000 and left world
-- prices alone. That file is not in production. If a test database already
-- recorded 098_stock_player_price_x10000, player prices are divided by 10
-- (10 000-scale → 1 000-scale) and world prices still divide by 10.
--
-- Share counts, cash, buyback reserves, dividends, and historical trade cash
-- (notional, fee) stay as they are. Charts, percent profit and loss, and the
-- daily band stay coherent because price, fair value, day close, average
-- cost, and trade price move together. listing_kind covers listed titles and
-- the delist archive.

DO $$
DECLARE
  leftover_player_x10000 boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM schema_migrations
    WHERE id = '098_stock_player_price_x10000'
  ) INTO leftover_player_x10000;

  IF leftover_player_x10000 THEN
    UPDATE stock_listings
    SET
      price = GREATEST(1, price / 10),
      fair_value = GREATEST(1, fair_value / 10),
      day_close_reference = GREATEST(1, day_close_reference / 10),
      updated_at = now()
    WHERE listing_kind = 'player';

    UPDATE stock_price_history h
    SET
      price = GREATEST(1, h.price / 10),
      fair_value = GREATEST(1, h.fair_value / 10)
    FROM stock_listings sl
    WHERE h.listing_id = sl.id
      AND sl.listing_kind = 'player';

    UPDATE stock_holdings sh
    SET
      avg_cost = GREATEST(1, sh.avg_cost / 10),
      updated_at = now()
    FROM stock_listings sl
    WHERE sh.listing_id = sl.id
      AND sl.listing_kind = 'player'
      AND sh.avg_cost > 0;

    UPDATE stock_trades t
    SET price = GREATEST(1, t.price / 10)
    FROM stock_listings sl
    WHERE t.listing_id = sl.id
      AND sl.listing_kind = 'player';
  ELSE
    UPDATE stock_listings
    SET
      price = price * 1000,
      fair_value = fair_value * 1000,
      day_close_reference = day_close_reference * 1000,
      updated_at = now()
    WHERE listing_kind = 'player';

    UPDATE stock_price_history h
    SET
      price = h.price * 1000,
      fair_value = h.fair_value * 1000
    FROM stock_listings sl
    WHERE h.listing_id = sl.id
      AND sl.listing_kind = 'player';

    UPDATE stock_holdings sh
    SET
      avg_cost = sh.avg_cost * 1000,
      updated_at = now()
    FROM stock_listings sl
    WHERE sh.listing_id = sl.id
      AND sl.listing_kind = 'player'
      AND sh.avg_cost > 0;

    UPDATE stock_trades t
    SET price = t.price * 1000
    FROM stock_listings sl
    WHERE t.listing_id = sl.id
      AND sl.listing_kind = 'player';
  END IF;
END $$;

UPDATE stock_listings
SET
  price = GREATEST(1, price / 10),
  fair_value = GREATEST(1, fair_value / 10),
  day_close_reference = GREATEST(1, day_close_reference / 10),
  updated_at = now()
WHERE listing_kind = 'npc';

UPDATE stock_price_history h
SET
  price = GREATEST(1, h.price / 10),
  fair_value = GREATEST(1, h.fair_value / 10)
FROM stock_listings sl
WHERE h.listing_id = sl.id
  AND sl.listing_kind = 'npc';

UPDATE stock_holdings sh
SET
  avg_cost = GREATEST(1, sh.avg_cost / 10),
  updated_at = now()
FROM stock_listings sl
WHERE sh.listing_id = sl.id
  AND sl.listing_kind = 'npc'
  AND sh.avg_cost > 0;

UPDATE stock_trades t
SET price = GREATEST(1, t.price / 10)
FROM stock_listings sl
WHERE t.listing_id = sl.id
  AND sl.listing_kind = 'npc';
