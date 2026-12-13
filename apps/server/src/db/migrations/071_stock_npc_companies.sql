-- Stock&Tonic: allow seeded world (NPC) company listings alongside player companies.
-- Capital for NPC listings lives on the listing row (free cash + buyback reserve).

ALTER TABLE stock_listings
  ADD COLUMN IF NOT EXISTS listing_kind TEXT NOT NULL DEFAULT 'player',
  ADD COLUMN IF NOT EXISTS world_target_id TEXT,
  ADD COLUMN IF NOT EXISTS npc_free_cash BIGINT NOT NULL DEFAULT 0
    CHECK (npc_free_cash >= 0),
  ADD COLUMN IF NOT EXISTS npc_buyback_reserve BIGINT NOT NULL DEFAULT 0
    CHECK (npc_buyback_reserve >= 0);

ALTER TABLE stock_listings
  DROP CONSTRAINT IF EXISTS stock_listings_listing_kind_check;

ALTER TABLE stock_listings
  ADD CONSTRAINT stock_listings_listing_kind_check
  CHECK (listing_kind IN ('player', 'npc'));

ALTER TABLE stock_listings
  ALTER COLUMN founder_account_id DROP NOT NULL;

ALTER TABLE stock_listings
  DROP CONSTRAINT IF EXISTS stock_listings_world_target_id_fkey;

ALTER TABLE stock_listings
  ADD CONSTRAINT stock_listings_world_target_id_fkey
  FOREIGN KEY (world_target_id)
  REFERENCES world_targets(id)
  ON DELETE CASCADE;

-- NULL world_target_id (player listings) may repeat; non-null ids are unique.
CREATE UNIQUE INDEX IF NOT EXISTS stock_listings_world_target_id_uidx
  ON stock_listings (world_target_id);

ALTER TABLE stock_listings
  DROP CONSTRAINT IF EXISTS stock_listings_kind_shape_check;

ALTER TABLE stock_listings
  ADD CONSTRAINT stock_listings_kind_shape_check
  CHECK (
    (listing_kind = 'player' AND world_target_id IS NULL)
    OR
    (listing_kind = 'npc' AND world_target_id IS NOT NULL AND company_id IS NULL
      AND founder_account_id IS NULL)
  );
