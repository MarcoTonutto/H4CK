-- P2P company employment: one job per account + apply/hire queue.

-- Replace non-unique account index with unique (one company employment at a time).
DROP INDEX IF EXISTS company_employees_account_idx;

CREATE UNIQUE INDEX IF NOT EXISTS company_employees_account_uidx
  ON company_employees (account_id);

CREATE TABLE IF NOT EXISTS company_job_applications (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id           UUID NOT NULL REFERENCES player_companies(id) ON DELETE CASCADE,
  applicant_account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  status               TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'rejected', 'cancelled')),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One pending application per (company, applicant)
CREATE UNIQUE INDEX IF NOT EXISTS company_job_applications_pending_pair_uidx
  ON company_job_applications (company_id, applicant_account_id)
  WHERE status = 'pending';

-- Applicant may have only one pending application at a time
CREATE UNIQUE INDEX IF NOT EXISTS company_job_applications_pending_applicant_uidx
  ON company_job_applications (applicant_account_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS company_job_applications_company_pending_idx
  ON company_job_applications (company_id)
  WHERE status = 'pending';
