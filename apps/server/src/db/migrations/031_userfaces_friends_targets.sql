-- UserFaces one-way friends + private attack-target list (owner-only).
-- Friends follow mute/block: direct add, no request/accept.
-- Subjects are person profiles only (player account id or NPC world id).

CREATE TABLE IF NOT EXISTS userfaces_friends (
  account_id    UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  subject_kind  TEXT NOT NULL,
  subject_id    TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, subject_kind, subject_id),
  CONSTRAINT userfaces_friends_kind CHECK (subject_kind IN ('player', 'npc'))
);

CREATE INDEX IF NOT EXISTS userfaces_friends_account_idx
  ON userfaces_friends (account_id, created_at DESC);

CREATE TABLE IF NOT EXISTS userfaces_attack_targets (
  account_id    UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  subject_kind  TEXT NOT NULL,
  subject_id    TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, subject_kind, subject_id),
  CONSTRAINT userfaces_attack_targets_kind CHECK (subject_kind IN ('player', 'npc'))
);

CREATE INDEX IF NOT EXISTS userfaces_attack_targets_account_idx
  ON userfaces_attack_targets (account_id, created_at DESC);
