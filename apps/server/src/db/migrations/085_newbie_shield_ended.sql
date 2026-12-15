-- Newbie shield: once lost, stays lost (permanent flag).
-- Previously recomputed from live memory_used, so selling data could restore it.
ALTER TABLE player_state
  ADD COLUMN IF NOT EXISTS newbie_shield_ended BOOLEAN NOT NULL DEFAULT FALSE;

-- Backfill anyone who already met an exit condition at migration time.
UPDATE player_state ps
SET newbie_shield_ended = TRUE
FROM accounts a
WHERE ps.account_id = a.id
  AND ps.newbie_shield_ended = FALSE
  AND (
    ps.memory_used >= 50
    OR ps.power_level >= 2
    OR (
      (
        (timezone('UTC', now()))::date
        - (timezone('UTC', a.created_at))::date
      ) >= 14
    )
  );
