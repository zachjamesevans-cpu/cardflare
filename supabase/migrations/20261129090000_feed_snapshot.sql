-- The Feed's reads, in one round trip (2026-11-29).
--
-- The Feed was built from about eighty separate reads in fourteen rounds,
-- each round a trip from the server to the database's web API and back,
-- about 200 ms apiece from the server. The founder: "it takes way too
-- long to load. instagram is loading whole pictures and it takes a
-- tenth of the time."
--
-- This function gathers, for one viewer, every row those reads can
-- return, and hands them back in one answer. The server then answers the
-- Feed's own queries from it (src/lib/supabase/snapshot.ts) - only a
-- query the bundle provably covers; anything else still goes to the
-- database as before. So this function decides speed, never what the
-- Feed shows.
--
-- READ ONLY: it selects and nothing else. Every slice below is mirrored
-- by a coverage rule in src/lib/feed/snapshot.ts; the two change together.
--
-- p_zips: the ZIPs within the largest Local radius (100 mi) of the
-- viewer, worked out by the server, which holds the ZIP table.
-- p_box:  min lat, max lat, min lon, max lon around the viewer for the
-- nearby-stores read; null when the viewer has no location.

create or replace function public.feed_snapshot(
  p_viewer uuid,
  p_zips text[] default '{}',
  p_box double precision[] default null
)
returns jsonb
language sql
stable
set search_path = public
as $$
with
  clock as (
    select
      now() as now_at,
      -- An hour of slack under each window, so the server's own cutoff,
      -- taken a moment later, always falls inside what is loaded.
      now() - interval '30 days' - interval '1 hour' as cut_flare,
      now() - interval '7 days' - interval '1 hour' as cut_recent,
      now() - interval '1 hour' as cut_notice
  ),

  -- The viewer's own rows.
  my_sessions as (select * from player_sessions where player_id = p_viewer),
  my_follows as (
    select ctid as _ctid, * from player_follows where follower_id = p_viewer or followed_id = p_viewer
  ),
  my_locals as (select ctid as _ctid, * from player_locals where player_id = p_viewer),
  my_wants as (select ctid as _ctid, * from player_wants where player_id = p_viewer),
  my_blocks as (
    select * from player_blocks where blocker_id = p_viewer or blocked_id = p_viewer
  ),
  my_games as (select * from player_games where player_id = p_viewer),
  my_cards as (
    select * from player_cards where player_session_id in (select id from my_sessions)
  ),
  held as (select distinct card_id from my_cards where card_id is not null),
  wanted as (select distinct card_id from my_wants where card_id is not null),

  -- Rooms: the next two hundred that are not closed, and the viewer's stores.
  top_events as (
    select ctid as _ctid, * from events where status <> 'closed' order by starts_at asc limit 200
  ),
  store_ids as (
    select store_id as id from my_locals
    union select store_id from top_events where store_id is not null
  ),
  store_events as (select ctid as _ctid, * from events where store_id in (select id from store_ids)),

  -- Flares: the two global newest-first reads, then every Flare that can
  -- belong to an author, a room session, a nearby ZIP or a held card.
  recent_top as (
    select flares.ctid as _ctid, flares.* from flares, clock
    where status = 'open' and created_at >= clock.cut_flare
    order by created_at desc limit 120
  ),
  popular_top as (
    select flares.ctid as _ctid, flares.* from flares, clock
    where player_id is not null and event_id is null and status = 'open'
      and intent in ('want', 'showcase') and created_at >= clock.cut_flare
    order by created_at desc limit 360
  ),
  zip_flares as (
    select flares.ctid as _ctid, flares.* from flares, clock
    where posted_postal_code = any(coalesce(p_zips, '{}'))
      and created_at >= clock.cut_flare
  ),
  authors as (
    select p_viewer as id
    union select followed_id from my_follows where follower_id = p_viewer
    union select player_id from zip_flares where player_id is not null
    union select player_id from popular_top where player_id is not null
  ),
  author_sessions as (
    select * from player_sessions where player_id in (select id from authors)
  ),
  author_flares as (
    select flares.ctid as _ctid, flares.* from flares, clock
    where player_id in (select id from authors) and created_at >= clock.cut_flare
  ),
  session_flares as (
    select flares.ctid as _ctid, flares.* from flares, clock
    where player_session_id in (select id from author_sessions)
      and created_at >= clock.cut_flare
  ),
  held_flares as (
    select ctid as _ctid, * from flares where card_id in (select card_id from held) and status = 'open'
  ),
  base_flares as (
    select * from recent_top
    union all select * from popular_top
    union all select * from zip_flares
    union all select * from author_flares
    union all select * from session_flares
    union all select * from held_flares
  ),
  post_ids as (
    select distinct posted_batch as id from base_flares where posted_batch is not null
  ),
  batch_flares as (
    select ctid as _ctid, * from flares where posted_batch in (select id from post_ids)
  ),
  all_flares as (
    select * from base_flares union all select * from batch_flares
  ),

  -- Binders: every pocket of every author's room identity, and who holds
  -- the cards the viewer wants.
  binder_cards as (
    select ctid as _ctid, * from player_cards
    where player_session_id in (select id from author_sessions)
       or player_session_id in (select id from my_sessions)
  ),
  wanted_cards as (
    select ctid as _ctid, * from player_cards where card_id in (select card_id from wanted)
  ),
  all_player_cards as (
    select * from binder_cards union all select * from wanted_cards
  ),
  held_wants as (
    select ctid as _ctid, * from player_wants where card_id in (select card_id from held)
  ),
  all_wants as (select * from my_wants union all select * from held_wants),

  -- Posts and what hangs off them.
  post_rows as (select ctid as _ctid, * from flare_posts where id in (select id from post_ids)),
  likes as (select * from flare_post_likes where post_id in (select id from post_ids)),
  comments as (select * from flare_post_comments where post_id in (select id from post_ids)),
  responses as (
    select * from flare_responses where flare_id in (select id from all_flares)
  ),

  -- Everybody any of the above names, and their room identities.
  named_sessions as (
    select player_session_id as id from all_flares where player_session_id is not null
    union select player_session_id from all_player_cards where player_session_id is not null
    union select responder_session_id from responses where responder_session_id is not null
  ),
  player_ids as (
    select p_viewer as id
    union select follower_id from my_follows
    union select followed_id from my_follows
    union select id from authors
    union select player_id from all_flares where player_id is not null
    union select player_id from player_sessions
      where id in (select id from named_sessions) and player_id is not null
    union select player_id from likes
    union select player_id from comments
    union select player_id from all_wants
  ),
  player_rows as (select * from players where id in (select id from player_ids)),
  session_rows as (select ctid as _ctid, * from player_sessions where player_id in (select id from player_ids)),
  equip_rows as (select * from player_equips where player_id in (select id from player_ids)),
  worn_slugs as (
    select cosmetic_slug as slug from equip_rows where cosmetic_slug is not null
    union select equipped_avatar_frame from player_rows where equipped_avatar_frame is not null
  ),

  -- Cards and printings for every Flare, pocket and want above.
  card_ids as (
    select card_id as id from all_flares where card_id is not null
    union select card_id from all_player_cards where card_id is not null
    union select card_id from all_wants where card_id is not null
  ),
  printing_ids as (
    select printing_id as id from all_flares where printing_id is not null
    union select printing_id from all_player_cards where printing_id is not null
    union select printing_id from all_wants where printing_id is not null
  ),

  -- Stores: the viewer's and the open rooms', the ones in the map box
  -- around them, and the listed shops with no coordinates.
  box_stores as (
    select * from stores
    where p_box is not null and listing_state = 'published'
      and latitude >= p_box[1] and latitude <= p_box[2]
      and longitude >= p_box[3] and longitude <= p_box[4]
  ),
  nocoord_stores as (
    select * from stores
    where listing_state = 'published' and postal_code is not null
      and (latitude is null or longitude is null)
  )

