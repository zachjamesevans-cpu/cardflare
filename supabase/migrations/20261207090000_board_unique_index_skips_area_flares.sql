-- A board's duplicate check stops catching area Flares (2026-12-07).
--
-- The founder, on build 121: "When I made a new account and posted the
-- same Luffy I did on the other account it gave me an error 'you already
-- have one of these cards up', even though I had no flares."
--
-- The phone was not remembering anything. The refusal came from here.
-- flares_unique_idx (20260825090000_showcase_flares.sql) is the board's
-- rule, one row per room identity per card per art per intent:
--
--   (event_id, player_session_id, card_id, printing_id, intent)
--   nulls not distinct
--
-- `nulls not distinct` is there so a Flare for "any art" (printing_id
-- null) is still one row on a board. But an area Flare
-- (20261002090000_area_flares.sql) carries event_id = null AND
-- player_session_id = null, so under that same clause every area Flare
-- for a given card, art and intent - from EVERY account, open or
-- cancelled - landed on one key. The first person ever to post a
-- particular Luffy to their area held that key for good, and everyone
-- after (the founder's second account included) got 23505, which the
-- server reads as "already up". The same row also stopped anyone
-- re-posting a card they had taken down.
--
-- Area Flares already have their own rule, per account and only while
-- open: flares_area_unique_idx (player_id, card_id, printing_id, intent)
-- where event_id is null and status = 'open'. So the board's index is
-- narrowed to board rows. Every board row has an event and a room
-- identity (the flares_belongs_to_a_board_or_an_area check), so nothing a board refused
-- before is allowed now, and every existing row already satisfies the
-- narrower index, so it builds without touching data.
--
-- A partial index cannot be named by an upsert's ON CONFLICT column list
-- (Postgres needs the predicate, which supabase-js cannot send), so
-- addFlare in src/lib/lists/repository.ts no longer upserts against it:
-- it reads the row and updates it, or inserts. That code works against
-- either shape of this index. ORDER MATTERS: deploy that code BEFORE
-- running this, because the old upsert names the full-table index and
-- Postgres refuses it (42P10) once the index is partial.

begin;

drop index if exists public.flares_unique_idx;

create unique index flares_unique_idx
  on public.flares (event_id, player_session_id, card_id, printing_id, intent)
  nulls not distinct
  where event_id is not null;

commit;
