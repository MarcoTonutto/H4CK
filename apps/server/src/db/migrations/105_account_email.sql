-- Legacy accounts remain distinguishable until the transition for existing
-- players is decided. Internal accounts (bots and Gambero) are created by the server.
ALTER TABLE accounts
  ADD COLUMN IF NOT EXISTS email_confirmation_state TEXT NOT NULL DEFAULT 'internal'
    CHECK (email_confirmation_state IN ('internal', 'legacy', 'pending', 'confirmed')),
  ADD COLUMN IF NOT EXISTS email_confirmed_at TIMESTAMPTZ;

UPDATE accounts
SET email_confirmation_state = 'legacy'
WHERE is_npc = FALSE AND is_bot = FALSE AND anonymized_at IS NULL;

CREATE TABLE IF NOT EXISTS account_email_tokens (
  token_hash  TEXT PRIMARY KEY,
  account_id  UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  purpose     TEXT NOT NULL CHECK (purpose IN ('email_confirmation', 'password_reset')),
  email       TEXT NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS account_email_tokens_account_idx
  ON account_email_tokens (account_id, purpose);
