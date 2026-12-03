-- B.I.T.C.H. (Ban Invasive Trackers & Clear History): settings + daily holder snapshots.

CREATE TABLE IF NOT EXISTS bitch_settings (
  account_id                    UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  scan_enabled                  BOOLEAN NOT NULL DEFAULT TRUE,
  continuous_delete_enabled     BOOLEAN NOT NULL DEFAULT FALSE,
  continuous_delete_on_at       TIMESTAMPTZ,
  last_billed_at                TIMESTAMPTZ,
  last_delete_tick_at           TIMESTAMPTZ,
  last_digest_at                TIMESTAMPTZ,
  last_digest_people            INT NOT NULL DEFAULT 0
    CHECK (last_digest_people >= 0),
  created_at                    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS bitch_holder_snapshots (
  account_id   UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  day_utc      DATE NOT NULL,
  people       INT NOT NULL DEFAULT 0 CHECK (people >= 0),
  companies    INT NOT NULL DEFAULT 0 CHECK (companies >= 0),
  nations      INT NOT NULL DEFAULT 0 CHECK (nations >= 0),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, day_utc)
);

CREATE INDEX IF NOT EXISTS bitch_settings_delete_on_idx
  ON bitch_settings (continuous_delete_enabled, continuous_delete_on_at)
  WHERE continuous_delete_enabled = TRUE;

CREATE INDEX IF NOT EXISTS bitch_settings_scan_on_idx
  ON bitch_settings (scan_enabled)
  WHERE scan_enabled = TRUE;

-- Foreign copies of player data: look up holders quickly
CREATE INDEX IF NOT EXISTS data_packets_subject_player_idx
  ON data_packets (subject_id, owner_account_id)
  WHERE subject_kind = 'player' AND still_occupies_memory = TRUE;
