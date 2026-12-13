-- One-time admin-issued invite codes for new registration.
-- Codes are stored hashed (sha256 hex). Plaintext is shown only at creation.
-- Existing accounts are unchanged and keep logging in without a code.

CREATE TABLE IF NOT EXISTS invite_codes (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code_hash              TEXT NOT NULL UNIQUE,
  code_prefix            TEXT NOT NULL,
  created_by_account_id  UUID REFERENCES accounts(id) ON DELETE SET NULL,
  created_by_label       TEXT NOT NULL DEFAULT 'cli',
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at             TIMESTAMPTZ,
  used_at                TIMESTAMPTZ,
  used_by_account_id     UUID REFERENCES accounts(id) ON DELETE SET NULL,
  CONSTRAINT invite_codes_prefix_len CHECK (
    char_length(code_prefix) BETWEEN 4 AND 16
  ),
  CONSTRAINT invite_codes_hash_len CHECK (char_length(code_hash) = 64),
  CONSTRAINT invite_codes_used_consistent CHECK (
    (used_at IS NULL AND used_by_account_id IS NULL)
    OR used_at IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS invite_codes_created_idx
  ON invite_codes (created_at DESC);

CREATE INDEX IF NOT EXISTS invite_codes_unused_idx
  ON invite_codes (created_at DESC)
  WHERE used_at IS NULL AND revoked_at IS NULL;
