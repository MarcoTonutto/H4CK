-- DataCrawlers: each owned agent becomes a crawler at Data Yield level 1.
-- No refund. An active run that is not easy Steal keeps the job already
-- started; after that job the run continues as easy Steal at the crawler level.

ALTER TABLE ai_agents
  ADD COLUMN IF NOT EXISTS data_yield_level INT NOT NULL DEFAULT 1;

UPDATE ai_agents
SET data_yield_level = 1;

ALTER TABLE ai_agents
  DROP CONSTRAINT IF EXISTS ai_agents_data_yield_level_check;

ALTER TABLE ai_agents
  ADD CONSTRAINT ai_agents_data_yield_level_check
  CHECK (data_yield_level >= 1 AND data_yield_level <= 20);

UPDATE ai_agents
SET action = 'steal',
    risk_band = 'easy',
    pending_scam_target_kind = NULL,
    pending_scam_target_id = NULL,
    pending_scam_target_label = NULL,
    disinfo_nation_id = NULL,
    disinfo_sector_id = NULL,
    disinfo_direction = NULL
WHERE status = 'active';
