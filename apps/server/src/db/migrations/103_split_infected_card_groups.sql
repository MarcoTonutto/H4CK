-- Each infected card group keeps its virus on the first card only.
-- The existing group row is that first card and keeps its virus attribution.
-- The remaining cards stay in the owner's holdings as clean cards.
-- Active listings of several infected cards return to the seller, because
-- their price is a total for the whole group. Listings hold no money.

LOCK TABLE amarket_card_listings, amarket_holdings, infected_card_groups
  IN SHARE ROW EXCLUSIVE MODE;

WITH returned AS (
  UPDATE amarket_card_listings l
  SET status = 'cancelled'
  FROM infected_card_groups g
  WHERE g.qty > 1
    AND g.listing_id = l.id
    AND l.status = 'active'
  RETURNING l.seller_account_id, l.card_id, l.qty
), totals AS (
  SELECT seller_account_id, card_id, SUM(qty)::int AS qty
  FROM returned
  GROUP BY seller_account_id, card_id
)
UPDATE amarket_holdings h
SET listed_qty = GREATEST(0, h.listed_qty - t.qty)
FROM totals t
WHERE h.account_id = t.seller_account_id
  AND h.card_id = t.card_id;

UPDATE infected_card_groups
SET qty = 1,
    listing_id = NULL
WHERE qty > 1;
