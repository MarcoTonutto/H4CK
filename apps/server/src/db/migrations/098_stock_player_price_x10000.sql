-- Stock&Tonic: player-company share prices move onto the new scale.
-- Marco 2026-12-25: visible market price × 10 000. Fair / IPO divisor 100
-- (was 1 000 000). World (NPC) listings stay on divisor 1 000.
--
-- Multiply already-saved player prices so charts, P&L, and the daily band
-- stay coherent. Share counts, cash, buyback reserves, dividends, and the
-- historical cash amounts of trades (notional, fee) stay as they are.
-- listing_kind = 'player' covers listed titles and the delist archive.

UPDATE stock_listings
SET
  price = price * 10000,
  fair_value = fair_value * 10000,
  day_close_reference = day_close_reference * 10000,
  updated_at = now()
WHERE listing_kind = 'player';

UPDATE stock_price_history h
SET
  price = h.price * 10000,
  fair_value = h.fair_value * 10000
FROM stock_listings sl
WHERE h.listing_id = sl.id
  AND sl.listing_kind = 'player';

UPDATE stock_holdings sh
SET
  avg_cost = sh.avg_cost * 10000,
  updated_at = now()
FROM stock_listings sl
WHERE sh.listing_id = sl.id
  AND sl.listing_kind = 'player'
  AND sh.avg_cost > 0;

UPDATE stock_trades t
SET price = t.price * 10000
FROM stock_listings sl
WHERE t.listing_id = sl.id
  AND sl.listing_kind = 'player';
