-- Generic temporary buffs/debuffs on attackable subjects (H4CK infrastructure).
-- effect_type values are validated in shared; payload_json is type-specific.
-- Active rows are status = 'active' AND expires_at > now(); expireDue marks past-due.

CREATE TABLE IF NOT EXISTS temporary_effects (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_kind        TEXT NOT NULL
    CHECK (subject_kind IN ('npc', 'player', 'company', 'state')),
  subject_id          TEXT NOT NULL,
  effect_type         TEXT NOT NULL,
  source_account_id   UUID REFERENCES accounts(id) ON DELETE SET NULL,
  source_job_id       UUID REFERENCES hack_jobs(id) ON DELETE SET NULL,
  payload_json        JSONB NOT NULL DEFAULT '{}'::jsonb,
  status              TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'expired', 'cancelled')),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at          TIMESTAMPTZ NOT NULL,
  ended_at            TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS temporary_effects_active_subject_idx
  ON temporary_effects (subject_kind, subject_id, effect_type)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS temporary_effects_active_expires_idx
  ON temporary_effects (expires_at)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS temporary_effects_source_idx
  ON temporary_effects (source_account_id, created_at DESC)
  WHERE source_account_id IS NOT NULL;
