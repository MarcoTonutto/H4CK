-- Production sabotage hack type + founder / midnight income notifications.

ALTER TABLE hack_jobs
  DROP CONSTRAINT IF EXISTS hack_jobs_hack_type_check;

ALTER TABLE hack_jobs
  ADD CONSTRAINT hack_jobs_hack_type_check
  CHECK (hack_type IN (
    'steal_data',
    'scam',
    'disinfo',
    'spy',
    'hidden_port',
    'sabotage'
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
    'hidden_port_probe',
    'company_sabotage',
    'company_income_reduced'
  ));
