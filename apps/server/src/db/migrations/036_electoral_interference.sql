-- Electoral Interference nation hack type.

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
    'sabotage',
    'block_services',
    'electoral_interference'
  ));
