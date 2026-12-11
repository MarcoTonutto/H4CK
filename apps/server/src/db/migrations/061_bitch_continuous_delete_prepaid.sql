-- B.I.T.C.H. continuous delete: prepaid duration sessions + permanent upgrades.
-- Removes change-all (feature retired). Migrates active sessions without drop.

ALTER TABLE bitch_settings
  ADD COLUMN IF NOT EXISTS continuous_delete_duration_hours INT
    CHECK (
      continuous_delete_duration_hours IS NULL
      OR (
        continuous_delete_duration_hours >= 1
        AND continuous_delete_duration_hours <= 168
      )
    ),
  ADD COLUMN IF NOT EXISTS continuous_delete_ends_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS continuous_delete_prepaid_cost BIGINT
    CHECK (
      continuous_delete_prepaid_cost IS NULL
      OR continuous_delete_prepaid_cost >= 0
    ),
  ADD COLUMN IF NOT EXISTS continuous_delete_upgrade_level INT NOT NULL DEFAULT 0
    CHECK (continuous_delete_upgrade_level >= 0),
  ADD COLUMN IF NOT EXISTS continuous_delete_session_upgrade_level INT
    CHECK (
      continuous_delete_session_upgrade_level IS NULL
      OR continuous_delete_session_upgrade_level >= 0
    );

-- Convert sessions that were ON under the old daily billing model:
-- they already paid for a 24h window from last_billed_at (or on_at).
-- Remaining prepaid hours become the new duration; no extra charge.
-- Expired windows are turned off. Upgrade level starts at 0.
WITH converted AS (
  SELECT
    account_id,
    continuous_delete_on_at,
    COALESCE(last_billed_at, continuous_delete_on_at) AS anchor_at
  FROM bitch_settings
  WHERE continuous_delete_enabled = TRUE
    AND continuous_delete_on_at IS NOT NULL
)
UPDATE bitch_settings AS s
SET
  continuous_delete_ends_at = c.anchor_at + INTERVAL '24 hours',
  continuous_delete_duration_hours = GREATEST(
    1,
    LEAST(
      168,
      CEIL(
        EXTRACT(
          EPOCH FROM (c.anchor_at + INTERVAL '24 hours' - now())
        ) / 3600.0
      )::INT
    )
  ),
  continuous_delete_prepaid_cost = GREATEST(
    1,
    LEAST(
      168,
      CEIL(
        EXTRACT(
          EPOCH FROM (c.anchor_at + INTERVAL '24 hours' - now())
        ) / 3600.0
      )::INT
    )
  ) * 1000,
  continuous_delete_session_upgrade_level = 0,
  continuous_delete_upgrade_level = COALESCE(s.continuous_delete_upgrade_level, 0),
  updated_at = now()
FROM converted c
WHERE s.account_id = c.account_id
  AND c.anchor_at + INTERVAL '24 hours' > now();

-- Sessions whose old 24h prepaid window already ended: turn off cleanly.
UPDATE bitch_settings
SET
  continuous_delete_enabled = FALSE,
  continuous_delete_on_at = NULL,
  continuous_delete_ends_at = NULL,
  continuous_delete_duration_hours = NULL,
  continuous_delete_prepaid_cost = NULL,
  continuous_delete_session_upgrade_level = NULL,
  last_billed_at = NULL,
  last_delete_tick_at = NULL,
  updated_at = now()
WHERE continuous_delete_enabled = TRUE
  AND (
    continuous_delete_on_at IS NULL
    OR COALESCE(last_billed_at, continuous_delete_on_at) + INTERVAL '24 hours'
      <= now()
  )
  AND continuous_delete_ends_at IS NULL;

CREATE INDEX IF NOT EXISTS bitch_settings_delete_ends_idx
  ON bitch_settings (continuous_delete_enabled, continuous_delete_ends_at)
  WHERE continuous_delete_enabled = TRUE;
