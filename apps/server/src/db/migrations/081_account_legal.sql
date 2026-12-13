-- Registration stores the time and the text versions the player accepted.
-- A first-run alpha note can be dismissed once per account.

ALTER TABLE accounts
  ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS terms_version TEXT,
  ADD COLUMN IF NOT EXISTS privacy_version TEXT,
  ADD COLUMN IF NOT EXISTS alpha_welcome_dismissed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS anonymized_at TIMESTAMPTZ;

-- Closed accounts drop the email. A partial unique index still stops duplicates.
ALTER TABLE accounts ALTER COLUMN email DROP NOT NULL;
ALTER TABLE accounts DROP CONSTRAINT IF EXISTS accounts_email_key;
CREATE UNIQUE INDEX IF NOT EXISTS accounts_email_uidx
  ON accounts (email)
  WHERE email IS NOT NULL;

CREATE INDEX IF NOT EXISTS accounts_anonymized_at_idx
  ON accounts (anonymized_at)
  WHERE anonymized_at IS NOT NULL;

ALTER TABLE accounts
  DROP CONSTRAINT IF EXISTS accounts_terms_acceptance_pair;

ALTER TABLE accounts
  ADD CONSTRAINT accounts_terms_acceptance_pair CHECK (
    (
      terms_accepted_at IS NULL
      AND terms_version IS NULL
      AND privacy_version IS NULL
    )
    OR (
      terms_accepted_at IS NOT NULL
      AND terms_version IS NOT NULL
      AND privacy_version IS NOT NULL
      AND char_length(terms_version) BETWEEN 1 AND 32
      AND char_length(privacy_version) BETWEEN 1 AND 32
    )
  );
