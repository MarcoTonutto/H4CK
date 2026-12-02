-- Police / heat: tracking decay clock (lazy apply on read + fail bump)
ALTER TABLE player_state
  ADD COLUMN IF NOT EXISTS tracking_updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
