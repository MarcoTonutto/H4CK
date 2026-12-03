-- H4CK slice: persistent data packets, hack jobs, NPC seed targets.
-- Data copies have no TTL. Scam payout scales with packets held on the target
-- and consumes up to 100 usable packets on success (see computeScamTake).

CREATE TABLE IF NOT EXISTS world_targets (
  id              TEXT PRIMARY KEY,
  kind            TEXT NOT NULL CHECK (kind IN ('npc', 'company', 'state')),
  label           TEXT NOT NULL,
  difficulty      REAL NOT NULL DEFAULT 0.3
    CHECK (difficulty >= 0 AND difficulty <= 1),
  -- Soft "stock" players copy from on Steal data (victim stock never decreases)
  data_stock      INT NOT NULL DEFAULT 5 CHECK (data_stock > 0),
  -- Wallet for Scam (NPC/company/state placeholders)
  money           BIGINT NOT NULL DEFAULT 2000 CHECK (money >= 0),
  security        REAL NOT NULL DEFAULT 0.2
    CHECK (security >= 0 AND security <= 1),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS data_packets (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_account_id        UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  subject_kind            TEXT NOT NULL
    CHECK (subject_kind IN ('npc', 'player', 'company', 'state')),
  subject_id              TEXT NOT NULL,
  subject_label           TEXT NOT NULL,
  qty                     INT NOT NULL CHECK (qty > 0),
  source                  TEXT NOT NULL
    CHECK (source IN ('steal', 'buy', 'mission', 'seed')),
  usable_for_scam_sale    BOOLEAN NOT NULL DEFAULT TRUE,
  still_occupies_memory   BOOLEAN NOT NULL DEFAULT TRUE,
  backed_up               BOOLEAN NOT NULL DEFAULT FALSE,
  obtained_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Reserved for Gambero mission linkage (nullable; next slice)
  mission_id              TEXT
);

CREATE INDEX IF NOT EXISTS data_packets_owner_idx
  ON data_packets (owner_account_id, obtained_at DESC);

CREATE INDEX IF NOT EXISTS data_packets_owner_subject_idx
  ON data_packets (owner_account_id, subject_kind, subject_id);

CREATE TABLE IF NOT EXISTS hack_jobs (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attacker_id        UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  hack_type          TEXT NOT NULL CHECK (hack_type IN ('steal_data', 'scam')),
  target_kind        TEXT NOT NULL
    CHECK (target_kind IN ('npc', 'player', 'company', 'state')),
  target_id          TEXT NOT NULL,
  target_label       TEXT NOT NULL,
  status             TEXT NOT NULL DEFAULT 'running'
    CHECK (status IN ('running', 'succeeded', 'failed', 'cancelled_by_police')),
  packet_id          UUID REFERENCES data_packets(id) ON DELETE SET NULL,
  started_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at            TIMESTAMPTZ NOT NULL,
  completed_at       TIMESTAMPTZ,
  success_chance     REAL NOT NULL DEFAULT 0.7
    CHECK (success_chance >= 0 AND success_chance <= 1),
  result_json        JSONB,
  -- Optional Gambero mission hook (filled by later slice)
  mission_id         TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS hack_jobs_one_running_uidx
  ON hack_jobs (attacker_id)
  WHERE status = 'running';

CREATE INDEX IF NOT EXISTS hack_jobs_ends_at_running_idx
  ON hack_jobs (ends_at)
  WHERE status = 'running';

-- Seed placeholder NPC / company / state targets (EN labels)
INSERT INTO world_targets (id, kind, label, difficulty, data_stock, money, security)
VALUES
  ('npc-cafe-wifi', 'npc', 'CafeWiFi_NPC', 0.15, 5, 1200, 0.1),
  ('npc-corner-pos', 'npc', 'CornerShop_POS', 0.25, 8, 3500, 0.2),
  ('npc-delivery-bot', 'npc', 'DeliveryBot_NPC', 0.2, 6, 1800, 0.15),
  ('npc-office-print', 'npc', 'OfficePrinter_NPC', 0.3, 10, 5000, 0.25),
  ('company-softpay', 'company', 'SoftPay Inc.', 0.45, 15, 25000, 0.4),
  ('company-quickloan', 'company', 'QuickLoan Co.', 0.5, 18, 40000, 0.45),
  ('state-portalia', 'state', 'Portalia (placeholder)', 0.55, 20, 80000, 0.5),
  ('state-nordwick', 'state', 'Nordwick (placeholder)', 0.6, 22, 95000, 0.55)
ON CONFLICT (id) DO NOTHING;
