-- Scam / sabotage: reserve data at job start until settle.
-- Reserved rows stay on Disk but are not sellable, listable, bounty-fillable,
-- usable by other jobs, or confiscated by police until the job ends.

ALTER TABLE hack_jobs
  ADD COLUMN IF NOT EXISTS reserved_packet_qty INT NOT NULL DEFAULT 0
    CHECK (reserved_packet_qty >= 0);

ALTER TABLE data_packets
  ADD COLUMN IF NOT EXISTS reserved_by_job_id UUID
    REFERENCES hack_jobs(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS data_packets_reserved_job_idx
  ON data_packets (reserved_by_job_id)
  WHERE reserved_by_job_id IS NOT NULL;
