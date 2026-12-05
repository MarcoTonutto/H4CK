-- Add BigBlackMarket onboarding step between Steal and Scam.
-- Existing installs stay installed; no wallet rewrite (credits are keyed messages).

ALTER TABLE gambero_onboarding
  DROP CONSTRAINT IF EXISTS gambero_onboarding_step_check;

ALTER TABLE gambero_onboarding
  ADD CONSTRAINT gambero_onboarding_step_check
  CHECK (step IN (
    'work', 'server', 'hack_app', 'steal', 'market', 'scam', 'mission',
    'backup', 'police', 'done'
  ));
