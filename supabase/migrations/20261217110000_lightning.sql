-- Storm Collection: the Lightning family becomes drawings, and a set
-- (2026-12-17).
--
-- Six cosmetics have sat in the catalogue since the first seeds as
-- hidden CSS: Lightning (holo pattern and card border), Electric (ring),
-- Static (aura), Electric Arcs (card animation) and Lightning Storm
-- (showcase background). They are now self-animating SVG drawings,
-- generated from src/cosmetics/<slug>.tsx by `npm run cosmetics:svg`,
-- shipped in public/cosmetics and listed in
-- src/lib/players/shipped-art.ts (twinned at mobile/src/shipped-art.ts),
-- so both platforms draw them.
--
-- Rarity first, then the art built to it, then the price by kind
-- (20261205120000_ember_prices.sql):
--
--   piece                 rarity     embers
--   Lightning (border)    legendary  250   a legendary border, like Holographic Chrome
--   Electric (ring)       epic       200   a ring
--   Static (aura)         epic       110   an aura
--   Lightning Storm (bg)  epic        80   a background
--   Lightning (pattern)   rare       100   a pattern
--   Electric Arcs (anim)  rare        90   an animation
--
-- cosmetics_art_source_check gives each kind exactly its own art: an
-- 'svg' row carries svg_path and no rive_path or html_path, all moved
-- in one statement per row. Status is NOT touched: every one of these
-- stays a draft until the founder makes it live.
--
-- The set is 620 Embers against 830 apart, the same quarter off as the
-- other sets, and $9.99 like them. It lands as a draft and is inserted
-- once: a second run changes nothing that has been edited since.
--
-- Safe to run twice.
begin;

update public.cosmetics
set art_kind = 'svg', svg_path = '/cosmetics/border-lightning.svg', rive_path = null,
  html_path = null, rarity = 'legendary', cost_embers = 250
where slug = 'border-lightning';

update public.cosmetics
set art_kind = 'svg', svg_path = '/cosmetics/ring-electric.svg', rive_path = null,
  html_path = null, rarity = 'epic', cost_embers = 200
where slug = 'ring-electric';

update public.cosmetics
set art_kind = 'svg', svg_path = '/cosmetics/aura-static.svg', rive_path = null,
  html_path = null, rarity = 'epic', cost_embers = 110
where slug = 'aura-static';

update public.cosmetics
set art_kind = 'svg', svg_path = '/cosmetics/bg-lightning-storm.svg', rive_path = null,
  html_path = null, rarity = 'epic', cost_embers = 80
where slug = 'bg-lightning-storm';

update public.cosmetics
set art_kind = 'svg', svg_path = '/cosmetics/pattern-lightning.svg', rive_path = null,
  html_path = null, rarity = 'rare', cost_embers = 100
where slug = 'pattern-lightning';

update public.cosmetics
set art_kind = 'svg', svg_path = '/cosmetics/anim-electric-arcs.svg', rive_path = null,
  html_path = null, rarity = 'rare', cost_embers = 90
where slug = 'anim-electric-arcs';

insert into public.shop_bundles (slug, name, tagline, items, price_embers, price_cents, status)
values (
  'storm-set',
  'Storm Collection',
  'A frame of live current, a storm behind your cards and static in the air.',
  array['border-lightning', 'pattern-lightning', 'anim-electric-arcs', 'ring-electric', 'aura-static', 'bg-lightning-storm'],
  620,
  999,
  'draft'
)
on conflict (slug) do nothing;

commit;
