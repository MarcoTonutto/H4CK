-- Index for per-agent objective history (completed hack_jobs, newest first).

CREATE INDEX IF NOT EXISTS hack_jobs_agent_history_idx
  ON hack_jobs (agent_id, completed_at DESC)
  WHERE agent_id IS NOT NULL AND status <> 'running';
