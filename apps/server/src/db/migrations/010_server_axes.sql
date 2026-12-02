-- ServerHub four axes: Memory / Power / Speed / Security levels
ALTER TABLE player_state
  ADD COLUMN IF NOT EXISTS memory_level INT NOT NULL DEFAULT 0
    CHECK (memory_level >= 0),
  ADD COLUMN IF NOT EXISTS power_level INT NOT NULL DEFAULT 0
    CHECK (power_level >= 0),
  ADD COLUMN IF NOT EXISTS speed_level INT NOT NULL DEFAULT 0
    CHECK (speed_level >= 0),
  ADD COLUMN IF NOT EXISTS security_level INT NOT NULL DEFAULT 0
    CHECK (security_level >= 0);

-- Existing first-server owners start at memory level 1 (cap already 1000).
UPDATE player_state
SET memory_level = 1
WHERE has_server = TRUE AND memory_level = 0;
