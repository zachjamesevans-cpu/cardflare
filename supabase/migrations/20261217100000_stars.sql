-- Starfall: the Stars family becomes drawings, and a set (2026-12-17).
--
-- Star Shapes, Floating Stars, the Starfield border and ring, the Stars
-- aura and Shooting Stars have sat in the catalogue since the first
-- seeds as hidden CSS (a glyph tiled over a gradient). They are now
-- self-animating SVG drawings, each built to its rarity, generated from
-- src/cosmetics/<slug>.tsx by `npm run cosmetics:svg`, shipped in
-- public/cosmetics and listed in src/lib/players/shipped-art.ts
-- (twinned at mobile/src/shipped-art.ts), so both platforms draw them.
--
-- Rarity first, then price, which follows rarity and kind as
-- 20261205120000_ember_prices.sql set it:
--
--   piece                  kind       rarity      Embers
--   pattern-star-shapes    pattern    rare        100   (a Rare pattern, as Cracked Ice)
--   anim-floating-stars    animation  rare         90   (an animation's price)
--   border-starfield       border     epic        150   (as Ice, Lava Cracks, the gems)
--   ring-starfield         ring       epic        200   (as Inferno and Frozen)
--   aura-stars             aura       epic        150   (a step over a Rare aura's 110)
--   scene-shooting-stars   scene      legendary   250   (as Snow and Falling Embers)
--
-- cosmetics_art_source_check gives each kind exactly its own art: an
-- 'svg' row carries svg_path and no rive_path or html_path, all moved
-- in one statement per row. Status is NOT touched: every one of these
-- stays a draft until the founder makes it live.
--
-- The set is 700 Embers against 940 apart, a quarter off to the nearest
-- 10 as the Five Mana Gems set rounds it, and $9.99 like the other sets
-- (a single piece is Embers only since 20261216090000_set_products.sql).
-- It lands as a draft and is inserted once: a second run changes
-- nothing that has been edited since.
--
-- Safe to run twice.
begin;

update public.cosmetics
set art_kind = 'svg', svg_path = '/cosmetics/pattern-star-shapes.svg', rive_path = null,
  html_path = null, rarity = 'rare', cost_embers = 100
where slug = 'pattern-star-shapes';

update public.cosmetics
set art_kind = 'svg', svg_path = '/cosmetics/anim-floating-stars.svg', rive_path = null,
  html_path = null, rarity = 'rare', cost_embers = 90
where slug = 'anim-floating-stars';

update public.cosmetics
set art_kind = 'svg', svg_path = '/cosmetics/border-starfield.svg', rive_path = null,
  html_path = null, rarity = 'epic', cost_embers = 150
where slug = 'border-starfield';

update public.cosmetics
set art_kind = 'svg', svg_path = '/cosmetics/ring-starfield.svg', rive_path = null,
  html_path = null, rarity = 'epic', cost_embers = 200
where slug = 'ring-starfield';

update public.cosmetics
set art_kind = 'svg', svg_path = '/cosmetics/aura-stars.svg', rive_path = null,
  html_path = null, rarity = 'epic', cost_embers = 150
where slug = 'aura-stars';

update public.cosmetics
set art_kind = 'svg', svg_path = '/cosmetics/scene-shooting-stars.svg', rive_path = null,
  html_path = null, rarity = 'legendary', cost_embers = 250
where slug = 'scene-shooting-stars';

insert into public.shop_bundles (slug, name, tagline, items, price_embers, price_cents, status)
values (
  'starfall-set',
  'Starfall Collection',
  'Stars on your cards, round your picture and across the sky behind you.',
  array[
    'pattern-star-shapes',
    'anim-floating-stars',
    'border-starfield',
    'ring-starfield',
    'aura-stars',
    'scene-shooting-stars'
  ],
  700,
  999,
  'draft'
)
on conflict (slug) do nothing;

commit;
