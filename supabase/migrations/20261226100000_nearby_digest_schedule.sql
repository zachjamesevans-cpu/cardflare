-- The daily nearby digest's hourly run, scheduled in Supabase (2026-12-26).
--
-- The digest (src/app/api/cron/nearby-digest/route.ts) runs every hour
-- and sends to whoever's local clock is in the 18:00 hour. Vercel's
-- Hobby plan runs a cron at most once a day, so the hour comes from
-- here instead: pg_cron calls the route on the hour with pg_net.
--
-- The route is guarded by CRON_SECRET. Its value is NOT written here:
-- it lives in Supabase Vault under the name 'cron_secret' (add it once,
-- in Project Settings > Vault, with the same value as CRON_SECRET in
-- Vercel), and the call reads it at run time.
--
-- To roll back:
--   select cron.unschedule('nearby-digest-hourly');
--
-- Safe to run twice: an earlier schedule of the same name is replaced.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule(jobid) from cron.job where jobname = 'nearby-digest-hourly';

select cron.schedule(
  'nearby-digest-hourly',
  '0 * * * *',
  $$
  select net.http_get(
    url := 'https://www.cardflare.gg/api/cron/nearby-digest',
    headers := jsonb_build_object(
      'Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret' limit 1)
    ),
    timeout_milliseconds := 60000
  );
  $$
);

-- Read back: the job, and whether the secret is in place.
select jobname, schedule, active from cron.job where jobname = 'nearby-digest-hourly';
select exists (select 1 from vault.decrypted_secrets where name = 'cron_secret') as secret_in_vault;
