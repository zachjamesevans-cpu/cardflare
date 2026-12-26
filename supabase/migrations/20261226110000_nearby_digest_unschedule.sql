-- The daily nearby digest runs from Vercel again (2026-12-26).
--
-- The project moved to Vercel Pro, whose crons can run hourly, so
-- vercel.json calls /api/cron/nearby-digest on the hour and the pg_cron
-- job from 20261226100000_nearby_digest_schedule.sql is removed, so the
-- digest is not asked for from two places. (The digest is once per
-- player per local day either way: a second call would send nothing.)
-- No Vault secret is needed for this route any more.
--
-- To roll back: run 20261226100000_nearby_digest_schedule.sql again.
--
-- Safe to run twice.

select cron.unschedule(jobid) from cron.job where jobname = 'nearby-digest-hourly';

-- Read back: nothing left by that name.
select count(*) as digest_jobs_left from cron.job where jobname = 'nearby-digest-hourly';
