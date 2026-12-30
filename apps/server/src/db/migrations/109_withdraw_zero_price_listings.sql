-- BigBlackMarket listings need a price of at least 1.
-- Open listings priced below that close and each item returns to its seller,
-- the same way a cancellation by the seller works. Listings hold no money,
-- so this migration does not move money. Closed listings stay as history
-- and Bounties are not touched.

LOCK TABLE market_listings, amarket_card_listings, amarket_holdings,
  infected_card_groups, viruses
  IN SHARE ROW EXCLUSIVE MODE;

-- Listed data never leaves the seller, so closing the listing frees it.
UPDATE market_listings
SET status = 'cancelled'
WHERE status = 'active'
  AND price < 1;

WITH returned AS (
  UPDATE amarket_card_listings
  SET status = 'cancelled'
  WHERE status = 'active'
    AND price < 1
  RETURNING id, seller_account_id, card_id, qty
), totals AS (
  SELECT seller_account_id, card_id, SUM(qty)::int AS qty
  FROM returned
  GROUP BY seller_account_id, card_id
), released AS (
  UPDATE amarket_holdings h
  SET listed_qty = GREATEST(0, h.listed_qty - t.qty)
  FROM totals t
  WHERE h.account_id = t.seller_account_id
    AND h.card_id = t.card_id
), unlinked AS (
  UPDATE infected_card_groups g
  SET listing_id = NULL
  FROM returned r
  WHERE g.listing_id = r.id
)
INSERT INTO amarket_audit_log (account_id, kind, detail)
SELECT seller_account_id,
       'listing_cancel',
       jsonb_build_object(
         'listingId', id,
         'cardId', card_id,
         'qty', qty,
         'reason', 'price_below_minimum'
       )
FROM returned;

-- A listed virus without a price was also sold for 0.
UPDATE viruses
SET status = CASE
      WHEN camouflaged_at IS NOT NULL THEN 'camouflaged'
      ELSE 'ready'
    END,
    listing_price = NULL,
    listing_expires_at = NULL,
    updated_at = now()
WHERE status = 'listed_market'
  AND COALESCE(listing_price, 0) < 1;
