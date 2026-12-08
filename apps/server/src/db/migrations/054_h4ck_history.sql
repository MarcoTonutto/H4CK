-- H4CK History: persist money charged at job start; index settled jobs
-- for per-player history (newest completed first). Existing rows stay 0
-- (free types and paid jobs started before this migration).

ALTER TABLE hack_jobs
  ADD COLUMN IF NOT EXISTS money_cost INT NOT NULL DEFAULT 0
    CHECK (money_cost >= 0);

CREATE INDEX IF NOT EXISTS hack_jobs_attacker_history_idx
  ON hack_jobs (attacker_id, completed_at DESC)
  WHERE status <> 'running' AND completed_at IS NOT NULL;
