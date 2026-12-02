-- A confirmed trade moves the cards in the binders (2026-12-02).
--
-- The founder: "once i log and complete a trade with someone, that card
-- gets removed from my binder right?" Now it does:
--   * the side that gave a card has it taken out of their binder the
--     moment the trade is confirmed, with an Undo;
--   * the side that got one is asked, in one tap, which binder it goes in.
--
-- One row per card per side. 'out' rows are moves already made (and
-- undone_at says one was put back); 'in' rows wait for the player's
-- answer (done_at once added, closed_at once answered either way).
-- Every claim is a conditional update on a row, so a double tap cannot
-- move a card twice.
--
-- trades.binder_settled_at lets exactly one confirmation do the moves.
-- trade_offers.trade_id ties "We swapped" to its offer, so a swap moves
-- every card in it, not only the one the trade row names.
--
-- Service role only: RLS on, no policies.
begin;

alter table public.trades
  add column if not exists binder_settled_at timestamptz;

alter table public.trade_offers
  add column if not exists trade_id uuid references public.trades (id) on delete set null;

create index if not exists trade_offers_trade on public.trade_offers (trade_id);

create table if not exists public.trade_binder_moves (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  trade_id uuid not null references public.trades (id) on delete cascade,
  player_id uuid not null references public.players (id) on delete cascade,
  kind text not null check (kind in ('out', 'in')),
  card_id uuid not null references public.cards (id) on delete cascade,
  printing_id uuid references public.card_printings (id) on delete set null,
  quantity integer not null check (quantity between 1 and 99),
  /* 'out': the binder it came out of. 'in': the binder it went into. */
  binder_id uuid references public.binders (id) on delete set null,
  done_at timestamptz,
  undone_at timestamptz,
  closed_at timestamptz
);

comment on table public.trade_binder_moves is
  'Cards a confirmed trade took out of, or offers to put into, each side''s binders.';

create index if not exists trade_binder_moves_trade_player
  on public.trade_binder_moves (trade_id, player_id);

alter table public.trade_binder_moves enable row level security;

commit;
