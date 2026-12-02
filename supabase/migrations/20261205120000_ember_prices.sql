-- Embers prices, cut by about three quarters (2026-12-05).
--
-- Embers are earned only, never sold (20261203150000_money_prices.sql),
-- and a trade pays 10 at best, so the old prices asked for months of
-- trading before a first cosmetic. The founder approved the cut: by
-- kind, a card border is 150, a ring 200 and a scene 250, and every
-- other kind a quarter of what it was, to the nearest 10 and never
-- below 30. Money prices (price_cents) are not touched.
--
--   kind          before                    after
--   border        500 (Ice, Lava Cracks)    150
--   ring          600 (Inferno, Frozen)     200   (Sakura 250 -> 200)
--   scene         700 (Snow, Falling Embers) 250  (Sakura Petals 500 -> 250)
--   aura          450 / 400                 110 / 100
--   pattern       400 / 300                 100 / 80
--   animation     350                        90
--   background    300                        80
--   frame/holo/effect (the first catalogue): a quarter, min 30
--   Holographic Chrome, the legendary border: 900 -> 250, a legendary's
--   price like the two scenes, rather than the plain border 150.
--
-- The two sets are 450 each: ring 200 + border 150 + scene 250 = 600
-- apart, so "-25%" (it was 1500 against 1800, "-17%"). Any other bundle
-- keeps the discount it had against its pieces, at their new prices.
--
-- Safe to run twice. The prices before the cut are kept in
-- ember_price_cut on the first run and every new price is worked out
-- from those, so a second run sets the same numbers again instead of
-- cutting a second quarter. Service role only: RLS on, no policies.
begin;

create table if not exists public.ember_price_cut (
  what text not null check (what in ('cosmetic', 'bundle')),
  slug text not null,
  embers_before integer not null check (embers_before > 0),
  primary key (what, slug)
);

comment on table public.ember_price_cut is
  'Embers prices before the 2026-12-05 cut (20261205120000_ember_prices.sql), so the migration re-runs without cutting twice.';

alter table public.ember_price_cut enable row level security;

insert into public.ember_price_cut (what, slug, embers_before)
select 'cosmetic', slug, cost_embers
from public.cosmetics
where status = 'live' and cost_embers > 0
on conflict (what, slug) do nothing;

insert into public.ember_price_cut (what, slug, embers_before)
select 'bundle', slug, price_embers
from public.shop_bundles
on conflict (what, slug) do nothing;

/* Every live, priced cosmetic, from its price before the cut. */
update public.cosmetics as c
set cost_embers = case
    when c.slug = 'border-holographic-chrome' then 250
    when c.kind = 'border' then 150
    when c.kind = 'ring' then 200
    when c.kind = 'scene' then 250
    else greatest(30, (round(p.embers_before * 0.25 / 10.0) * 10)::integer)
  end
from public.ember_price_cut as p
where p.what = 'cosmetic'
  and p.slug = c.slug
  and c.status = 'live';

/* The two sets, as approved. */
update public.shop_bundles
set price_embers = 450
where slug in ('inferno-set', 'frost-set');

/* Any other bundle: its old discount, against its pieces' new prices. */
with pieces as (
  select
    b.slug,
    sum(c.cost_embers) as now_apart,
    sum(coalesce(p.embers_before, c.cost_embers)) as was_apart
  from public.shop_bundles as b
  cross join lateral unnest(b.items) as item (slug)
  join public.cosmetics as c on c.slug = item.slug
  left join public.ember_price_cut as p on p.what = 'cosmetic' and p.slug = c.slug
  group by b.slug
)
update public.shop_bundles as b
set price_embers = greatest(
    30,
    (round(
      case
        when pieces.was_apart > 0 and pieces.now_apart > 0
          then before.embers_before::numeric * pieces.now_apart / pieces.was_apart
        else before.embers_before * 0.25
      end / 10.0
    ) * 10)::integer
  )
from public.ember_price_cut as before, pieces
where before.what = 'bundle'
  and before.slug = b.slug
  and pieces.slug = b.slug
  and b.slug not in ('inferno-set', 'frost-set');

commit;