select jsonb_build_object(
  'at', (select now_at from clock),
  'cut', jsonb_build_object(
    'flare', (select cut_flare from clock),
    'recent', (select cut_recent from clock),
    'notice', (select cut_notice from clock)
  ),
  'sets', jsonb_build_object(
    'players', (select coalesce(jsonb_agg(id), '[]') from player_ids),
    'authors', (select coalesce(jsonb_agg(id), '[]') from authors),
    'authorSessions', (
      select coalesce(jsonb_agg(distinct id), '[]') from (
        select id from author_sessions union select id from my_sessions
      ) s
    ),
    'held', (select coalesce(jsonb_agg(card_id), '[]') from held),
    'wanted', (select coalesce(jsonb_agg(card_id), '[]') from wanted),
    'posts', (select coalesce(jsonb_agg(id), '[]') from post_ids),
    'flares', (select coalesce(jsonb_agg(distinct id), '[]') from all_flares),
    'cards', (select coalesce(jsonb_agg(id), '[]') from card_ids),
    'printings', (select coalesce(jsonb_agg(id), '[]') from printing_ids),
    'stores', (select coalesce(jsonb_agg(id), '[]') from store_ids),
    'storeEvents', (select coalesce(jsonb_agg(id), '[]') from store_events),
    'worn', (select coalesce(jsonb_agg(slug), '[]') from worn_slugs)
  ),
  'rows', jsonb_build_object(
    'players', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from player_rows x),
    'player_sessions', (select coalesce(jsonb_agg(to_jsonb(x) - '_ctid' || jsonb_build_object('_pos', x._ctid::text)), '[]') from session_rows x),
    'player_equips', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from equip_rows x),
    'player_follows', (select coalesce(jsonb_agg(to_jsonb(x) - '_ctid' || jsonb_build_object('_pos', x._ctid::text)), '[]') from my_follows x),
    'player_locals', (select coalesce(jsonb_agg(to_jsonb(x) - '_ctid' || jsonb_build_object('_pos', x._ctid::text)), '[]') from my_locals x),
    'player_blocks', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from my_blocks x),
    'player_games', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from my_games x),
    'player_wants', (
      select coalesce(jsonb_agg(distinct to_jsonb(x) - '_ctid' || jsonb_build_object('_pos', x._ctid::text)), '[]')
      from all_wants x
    ),
    'player_cards', (
      select coalesce(jsonb_agg(distinct to_jsonb(x) - '_ctid' || jsonb_build_object('_pos', x._ctid::text)), '[]')
      from all_player_cards x
    ),
    'flares', (
      select coalesce(jsonb_agg(distinct to_jsonb(x) - '_ctid' || jsonb_build_object('_pos', x._ctid::text)), '[]')
      from all_flares x
    ),
    'flare_posts', (select coalesce(jsonb_agg(to_jsonb(x) - '_ctid' || jsonb_build_object('_pos', x._ctid::text)), '[]') from post_rows x),
    'flare_post_likes', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from likes x),
    'flare_post_comments', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from comments x),
    'flare_responses', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from responses x),
    -- Only the columns the Feed reads: a card's provider metadata is most
    -- of its size and none of the Feed's business. A query asking for any
    -- other column is not answered from here (CARD_COLUMNS in snapshot.ts).
    'cards', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', x.id, 'exact_name', x.exact_name,
        'canonical_card_number', x.canonical_card_number, 'game', x.game
      )), '[]') from cards x
      where x.id in (select id from card_ids)
    ),
    'card_printings', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', x.id, 'card_id', x.card_id, 'set_code', x.set_code,
        'set_name', x.set_name, 'printing_label', x.printing_label,
        'variant_type', x.variant_type, 'rarity', x.rarity,
        'printing_name', x.printing_name, 'is_promo', x.is_promo,
        'image_url', x.image_url
      )), '[]') from card_printings x
      where x.id in (select id from printing_ids)
         or x.card_id in (select id from card_ids)
    ),
    'stores', (
      select coalesce(jsonb_agg(distinct to_jsonb(x)), '[]') from (
        select * from stores where id in (select id from store_ids)
        union all select * from box_stores
        union all select * from nocoord_stores
      ) x
    ),
    'events', (
      select coalesce(jsonb_agg(distinct to_jsonb(x) - '_ctid' || jsonb_build_object('_pos', x._ctid::text)), '[]')
      from (select * from store_events union all select * from top_events) x
    ),
    'trades', (
      select coalesce(jsonb_agg(to_jsonb(x)), '[]') from trades x, clock
      where x.event_id in (select id from store_events)
        and x.confirmed_at > clock.cut_recent
    ),
    'store_posts', (
      select coalesce(jsonb_agg(to_jsonb(x)), '[]') from store_posts x, clock
      where x.store_id in (select id from store_ids)
        and x.published_at >= clock.cut_recent
    ),
    'announcements', (
      select coalesce(jsonb_agg(to_jsonb(x)), '[]') from announcements x, clock
      where x.expires_at > clock.cut_notice
    ),
    -- What the people above are wearing, not the whole catalogue.
    'cosmetics', (
      select coalesce(jsonb_agg(to_jsonb(x)), '[]') from cosmetics x
      where x.slug in (select slug from worn_slugs)
    )
  )
);
$$;

-- The server's key only. It reads rows no viewer may read directly.
revoke all on function public.feed_snapshot(uuid, text[], double precision[]) from public;
revoke all on function public.feed_snapshot(uuid, text[], double precision[]) from anon;
revoke all on function public.feed_snapshot(uuid, text[], double precision[]) from authenticated;
grant execute on function public.feed_snapshot(uuid, text[], double precision[]) to service_role;
