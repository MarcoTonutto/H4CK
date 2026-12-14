-- ServerHub Data Yield (steal qty for personal / AI Agents hacks).
ALTER TABLE player_state
  ADD COLUMN IF NOT EXISTS loot_level INT NOT NULL DEFAULT 0
    CHECK (loot_level >= 0 AND loot_level <= 20);

-- Spy snapshots: include Data Yield level with the other ServerHub axes.
ALTER TABLE profile_intel_unlocks
  ADD COLUMN IF NOT EXISTS loot_level INT;
