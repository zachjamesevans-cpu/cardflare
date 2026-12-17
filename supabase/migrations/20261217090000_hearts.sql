-- Heartbeat: the hearts family becomes drawings, and a set (2026-12-17).
--
-- The founder: "work on all the backend cosmetics that we turned off
-- from being visible. there was like pink heart one, stars, lightning
-- etc. give them the same polish". Hearts (holo), Heart Particles
-- (animation), Heart (ring) and Hearts (aura) have sat in the catalogue
-- since the first seeds as hidden CSS tiles of one pink glyph. They are
-- now self-animating SVG drawings generated from
-- src/cosmetics/<slug>.tsx by `npm run cosmetics:svg`, shipped in
-- public/cosmetics and listed in src/lib/players/shipped-art.ts
-- (twinned at mobile/src/shipped-art.ts), so both platforms draw them.
--
-- Rarity first, art built to it, price following rarity by kind
-- (20261205120000_ember_prices.sql):
--
--   slug                   rarity  embers  why
--   pattern-hearts         rare    100     a Rare holo's price (Cracked Ice)
--   anim-heart-particles   rare     90     the animation price
--   ring-heart             epic    200     an Epic ring's price (Inferno, Frozen)
--   aura-hearts            epic    150     one step above a Rare aura (110),
--                                          an Epic's border price, under a ring
--
-- cosmetics_art_source_check gives each kind exactly its own art: an
-- 'svg' row carries svg_path and no rive_path or html_path, all moved
-- in one statement per row. Status is NOT touched: every one of these
-- stays a draft until the founder makes it live.
--
-- The set is 400 Embers against 540 apart, a quarter off rounded down
-- to the nearest 10 like the other sets, and $9.99 like them. It lands
-- as a draft and is inserted once: a second run changes nothing that
-- has been edited since.
--
-- Safe to run twice.
begin;

update public.cosmetics
set art_kind = 'svg', svg_path = '/cosmetics/pattern-hearts.svg', rive_path = null,
  html_path = null, rarity = 'rare', cost_embers = 100
where slug = 'pattern-hearts';

update public.cosmetics
set art_kind = 'svg', svg_path = '/cosmetics/anim-heart-particles.svg', rive_path = null,
  html_path = null, rarity = 'rare', cost_embers = 90
where slug = 'anim-heart-particles';

update public.cosmetics
set art_kind = 'svg', svg_path = '/cosmetics/ring-heart.svg', rive_path = null,
  html_path = null, rarity = 'epic', cost_embers = 200
where slug = 'ring-heart';

update public.cosmetics
set art_kind = 'svg', svg_path = '/cosmetics/aura-hearts.svg', rive_path = null,
  html_path = null, rarity = 'epic', cost_embers = 150
where slug = 'aura-hearts';

insert into public.shop_bundles (slug, name, tagline, items, price_embers, price_cents, status)
values (
  'heartbeat-set',
  'Heartbeat Collection',
  'Hearts on your cards and round your picture. Wear your heart on your sleeve.',
  array['pattern-hearts', 'anim-heart-particles', 'ring-heart', 'aura-hearts'],
  400,
  999,
  'draft'
)
on conflict (slug) do nothing;

commit;
