-- When MusicBrainz is busy, the worker queues the job again by itself and waits a few minutes.
-- A job that failed stays on Home, so it can be tried again, until the user hides it.
ALTER TABLE generation_jobs
  ADD COLUMN auto_retries integer NOT NULL DEFAULT 0,  -- times the worker queued it again by itself
  ADD COLUMN run_after    timestamptz,                    -- a job queued again waits until then
  ADD COLUMN dismissed_at timestamptz;                 -- hidden from Home