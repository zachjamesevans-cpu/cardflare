-- Card prices kept in our own database (2026-12-21).
--
-- The founder: "minimize scrydex credit usage". A request to Scrydex
-- costs a credit whether it answers for one card or a hundred, and a
-- price chart costs three a page. Every price used to be asked for one
-- card at a time and held twelve hours; now an answer is kept here and
-- asked for again only when it is old for what the card is worth
-- (src/lib/cards/price-store-rules.ts).
--
--   1. card_prices: a card's latest prices, one row a card.
--   2. card_price_history: its near-mint days, topped up rather than
--      fetched whole again.
--   3. scrydex_spend: credits we asked for, by kind and day, for /admin
--      and for the daily ceiling on price reads.
--
-- Only the server reads or writes these. The code runs without them (it
-- asks Scrydex the old way), so this can run before or after the deploy.
-- Safe to run twice.
begin;

create table if not exists public.card_prices (
  card_id uuid primary key references public.cards (id) on delete cascade,
  -- "pokemon:sv8": the set a hundred cards of which cost one credit.
  set_key text,
  state text not null check (state in ('ok', 'none')),
  -- The card page's printings, already shaped (price-shape.ts).
  printings jsonb not null default '[]'::jsonb,
  -- The dearest printing's market price: how soon to ask again.
  market numeric,
  fetched_at timestamptz not null default now(),
  -- When this card's price was last read because somebody was looking at
  -- it. Null for a card that only came along with its set.
  asked_at timestamptz
);

comment on table public.card_prices is
  'A card''s latest Scrydex prices, so one credit serves everybody until they are old.';

create index if not exists card_prices_set_asked
  on public.card_prices (set_key, asked_at)
  where asked_at is not null;

alter table public.card_prices enable row level security;

create table if not exists public.card_price_history (
  card_id uuid primary key references public.cards (id) on delete cascade,
  -- {"foil": [{"date": "2026-12-20", "market": 6.85}, ...]}, oldest first.
  series jsonb not null default '{}'::jsonb,
  -- The second, older page (past a hundred days) is here too.
  full_length boolean not null default false,
  fetched_at timestamptz not null default now()
);

comment on table public.card_price_history is
  'Near-mint prices by day and printing, from Scrydex price_history.';

alter table public.card_price_history enable row level security;

create table if not exists public.scrydex_spend (
  day date not null default (now() at time zone 'utc')::date,
  kind text not null check (kind in ('price', 'set', 'history', 'scan')),
  credits integer not null default 0,
  primary key (day, kind)
);

comment on table public.scrydex_spend is
  'Scrydex credits we asked for, by day and what for. Imports are not counted here.';

alter table public.scrydex_spend enable row level security;

create or replace function public.count_scrydex(p_kind text, p_credits integer)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.scrydex_spend as spend (kind, credits)
  values (p_kind, p_credits)
  on conflict (day, kind) do update
    set credits = spend.credits + excluded.credits;
$$;

revoke all on function public.count_scrydex(text, integer) from public;
revoke all on function public.count_scrydex(text, integer) from anon;
revoke all on function public.count_scrydex(text, integer) from authenticated;
grant execute on function public.count_scrydex(text, integer) to service_role;

commit;
