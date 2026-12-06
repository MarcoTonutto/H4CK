-- Per-player home screen order (apps + widgets).
ALTER TABLE player_state
  ADD COLUMN IF NOT EXISTS home_layout JSONB;
