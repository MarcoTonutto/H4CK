-- Spy snapshots: store ServerHub upgrade levels (Disk/CPU/Bandwidth/Firewall)
-- instead of only a boolean has_server flag for UserFaces profile intel.

ALTER TABLE profile_intel_unlocks
  ADD COLUMN IF NOT EXISTS memory_level INT,
  ADD COLUMN IF NOT EXISTS power_level INT,
  ADD COLUMN IF NOT EXISTS speed_level INT,
  ADD COLUMN IF NOT EXISTS security_level INT;
