-- Store installs + ServerHub backup snapshots (alpha slice)

CREATE TABLE IF NOT EXISTS installed_apps (
  account_id   UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  app_id       TEXT NOT NULL,
  installed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_price   INT NOT NULL DEFAULT 0 CHECK (paid_price >= 0),
  PRIMARY KEY (account_id, app_id)
);

CREATE INDEX IF NOT EXISTS installed_apps_account_idx
  ON installed_apps (account_id);

CREATE TABLE IF NOT EXISTS data_backups (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id            UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  memory_used_snapshot  INT NOT NULL CHECK (memory_used_snapshot >= 0),
  paid_price            INT NOT NULL CHECK (paid_price >= 0),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS data_backups_account_created_idx
  ON data_backups (account_id, created_at DESC);

ALTER TABLE player_state
  ADD COLUMN IF NOT EXISTS last_backup_at TIMESTAMPTZ;

-- Preinstall UserFaces for every existing account
INSERT INTO installed_apps (account_id, app_id, paid_price)
SELECT account_id, 'userfaces', 0
FROM player_state
ON CONFLICT DO NOTHING;
