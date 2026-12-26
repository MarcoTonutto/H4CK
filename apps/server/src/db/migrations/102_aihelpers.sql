-- AIHelpers: fixed-target helper agents, separate from DataCrawlers.

CREATE TABLE IF NOT EXISTS ai_helpers (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id          UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  slot_index          INT NOT NULL
    CHECK (slot_index >= 1 AND slot_index <= 10),
  status              TEXT NOT NULL DEFAULT 'idle'
    CHECK (status IN ('idle', 'active')),
  hack_type           TEXT
    CHECK (
      hack_type IS NULL
      OR hack_type IN (
        'steal_data',
        'scam',
        'spy',
        'sabotage',
        'counter_hack',
        'disinfo',
        'block_services',
        'electoral_interference'
      )
    ),
  target_kind         TEXT
    CHECK (
      target_kind IS NULL
      OR target_kind IN ('npc', 'player', 'company', 'state')
    ),
  target_id           TEXT,
  target_label        TEXT,
  packet_qty          INT
    CHECK (packet_qty IS NULL OR packet_qty >= 1),
  disinfo_sector_id   TEXT,
  disinfo_direction   TEXT
    CHECK (
      disinfo_direction IS NULL
      OR disinfo_direction IN ('up', 'down')
    ),
  duration_days       INT
    CHECK (
      duration_days IS NULL
      OR (duration_days >= 1 AND duration_days <= 30)
    ),
  prepaid_cost        BIGINT
    CHECK (prepaid_cost IS NULL OR prepaid_cost >= 0),
  run_started_at      TIMESTAMPTZ,
  run_ends_at         TIMESTAMPTZ,
  next_attack_at      TIMESTAMPTZ,
  last_skip_reason    TEXT,
  stop_reason         TEXT,
  data_yield_level    INT NOT NULL DEFAULT 1
    CHECK (data_yield_level >= 1 AND data_yield_level <= 20),
  pause_level         INT NOT NULL DEFAULT 0
    CHECK (pause_level >= 0 AND pause_level <= 6),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (account_id, slot_index)
);

CREATE INDEX IF NOT EXISTS ai_helpers_account_idx
  ON ai_helpers (account_id, slot_index);

CREATE INDEX IF NOT EXISTS ai_helpers_active_ends_idx
  ON ai_helpers (run_ends_at)
  WHERE status = 'active';

ALTER TABLE hack_jobs
  ADD COLUMN IF NOT EXISTS helper_id UUID REFERENCES ai_helpers(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS hack_jobs_one_per_helper_running_uidx
  ON hack_jobs (helper_id)
  WHERE status = 'running' AND helper_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS hack_jobs_helper_idx
  ON hack_jobs (helper_id)
  WHERE helper_id IS NOT NULL;

DROP INDEX IF EXISTS hack_jobs_manual_running_idx;
CREATE INDEX IF NOT EXISTS hack_jobs_manual_running_idx
  ON hack_jobs (attacker_id)
  WHERE status = 'running' AND agent_id IS NULL AND helper_id IS NULL;
