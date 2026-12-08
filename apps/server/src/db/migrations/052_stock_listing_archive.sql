-- Keep Stock&Tonic listings + price/dividend history after company delete.
-- company_id becomes nullable (SET NULL); snapshot name/sector on the listing.

ALTER TABLE stock_listings
  ADD COLUMN IF NOT EXISTS company_name TEXT NOT NULL DEFAULT 'Company',
  ADD COLUMN IF NOT EXISTS sector_id TEXT NOT NULL DEFAULT '';

UPDATE stock_listings sl
SET company_name = pc.name,
    sector_id = pc.sector_id
FROM player_companies pc
WHERE pc.id = sl.company_id
  AND (sl.company_name = 'Company' OR sl.sector_id = '');

ALTER TABLE stock_listings
  ALTER COLUMN company_id DROP NOT NULL;

ALTER TABLE stock_listings
  DROP CONSTRAINT IF EXISTS stock_listings_company_id_fkey;

ALTER TABLE stock_listings
  ADD CONSTRAINT stock_listings_company_id_fkey
  FOREIGN KEY (company_id)
  REFERENCES player_companies(id)
  ON DELETE SET NULL;
