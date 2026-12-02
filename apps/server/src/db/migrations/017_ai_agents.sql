-- AI Agents MVP: owned bots + parallel hack jobs (1 manual + 1 per active agent).

CREATE TABLE IF NOT EXISTS ai_agents (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id                  UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  slot_index                  INT NOT NULL
    CHECK (slot_index >= 1 AND slot_index <= 10),
  status                      TEXT NOT NULL DEFAULT 'idle'
    CHECK (status IN ('idle', 'active')),
  action                      TEXT
    CHECK (action IS NULL OR action IN ('steal', 'scam')),
  risk_band                   TEXT
    CHECK (risk_band IS NULL OR risk_band IN ('easy', 'mid', 'hard')),
  duration_days               INT
    CHECK (duration_days IS NULL OR (duration_days >= 1 AND duration_days <= 30)),
  prepaid_cost                BIGINT
    CHECK (prepaid_cost IS NULL OR prepaid_cost >= 0),
  run_started_at              TIMESTAMPTZ,
  run_ends_at                 TIMESTAMPTZ,
  pending_scam_target_kind    TEXT
    CHECK (
      pending_scam_target_kind IS NULL
      OR pending_scam_target_kind IN ('npc', 'player', 'company', 'state')
    ),
  pending_scam_target_id      TEXT,
  pending_scam_target_label   TEXT,
  stop_reason                 TEXT,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (account_id, slot_index)
);

CREATE INDEX IF NOT EXISTS ai_agents_account_idx
  ON ai_agents (account_id, slot_index);

CREATE INDEX IF NOT EXISTS ai_agents_active_ends_idx
  ON ai_agents (run_ends_at)
  WHERE status = 'active';

ALTER TABLE hack_jobs
  ADD COLUMN IF NOT EXISTS agent_id UUID REFERENCES ai_agents(id) ON DELETE SET NULL;

ALTER TABLE hack_jobs
  ADD COLUMN IF NOT EXISTS heat_scale REAL NOT NULL DEFAULT 1.0
    CHECK (heat_scale > 0 AND heat_scale <= 1);

-- Replace single-running-job uniqueness with manual + per-agent slots.
DROP INDEX IF EXISTS hack_jobs_one_running_uidx;

CREATE UNIQUE INDEX IF NOT EXISTS hack_jobs_one_manual_running_uidx
  ON hack_jobs (attacker_id)
  WHERE status = 'running' AND agent_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS hack_jobs_one_per_agent_running_uidx
  ON hack_jobs (agent_id)
  WHERE status = 'running' AND agent_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS hack_jobs_agent_idx
  ON hack_jobs (agent_id)
  WHERE agent_id IS NOT NULL;
