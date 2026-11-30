-- A binder pickup: the cards a player put in one binder on one day, as
-- a post their friends can like and comment on.
--
-- The founder (2026-11-29): "i want people to be able to comment on
-- their friends pickups. like 'chunc added eb05 manga shirahoshi to
-- their PC binder' ... then friends can comment like 'omg he finally
-- got it'."
--
-- Likes and comments key on a bare post id (flare_post_likes,
-- flare_post_comments), so a pickup only needs an id of its own: one
-- row per player, binder and day, filled in by the database itself
-- whenever a card goes into a binder, whichever path put it there (the
-- binder screen, a scan, an import). A null binder is the Trade binder
-- (player_cards). Additive: no existing table changes shape.

create table if not exists public.binder_pickups (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players (id) on delete cascade,
  binder_id uuid references public.binders (id) on delete cascade,
  day date not null,
  card_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.binder_pickups is
  'The cards a player added to one binder on one day: a Feed post friends can like and comment on. Null binder_id is the Trade binder.';

create unique index if not exists binder_pickups_one_a_day
  on public.binder_pickups (
    player_id,
    (coalesce(binder_id, '00000000-0000-0000-0000-000000000000'::uuid)),
    day
  );

create index if not exists binder_pickups_recent
  on public.binder_pickups (player_id, updated_at desc);

alter table public.binder_pickups enable row level security;

-- Records one card against today's pickup. Never raises: a binder write
-- must not fail because the Feed could not note it.
create or replace function public.note_binder_pickup(
  target_player uuid,
  target_binder uuid,
  target_card uuid
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if target_player is null or target_card is null then
    return;
  end if;

  insert into public.binder_pickups (player_id, binder_id, day, card_ids)
  values (target_player, target_binder, (now() at time zone 'utc')::date, array[target_card])
  on conflict (
    player_id,
    (coalesce(binder_id, '00000000-0000-0000-0000-000000000000'::uuid)),
    day
  )
  do update set
    card_ids = case
      when target_card = any(public.binder_pickups.card_ids) then public.binder_pickups.card_ids
      else public.binder_pickups.card_ids || target_card
    end,
    updated_at = now();
exception when others then
  return;
end;
$$;

create or replace function public.binder_cards_note_pickup() returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.note_binder_pickup(
    (select player_id from public.binders where id = new.binder_id),
    new.binder_id,
    new.card_id
  );
  return new;
end;
$$;

create or replace function public.player_cards_note_pickup() returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.note_binder_pickup(
    (select player_id from public.player_sessions where id = new.player_session_id),
    null,
    new.card_id
  );
  return new;
end;
$$;

-- The service role's alone: nobody calls these from a client.
revoke all on function public.note_binder_pickup(uuid, uuid, uuid) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.note_binder_pickup(uuid, uuid, uuid) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function public.note_binder_pickup(uuid, uuid, uuid) from authenticated;
  end if;
end $$;

revoke all on function public.binder_cards_note_pickup() from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.binder_cards_note_pickup() from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function public.binder_cards_note_pickup() from authenticated;
  end if;
end $$;

revoke all on function public.player_cards_note_pickup() from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.player_cards_note_pickup() from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function public.player_cards_note_pickup() from authenticated;
  end if;
end $$;

drop trigger if exists binder_cards_note_pickup on public.binder_cards;
create trigger binder_cards_note_pickup
  after insert on public.binder_cards
  for each row execute function public.binder_cards_note_pickup();

drop trigger if exists player_cards_note_pickup on public.player_cards;
create trigger player_cards_note_pickup
  after insert on public.player_cards
  for each row execute function public.player_cards_note_pickup();

-- An event changed: when a store moves a night's time, renames it or
-- cancels it, the Feed brings the night back up to the people who follow
-- the store ("Updated: now 7 PM", "Cancelled"). Set by the database on
-- the change itself, so every path that edits a night is covered.
-- Scheduled nights only: a walk-in room's window moves on its own.

alter table public.events
  add column if not exists changed_at timestamptz;

comment on column public.events.changed_at is
  'When the store last moved, renamed or cancelled this night. Null = as first posted. The Feed resurfaces a recent change to followers.';

create or replace function public.events_note_change() returns trigger
language plpgsql
as $$
begin
  if new.kind = 'scheduled' and (
    new.starts_at is distinct from old.starts_at
    or new.ends_at is distinct from old.ends_at
    or new.name is distinct from old.name
    or (new.cancelled_at is not null and old.cancelled_at is null)
  ) then
    new.changed_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists events_note_change on public.events;
create trigger events_note_change
  before update on public.events
  for each row execute function public.events_note_change();
