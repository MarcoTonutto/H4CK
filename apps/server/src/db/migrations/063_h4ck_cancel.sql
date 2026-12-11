-- Player cancel of a running H4CK job (full refund of start costs; no heat).
ALTER TABLE hack_jobs
  DROP CONSTRAINT IF EXISTS hack_jobs_status_check;

ALTER TABLE hack_jobs
  ADD CONSTRAINT hack_jobs_status_check
  CHECK (status IN (
    'running',
    'succeeded',
    'failed',
    'cancelled_by_police',
    'cancelled'
  ));
