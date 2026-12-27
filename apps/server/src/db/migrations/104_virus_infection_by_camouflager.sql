-- A victim can have one active virus of each type from each player who camouflaged it.
LOCK TABLE virus_infections IN SHARE ROW EXCLUSIVE MODE;

-- Keep the first active infection and close later duplicates, preserving their history.
WITH ranked AS (
  SELECT id,
         ROW_NUMBER() OVER (
           PARTITION BY victim_account_id, infector_account_id, virus_type
           ORDER BY infected_at ASC, id ASC
         ) AS position
  FROM virus_infections
  WHERE active = TRUE
)
UPDATE virus_infections v
SET active = FALSE, removed_at = now()
FROM ranked r
WHERE v.id = r.id AND r.position > 1;

DROP INDEX IF EXISTS virus_infections_one_per_creator_type_uidx;

CREATE UNIQUE INDEX IF NOT EXISTS virus_infections_one_per_infector_type_uidx
  ON virus_infections (victim_account_id, infector_account_id, virus_type)
  WHERE active = TRUE;

-- Return infected cards whose listings expired before this migration.
UPDATE infected_card_groups g
SET listing_id = NULL
WHERE g.listing_id IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM amarket_card_listings l
    WHERE l.id = g.listing_id AND l.status IN ('expired', 'cancelled')
  );

-- Keep the infection of data when the same mail also carries an infected card.
ALTER TABLE mail_messages
  ADD COLUMN IF NOT EXISTS additional_infection JSONB;
