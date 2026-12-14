-- Gambero tutorial revise (2026-12-14):
-- * Daily offers retired in application code (table gambero_daily_jobs kept;
--   historical rows and ledger kinds untouched; no world reset).
-- * Tutorial Store apps (workworkwork, serverhub, h4ck, bigblackmarket) unlock
--   from onboarding step in application code (free Get; no new columns).
-- * Catch-up / anti-limbo (first server top-up, market nudge) runs in
--   ensureOnboardingStarted; idempotent; no clawback of prior gifts.
-- This migration is intentionally a no-op marker so deploy tracks the cut.

SELECT 1;
