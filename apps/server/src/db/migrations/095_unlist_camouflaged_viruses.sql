-- A camouflaged virus is a trap. Close any BigBlackMarket listing
-- and return the virus to the seller. Listing does not escrow money,
-- so this migration does not move money.

UPDATE viruses
SET status = 'camouflaged',
    listing_price = NULL,
    listing_expires_at = NULL,
    updated_at = now()
WHERE status IN ('listed_amarket', 'listed_market')
  AND camouflaged_at IS NOT NULL;
