-- Widen daily_salary to BIGINT so the only ceiling is the technical
-- Number.MAX_SAFE_INTEGER stop (no design per-person max). Existing rows stay
-- valid: values were already non-negative INT.

ALTER TABLE company_employees
  ALTER COLUMN daily_salary TYPE BIGINT;
