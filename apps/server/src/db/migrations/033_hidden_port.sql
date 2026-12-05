-- Hidden Port hack type + fail-only probe notification for player targets.

ALTER TABLE hack_jobs
  DROP CONSTRAINT IF EXISTS hack_jobs_hack_type_check;

ALTER TABLE hack_jobs
  ADD CONSTRAINT hack_jobs_hack_type_check
  CHECK (hack_type IN (
    'steal_data',
    'scam',
    'disinfo',
    'spy',
    'hidden_port'
  ));

ALTER TABLE os_notifications
  DROP CONSTRAINT IF EXISTS os_notifications_kind_check;

ALTER TABLE os_notifications
  ADD CONSTRAINT os_notifications_kind_check
  CHECK (kind IN (
    'hack_complete',
    'salary',
    'chat_message',
    'police_lock',
    'system',
    'spy_probe',
    'hidden_port_probe'
  ));
