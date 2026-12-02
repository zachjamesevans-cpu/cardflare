-- The shop, rebuilt like Discord's (2026-12-03).
--
-- The founder: "i think our shop should work like discord for
-- cosmetics", "i do think opening packs would be good too", and buying
-- Embers in the app. So the shop gets:
--   * drops: a themed collection on sale for a while, with a countdown;
--   * bundles: a set of cosmetics, cheaper together;
--   * a wishlist and gifting;
--   * Embers bought with money, on the website (Stripe) and in the app
--     (Apple), which only ever go to the SPENDABLE balance, never to the
--     badge: grant_embers writes earned_delta = 0.
--
-- The launch drop is "Fire & Ice": the Inferno and Frost sets, plus two
-- singles, all redrawn for it.
--
-- Service role only, like every table a player session writes: RLS on,
-- no policies.
begin;

/* What a cosmetic is, on the shop floor. */
alter table public.cosmetics
  add column if not exists rarity text not null default 'common'
    check (rarity in ('common', 'uncommon', 'rare', 'epic', 'legendary')),
  add column if not exists drop_slug text;

create table if not exists public.shop_drops (
  slug text primary key,
  name text not null,
  tagline text not null default '',
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.shop_bundles (
  slug text primary key,
  name text not null,
  tagline text not null default '',
  drop_slug text references public.shop_drops (slug) on delete set null,
  items text[] not null,
  price_embers integer not null check (price_embers > 0),
  status text not null default 'live' check (status in ('live', 'draft')),
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.player_wishlist (
  player_id uuid not null references public.players (id) on delete cascade,
  cosmetic_slug text not null references public.cosmetics (slug) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (player_id, cosmetic_slug)
);

create table if not exists public.cosmetic_gifts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  from_player_id uuid not null references public.players (id) on delete cascade,
  to_player_id uuid not null references public.players (id) on delete cascade,
  cosmetic_slug text not null references public.cosmetics (slug) on delete cascade,
  note text check (note is null or char_length(note) <= 140),
  seen_at timestamptz,
  constraint cosmetic_gifts_two_people check (from_player_id <> to_player_id)
);
create index if not exists cosmetic_gifts_to on public.cosmetic_gifts (to_player_id, created_at desc);

/* Embers bought with money. provider_ref is Apple's transaction id or
   Stripe's checkout session id: unique, so a purchase credits once. */
create table if not exists public.ember_purchases (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  player_id uuid not null references public.players (id) on delete cascade,
  provider text not null check (provider in ('apple', 'stripe')),
  provider_ref text not null unique,
  pack_id text not null,
  embers integer not null check (embers > 0),
  amount_cents integer,
  currency text,
  environment text,
  refunded_at timestamptz
);
create index if not exists ember_purchases_player on public.ember_purchases (player_id, created_at desc);

alter table public.shop_drops enable row level security;
alter table public.shop_bundles enable row level security;
alter table public.player_wishlist enable row level security;
alter table public.cosmetic_gifts enable row level security;
alter table public.ember_purchases enable row level security;

/* ---------------------------------------------------------------- */
/* The launch drop: Fire & Ice.                                      */
/* ---------------------------------------------------------------- */

insert into public.shop_drops (slug, name, tagline, starts_at, ends_at, position)
values (
  'fire-and-ice',
  'Fire & Ice',
  'Molten or frozen. Pick a side, or wear both.',
  now(),
  '2027-01-15 00:00:00+00',
  0
)
on conflict (slug) do update
  set name = excluded.name, tagline = excluded.tagline, ends_at = excluded.ends_at;

update public.cosmetics as c
set status = 'live',
    cost_embers = v.cost,
    rarity = v.rarity,
    drop_slug = v.drop_slug,
    description = v.description
from (values
  ('ring-inferno', 600, 'epic', 'fire-and-ice', 'Molten flame wrapped around your picture, white-hot at the core.'),
  ('aura-sparks', 450, 'rare', 'fire-and-ice', 'Sparks and embers rising off you.'),
  ('border-lava-cracks', 500, 'epic', 'fire-and-ice', 'Black stone, split open, glowing underneath.'),
  ('scene-falling-embers', 700, 'legendary', 'fire-and-ice', 'Embers drifting down behind your whole profile.'),
  ('ring-frozen', 600, 'epic', 'fire-and-ice', 'Crystal facets catching cold light.'),
  ('aura-snow', 450, 'rare', 'fire-and-ice', 'Snow drifting slowly around you.'),
  ('border-ice', 500, 'epic', 'fire-and-ice', 'Frost creeping in from every corner.'),
  ('scene-snow', 700, 'legendary', 'fire-and-ice', 'A quiet snowfall behind your whole profile.'),
  ('border-holographic-chrome', 900, 'legendary', 'fire-and-ice', 'Mirror metal with a rainbow sweeping across it.'),
  ('pattern-cracked-ice', 400, 'rare', 'fire-and-ice', 'Shattered-glass foil, throwing prisms.')
) as v (slug, cost, rarity, drop_slug, description)
where c.slug = v.slug;

insert into public.shop_bundles (slug, name, tagline, drop_slug, items, price_embers, position)
values
  (
    'inferno-set',
    'Inferno',
    'Ring, aura, border and scene. Everything on fire.',
    'fire-and-ice',
    array['ring-inferno', 'aura-sparks', 'border-lava-cracks', 'scene-falling-embers'],
    1900,
    0
  ),
  (
    'frost-set',
    'Frost',
    'Ring, aura, border and scene. Everything frozen.',
    'fire-and-ice',
    array['ring-frozen', 'aura-snow', 'border-ice', 'scene-snow'],
    1900,
    1
  )
on conflict (slug) do update
  set name = excluded.name,
      tagline = excluded.tagline,
      items = excluded.items,
      price_embers = excluded.price_embers;

commit;
