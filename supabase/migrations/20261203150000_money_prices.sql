-- Cosmetics for money, alongside Embers (2026-12-03).
--
-- The founder: "let people buy any cosmetic with embers, but if they
-- want to buy them outright with money they can, OR embers... so we
-- don't have people buying embers and getting confused about earned
-- embers". Embers are no longer sold; every cosmetic and bundle gets a
-- money price on one of a few price points (src/lib/shop/shop-rules.ts
-- PRICE_POINTS). In the app each point is one consumable product in App
-- Store Connect shared by every cosmetic at that price; the server
-- checks the transaction with Apple and records which cosmetic it bought.
--
-- Service role only: RLS on, no policies.
begin;

alter table public.cosmetics
  add column if not exists price_cents integer
    check (price_cents is null or price_cents in (99, 199, 299, 499, 999, 1999));

alter table public.shop_bundles
  add column if not exists price_cents integer
    check (price_cents is null or price_cents in (99, 199, 299, 499, 999, 1999));

/* A cosmetic or a bundle bought with money. provider_ref is Apple's
   transaction id or Stripe's checkout session: unique, so it grants once. */
create table if not exists public.cosmetic_purchases (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  player_id uuid not null references public.players (id) on delete cascade,
  provider text not null check (provider in ('apple', 'stripe')),
  provider_ref text not null unique,
  cosmetic_slug text references public.cosmetics (slug) on delete set null,
  bundle_slug text references public.shop_bundles (slug) on delete set null,
  granted text[] not null default '{}',
  amount_cents integer,
  currency text,
  environment text,
  refunded_at timestamptz,
  constraint cosmetic_purchases_one_thing
    check ((cosmetic_slug is null) <> (bundle_slug is null))
);
create index if not exists cosmetic_purchases_player
  on public.cosmetic_purchases (player_id, created_at desc);

alter table public.cosmetic_purchases enable row level security;

/* Prices by kind for everything already on sale for Embers. */
update public.cosmetics
set price_cents = case kind
    when 'ring' then 499
    when 'scene' then 499
    when 'background' then 299
    when 'aura' then 299
    when 'border' then 299
    when 'pattern' then 199
    when 'animation' then 199
    when 'nameplate' then 199
    when 'title' then 99
    when 'badge' then 99
    else null
  end
where status = 'live' and cost_embers > 0;

/* The legendary single is priced like a ring. */
update public.cosmetics set price_cents = 499 where slug = 'border-holographic-chrome';

update public.shop_bundles set price_cents = 999 where slug in ('inferno-set', 'frost-set');

commit;
