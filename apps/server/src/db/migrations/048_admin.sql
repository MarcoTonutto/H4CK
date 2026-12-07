-- Admin role, blocked accounts, and admin action audit log.
-- Admin is granted only via CLI (npm run admin:grant), never from a public page.
-- The Admin OS app is installed only for admins (never listed in the Store).

ALTER TABLE accounts
  ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE accounts
  ADD COLUMN IF NOT EXISTS blocked_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS accounts_is_admin_idx
  ON accounts (is_admin)
  WHERE is_admin = TRUE;

CREATE INDEX IF NOT EXISTS accounts_blocked_at_idx
  ON accounts (blocked_at)
  WHERE blocked_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS admin_audit_log (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_account_id   UUID REFERENCES accounts(id) ON DELETE SET NULL,
  actor_label        TEXT NOT NULL DEFAULT 'cli',
  action             TEXT NOT NULL,
  target_account_id  UUID REFERENCES accounts(id) ON DELETE SET NULL,
  target_nick        TEXT,
  detail             JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT admin_audit_log_action_nonempty CHECK (char_length(action) BETWEEN 1 AND 64)
);

CREATE INDEX IF NOT EXISTS admin_audit_log_created_idx
  ON admin_audit_log (created_at DESC);

CREATE INDEX IF NOT EXISTS admin_audit_log_actor_idx
  ON admin_audit_log (actor_account_id, created_at DESC);

CREATE INDEX IF NOT EXISTS admin_audit_log_target_idx
  ON admin_audit_log (target_account_id, created_at DESC);
