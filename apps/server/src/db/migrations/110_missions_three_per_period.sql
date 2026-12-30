-- Missions offers several jobs per day and per week.
-- A job already offered keeps its reward and becomes the first of its period.
ALTER TABLE player_missions
  ADD COLUMN IF NOT EXISTS slot INT NOT NULL DEFAULT 1 CHECK (slot >= 1);

ALTER TABLE player_missions
  DROP CONSTRAINT IF EXISTS player_missions_account_id_kind_period_key_key;

ALTER TABLE player_missions
  ADD CONSTRAINT player_missions_period_slot_key
  UNIQUE (account_id, kind, period_key, slot);

-- Secret jobs are retired. Finished ones and their rewards stay as history.
UPDATE player_missions
SET status = 'expired'
WHERE kind = 'secret'
  AND status = 'offered';

UPDATE player_mission_state
SET next_secret_on = NULL
WHERE next_secret_on IS NOT NULL;

-- One card pack per player and period, granted when every job is done.
CREATE TABLE IF NOT EXISTS player_mission_bonuses (
  account_id   UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  kind         TEXT NOT NULL CHECK (kind IN ('daily', 'weekly')),
  period_key   TEXT NOT NULL,
  pack         TEXT NOT NULL CHECK (pack IN ('standard', 'premium')),
  granted_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, kind, period_key)
);
