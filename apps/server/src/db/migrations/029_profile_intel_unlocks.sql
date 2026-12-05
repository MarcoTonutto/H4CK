-- Spy-hack unlock scaffold: observer ↔ target pairs for hidden profile intel.
-- Duration / cost intentionally unset until design lock (Marco).

CREATE TABLE IF NOT EXISTS profile_intel_unlocks (
  observer_account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  target_kind         TEXT NOT NULL,
  target_id           TEXT NOT NULL,
  unlocked_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (observer_account_id, target_kind, target_id),
  CONSTRAINT profile_intel_unlocks_kind_chk CHECK (
    target_kind IN ('player', 'npc')
  )
);

CREATE INDEX IF NOT EXISTS profile_intel_unlocks_target_idx
  ON profile_intel_unlocks (target_kind, target_id);
