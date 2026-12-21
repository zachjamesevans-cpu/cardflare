-- A chat trade takes the card off the receiver's Flares (2026-12-21).
--
-- A trade confirmed in a conversation moved the binders but left the
-- card on every Flare and saved want the receiver had up for it, so the
-- next room they walked into asked for a card already in their hand. A
-- room trade has always closed its Flare. Now a chat trade does the same
-- for every card each side received.
--
-- One row per card a player received and was looking for. `effects`
-- keeps exactly what the trade changed (which Flares, which hunt lines,
-- which saved want, how many copies of each), so Undo puts back that and
-- nothing else. closed_at says the line was answered, undone_at that it
-- was put back; both are claimed with a conditional update, so a double
-- tap cannot restore twice.
--
-- This is a table and not a flare_id on the trade because a trade
-- carries one flare_id under a unique index, and a swap can answer
-- several Flares at once.
--
-- trades.wants_settled_at lets exactly one confirmation do the closing,
-- as binder_settled_at does for the binders.
--
-- Service role only: RLS on, no policies.
begin;

alter table public.trades
  add column if not exists wants_settled_at timestamptz;

create table if not exists public.trade_closures (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  trade_id uuid not null references public.trades (id) on delete cascade,
  player_id uuid not null references public.players (id) on delete cascade,
  card_id uuid not null references public.cards (id) on delete cascade,
  /* The printing they were looking for, null for any. */
  printing_id uuid references public.card_printings (id) on delete set null,
  copies integer not null check (copies between 1 and 99),
  effects jsonb not null default '{}'::jsonb,
  undone_at timestamptz,
  closed_at timestamptz
);

comment on table public.trade_closures is
  'What a chat trade took off each side''s Flares, hunts and saved wants, so Undo can put it back.';

create index if not exists trade_closures_trade_player
  on public.trade_closures (trade_id, player_id);

alter table public.trade_closures enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on table public.trade_closures from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on table public.trade_closures from authenticated;
  end if;
end
$$;

commit;
