-- Home store (2026-12-24, the store and trade room redesign): the one
-- card shop a player calls home, kept apart from following. Following
-- is "show me this store's posts"; home is "this is my shop". A player
-- may follow many stores and has at most one home (the primary key).
--
-- Private to the player: nothing reads another player's home. Service
-- role only, like player_locals.
--
-- Backward compatible: a new table; the code treats a missing table as
-- "no home store" until this has run.
--
-- To roll back (local only; nothing else depends on it):
--   drop table if exists public.player_home_store;

begin;

create table if not exists public.player_home_store (
  player_id uuid primary key references public.players (id) on delete cascade,
  store_id uuid not null references public.stores (id) on delete cascade,
  set_at timestamptz not null default now()
);

comment on table public.player_home_store is
  'The one store a player calls home. Separate from following (player_locals). Private.';

create index if not exists player_home_store_store_idx
  on public.player_home_store (store_id);

alter table public.player_home_store enable row level security;

revoke all on public.player_home_store from anon;
revoke all on public.player_home_store from authenticated;

commit;
