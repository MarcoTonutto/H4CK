-- Tutorial sample-daily step after police tips; first Backup stays logic-only (free).

ALTER TABLE gambero_onboarding
  DROP CONSTRAINT IF EXISTS gambero_onboarding_step_check;

ALTER TABLE gambero_onboarding
  ADD CONSTRAINT gambero_onboarding_step_check
  CHECK (step IN (
    'work', 'server', 'hack_app', 'steal', 'market', 'scam', 'mission',
    'backup', 'police', 'final_mission', 'done'
  ));
