-- F.I.G.A. anti-bot: one-time run token, client IP for start caps,
-- and a review log for flagged scores (scores are never deleted).

ALTER TABLE figa_runs
  ADD COLUMN IF NOT EXISTS run_token TEXT,
  ADD COLUMN IF NOT EXISTS client_ip TEXT NOT NULL DEFAULT 'unknown';

UPDATE figa_runs
SET run_token = replace(gen_random_uuid()::text, '-', '')
WHERE run_token IS NULL;

ALTER TABLE figa_runs
  ALTER COLUMN run_token SET NOT NULL;

CREATE INDEX IF NOT EXISTS figa_runs_open_account_idx
  ON figa_runs (account_id)
  WHERE consumed_at IS NULL;

CREATE INDEX IF NOT EXISTS figa_runs_ip_created_idx
  ON figa_runs (client_ip, created_at DESC);

CREATE INDEX IF NOT EXISTS figa_runs_expires_idx
  ON figa_runs (expires_at);

CREATE TABLE IF NOT EXISTS figa_audit_log (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id        UUID NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  run_id            UUID REFERENCES figa_runs (id) ON DELETE SET NULL,
  kind              TEXT NOT NULL
    CHECK (kind IN ('suspect_timing', 'impossible_timing', 'replay_timeout')),
  score             TEXT NOT NULL DEFAULT '0',
  levels_cleared    INTEGER NOT NULL DEFAULT 0 CHECK (levels_cleared >= 0),
  elapsed_ms        INTEGER NOT NULL DEFAULT 0 CHECK (elapsed_ms >= 0),
  ticks_simulated   INTEGER NOT NULL DEFAULT 0 CHECK (ticks_simulated >= 0),
  detail            JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS figa_audit_log_account_idx
  ON figa_audit_log (account_id, created_at DESC);

CREATE INDEX IF NOT EXISTS figa_audit_log_created_idx
  ON figa_audit_log (created_at DESC);
