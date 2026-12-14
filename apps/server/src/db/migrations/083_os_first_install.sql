-- First-run OS setup: mark when account creation finished with UserFaces ready.
-- Existing accounts (live world) are stamped so they never see the setup again.

ALTER TABLE accounts
  ADD COLUMN IF NOT EXISTS os_first_install_completed_at TIMESTAMPTZ;

-- Idempotent backfill: anyone already in the database has finished setup.
UPDATE accounts
SET os_first_install_completed_at = COALESCE(os_first_install_completed_at, created_at, now())
WHERE os_first_install_completed_at IS NULL;
