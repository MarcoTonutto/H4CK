-- Per-agent hack completion notifications. Default off for existing and new agents.
ALTER TABLE ai_agents
  ADD COLUMN IF NOT EXISTS notifications_enabled BOOLEAN NOT NULL DEFAULT false;
