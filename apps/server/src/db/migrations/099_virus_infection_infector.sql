-- Scan findings name the player who camouflaged or delivered the trap.
-- Siphon loot still uses creator_account_id.

ALTER TABLE virus_infections
  ADD COLUMN IF NOT EXISTS infector_account_id UUID REFERENCES accounts(id) ON DELETE CASCADE;

UPDATE virus_infections
SET infector_account_id = creator_account_id
WHERE infector_account_id IS NULL;

ALTER TABLE virus_infections
  ALTER COLUMN infector_account_id SET NOT NULL;
