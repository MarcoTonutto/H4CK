-- Gambero onboarding: system NPC account + progress persistence + early targets

-- Stable system account (never used for interactive login)
INSERT INTO accounts (id, email, password_hash)
VALUES (
  'a0000000-0000-4000-8000-000000000001',
  'gambero@system.h4ck.local',
  -- Unusable hash (secret discarded). Login is refused in application code.
  '$2a$10$H0v2N8nyVoEF06wYJxbYFewDC1gJ.mvrf0Ha2F08VWSrx4DCdAWqu'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO player_state (account_id)
VALUES ('a0000000-0000-4000-8000-000000000001')
ON CONFLICT DO NOTHING;

INSERT INTO userfaces_profiles (account_id, nick, nick_lower, bio)
VALUES (
  'a0000000-0000-4000-8000-000000000001',
  'Gambero',
  'gambero',
  'Don’t ask. Or do. I won’t answer.'
)
ON CONFLICT (account_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS gambero_onboarding (
  account_id          UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  step                TEXT NOT NULL DEFAULT 'work'
    CHECK (step IN (
      'work', 'hack_app', 'steal', 'scam', 'mission',
      'server', 'backup', 'police', 'done'
    )),
  messages_sent       JSONB NOT NULL DEFAULT '[]'::jsonb,
  mission_target_id   TEXT,
  started_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at        TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS gambero_onboarding_step_idx
  ON gambero_onboarding (step)
  WHERE completed_at IS NULL;

-- Early onboarding / daily placeholder companies (EN labels)
INSERT INTO world_targets (id, kind, label, difficulty, data_stock, money, security)
VALUES
  ('company-civicnet-domo', 'company', 'CivicNet Domo', 0.12, 4, 1500, 0.08),
  ('company-heliora-ethica', 'company', 'Heliora Ethica Labs', 0.22, 7, 4200, 0.18),
  ('company-coralreach', 'company', 'Coralreach Fisheries', 0.18, 5, 2800, 0.12)
ON CONFLICT (id) DO NOTHING;
