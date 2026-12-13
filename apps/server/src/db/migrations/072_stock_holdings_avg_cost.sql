-- Stock&Tonic: weighted average purchase price per holding (portfolio P&L).
-- CHOICE: cost basis = trade price (notional / qty), fees excluded from avg_cost.

ALTER TABLE stock_holdings
  ADD COLUMN IF NOT EXISTS avg_cost BIGINT NOT NULL DEFAULT 0
    CHECK (avg_cost >= 0);

-- Backfill from buy trades (weighted). Fallback: current listing price
-- (covers founder IPO allotments with no buy rows yet).
UPDATE stock_holdings sh
SET avg_cost = COALESCE(
  (
    SELECT CASE
      WHEN SUM(st.qty) > 0
        THEN FLOOR(SUM(st.price * st.qty)::numeric / SUM(st.qty))
      ELSE NULL
    END
    FROM stock_trades st
    WHERE st.listing_id = sh.listing_id
      AND st.account_id = sh.account_id
      AND st.side = 'buy'
  ),
  (
    SELECT sl.price
    FROM stock_listings sl
    WHERE sl.id = sh.listing_id
  ),
  1
)
WHERE sh.avg_cost = 0 AND sh.shares > 0;
