-- Remove employee daily salary upper bound (boss may set any non-negative integer).

ALTER TABLE company_employees
  DROP CONSTRAINT IF EXISTS company_employees_daily_salary_check;

ALTER TABLE company_employees
  ADD CONSTRAINT company_employees_daily_salary_check
  CHECK (daily_salary >= 0);
