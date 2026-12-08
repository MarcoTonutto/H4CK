-- H4CK Parallel Threads: paid upgrades that raise concurrent manual hack slots.
-- Level 0 = 1 manual hack at a time; each level adds one more simultaneous manual job.
-- AI Agents are unaffected. Cost curve lives in packages/shared (base 5000 ×5 each).
-- Drop the old unique index that forced a single running manual job per attacker;
-- the server now enforces the Parallel Threads slot cap in application code.

ALTER TABLE player_state
  ADD COLUMN IF NOT EXISTS parallel_threads_level INT NOT NULL DEFAULT 0
    CHECK (parallel_threads_level >= 0);

DROP INDEX IF EXISTS hack_jobs_one_manual_running_uidx;

CREATE INDEX IF NOT EXISTS hack_jobs_manual_running_idx
  ON hack_jobs (attacker_id)
  WHERE status = 'running' AND agent_id IS NULL;
