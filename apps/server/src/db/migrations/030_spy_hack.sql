-- Spy hack: unlock snapshots + hack_jobs type + future company/state kinds.

ALTER TABLE hack_jobs
  DROP CONSTRAINT IF EXISTS hack_jobs_hack_type_check;

ALTER TABLE hack_jobs
  ADD CONSTRAINT hack_jobs_hack_type_check
  CHECK (hack_type IN ('steal_data', 'scam', 'disinfo', 'spy'));

ALTER TABLE profile_intel_unlocks
  DROP CONSTRAINT IF EXISTS profile_intel_unlocks_kind_chk;

ALTER TABLE profile_intel_unlocks
  ADD CONSTRAINT profile_intel_unlocks_kind_chk
  CHECK (target_kind IN ('player', 'npc', 'company', 'state'));

ALTER TABLE profile_intel_unlocks
  ADD COLUMN IF NOT EXISTS money BIGINT,
  ADD COLUMN IF NOT EXISTS has_server BOOLEAN,
  ADD COLUMN IF NOT EXISTS agent_count INT,
  ADD COLUMN IF NOT EXISTS data_qty INT,
  ADD COLUMN IF NOT EXISTS snapped_at TIMESTAMPTZ;

ALTER TABLE os_notifications
  DROP CONSTRAINT IF EXISTS os_notifications_kind_check;

ALTER TABLE os_notifications
  ADD CONSTRAINT os_notifications_kind_check
  CHECK (kind IN (
    'hack_complete',
    'salary',
    'chat_message',
    'police_lock',
    'system',
    'spy_probe'
  ));
