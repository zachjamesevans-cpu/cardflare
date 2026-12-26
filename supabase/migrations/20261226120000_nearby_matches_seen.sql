-- Nearby matches (2026-12-26): when the player last opened the list,
-- so the people matched since show under New and the Nearby row says
-- "Matches · 3 new". Set by POST /api/v1/nearby/matches/seen and by
-- visiting /feed/wanted. See src/lib/nearby/matches.ts.
--
-- Until this has run (and for a player who never opened the list) the
-- code treats matches from the last 24 hours as New.
--
-- To roll back (nothing else depends on it):
--   begin;
--   alter table public.players drop column if exists nearby_matches_seen_at;
--   commit;

begin;

alter table public.players
  add column if not exists nearby_matches_seen_at timestamptz;

comment on column public.players.nearby_matches_seen_at is
  'When the player last opened Nearby matches. Matches newer than this are New; null means the last 24 hours.';

commit;
