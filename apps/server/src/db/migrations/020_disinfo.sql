-- Disinformation MVP: nation product preferences + hack_jobs / AI Agents fields.

CREATE TABLE IF NOT EXISTS nation_sector_prefs (
  nation_id     TEXT NOT NULL,
  sector_id     TEXT NOT NULL,
  preference    REAL NOT NULL
    CHECK (preference >= 0 AND preference <= 100),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (nation_id, sector_id)
);

CREATE INDEX IF NOT EXISTS nation_sector_prefs_sector_idx
  ON nation_sector_prefs (sector_id);

-- Extend hack_jobs for disinfo (sector + direction).
ALTER TABLE hack_jobs
  DROP CONSTRAINT IF EXISTS hack_jobs_hack_type_check;

ALTER TABLE hack_jobs
  ADD CONSTRAINT hack_jobs_hack_type_check
  CHECK (hack_type IN ('steal_data', 'scam', 'disinfo'));

ALTER TABLE hack_jobs
  ADD COLUMN IF NOT EXISTS disinfo_sector_id TEXT;

ALTER TABLE hack_jobs
  ADD COLUMN IF NOT EXISTS disinfo_direction TEXT
    CHECK (
      disinfo_direction IS NULL
      OR disinfo_direction IN ('up', 'down')
    );

-- AI Agents: disinfo action + fixed nation/product/direction target.
ALTER TABLE ai_agents
  DROP CONSTRAINT IF EXISTS ai_agents_action_check;

ALTER TABLE ai_agents
  ADD CONSTRAINT ai_agents_action_check
  CHECK (action IS NULL OR action IN ('steal', 'scam', 'disinfo'));

ALTER TABLE ai_agents
  ADD COLUMN IF NOT EXISTS disinfo_nation_id TEXT;

ALTER TABLE ai_agents
  ADD COLUMN IF NOT EXISTS disinfo_sector_id TEXT;

ALTER TABLE ai_agents
  ADD COLUMN IF NOT EXISTS disinfo_direction TEXT
    CHECK (
      disinfo_direction IS NULL
      OR disinfo_direction IN ('up', 'down')
    );
