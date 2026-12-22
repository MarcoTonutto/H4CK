-- At most one active Counter-hack shield per subject.
-- Extra stacked rows from the previous multi-source rule are cancelled.
-- The remaining row is the one that expires last, so a currently protected
-- target keeps protection until that longer shield would have ended.

UPDATE temporary_effects
SET status = 'expired',
    ended_at = COALESCE(ended_at, now())
WHERE status = 'active'
  AND expires_at <= now();

WITH ranked AS (
  SELECT id,
         ROW_NUMBER() OVER (
           PARTITION BY subject_kind, subject_id
           ORDER BY expires_at DESC, created_at ASC
         ) AS rn
  FROM temporary_effects
  WHERE status = 'active'
    AND effect_type = 'counter_hack'
    AND expires_at > now()
)
UPDATE temporary_effects t
SET status = 'cancelled',
    ended_at = COALESCE(t.ended_at, now())
FROM ranked r
WHERE t.id = r.id
  AND r.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS temporary_effects_one_active_counter_hack_idx
  ON temporary_effects (subject_kind, subject_id)
  WHERE status = 'active' AND effect_type = 'counter_hack';
