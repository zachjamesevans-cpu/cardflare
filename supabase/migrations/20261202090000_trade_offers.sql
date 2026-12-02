-- Trade offers: two-way, inside the conversation (2026-12-02).
--
-- The founder: "maybe i can go into my binders on that screen and offer
-- things, or just attach one of my binders to that offer so they can
-- select things, then choose things they want and send an offer back",
-- and "being able to select any binders, even ones u havent marked as
-- tradeable i think is the move."
--
-- One offer between two players, in their one conversation:
--   * proposer_id picked cards from a binder of receiver_id's and
--     attached binders of their own (any of them, PC included);
--   * receiver picks what they want back from those attached binders;
--   * whoever's turn it is accepts, changes or declines.
--
-- The two lists are pointers to binder_cards rows with a quantity, kept
-- as jsonb ([{ "entryId": uuid, "quantity": int }]); the cards are read
-- through them, so an edit to a binder shows in the offer. An attached
-- binder is readable by the other side only through the offer, and only
-- while the offer is open; nothing changes the binder's own privacy.
--
-- Service role only, like every table a player session writes: RLS on,
-- no policies, and the server proves who is asking.
begin;

create table if not exists public.trade_offers (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  /* The pair's conversation (flare_threads). */
  thread_id uuid not null references public.flare_threads (id) on delete cascade,
  proposer_id uuid not null references public.players (id) on delete cascade,
  receiver_id uuid not null references public.players (id) on delete cascade,
  /* Whose move it is. */
  turn_player_id uuid not null references public.players (id) on delete cascade,
  status text not null default 'open'
    check (status in ('open', 'countered', 'agreed', 'declined')),
  /* What the proposer gets: entries from receiver_binder_ids. */
  proposer_gets jsonb not null default '[]'::jsonb,
  /* What the receiver gets: entries from proposer_binder_ids. */
  receiver_gets jsonb not null default '[]'::jsonb,
  /* The binders each side trades from. The proposer's may be private. */
  proposer_binder_ids uuid[] not null default '{}',
  receiver_binder_ids uuid[] not null default '{}',
  note text,
  /* How many times it has gone back and forth. */
  round integer not null default 1,

  constraint trade_offers_two_people check (proposer_id <> receiver_id),
  constraint trade_offers_note_short check (note is null or char_length(note) <= 500)
);

comment on table public.trade_offers is
  'A two-way trade offer between two players inside their conversation. Lists point at binder_cards.';

create index if not exists trade_offers_thread_recent
  on public.trade_offers (thread_id, updated_at desc);
create index if not exists trade_offers_proposer on public.trade_offers (proposer_id);
create index if not exists trade_offers_receiver on public.trade_offers (receiver_id);

alter table public.trade_offers enable row level security;

commit;
