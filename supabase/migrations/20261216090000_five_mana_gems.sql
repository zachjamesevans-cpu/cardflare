-- Five Mana Gems: the five gem borders become drawings, and a set
-- (2026-12-16). A pilot, for the founder to judge before the rest.
--
-- White Pearl, Sapphire, Obsidian, Ruby and Emerald have sat in the
-- catalogue since the first seed as hidden CSS gradients. They are now
-- self-animating SVG drawings at Epic - cut facets catching the light,
-- a stone in each corner, a slow shimmer and a little of each gem's
-- character reaching in over the card's edge - generated from
-- src/cosmetics/<slug>.tsx by `npm run cosmetics:svg`, shipped in
-- public/cosmetics and listed in src/lib/players/shipped-art.ts
-- (twinned at mobile/src/shipped-art.ts), so both platforms draw them.
--
-- cosmetics_art_source_check gives each kind exactly its own art: an
-- 'svg' row carries svg_path and no rive_path or html_path, all moved
-- in one statement per row. Rarity is 'epic'; price follows rarity, so
-- each piece takes a border's price (150 Embers, $2.99), the same as
-- Ice and Lava Cracks. Status is NOT touched: every one of these stays
-- a draft until the founder makes it live.
--
-- The set is 560 Embers against 750 apart, the same quarter off as the
-- Inferno and Frost sets (20261205120000_ember_prices.sql), and $19.99.
-- It lands as a draft and is inserted once: a second run changes
-- nothing that has been edited since.
--
-- Safe to run twice.
begin;

update public.cosmetics
set art_kind = 'svg', svg_path = '/cosmetics/border-white-pearl.svg', rive_path = null,
  html_path = null, rarity = 'epic', cost_embers = 150, price_cents = 299
where slug = 'border-white-pearl';

update public.cosmetics
set art_kind = 'svg', svg_path = '/cosmetics/border-sapphire.svg', rive_path = null,
  html_path = null, rarity = 'epic', cost_embers = 150, price_cents = 299
where slug = 'border-sapphire';

update public.cosmetics
set art_kind = 'svg', svg_path = '/cosmetics/border-obsidian.svg', rive_path = null,
  html_path = null, rarity = 'epic', cost_embers = 150, price_cents = 299
where slug = 'border-obsidian';

update public.cosmetics
set art_kind = 'svg', svg_path = '/cosmetics/border-ruby.svg', rive_path = null,
  html_path = null, rarity = 'epic', cost_embers = 150, price_cents = 299
where slug = 'border-ruby';

update public.cosmetics
set art_kind = 'svg', svg_path = '/cosmetics/border-emerald.svg', rive_path = null,
  html_path = null, rarity = 'epic', cost_embers = 150, price_cents = 299
where slug = 'border-emerald';

insert into public.shop_bundles (slug, name, tagline, items, price_embers, price_cents, status)
values (
  'five-mana-gems',
  'Five Mana Gems',
  'Pearl, sapphire, obsidian, ruby and emerald. One for every colour.',
  array['border-white-pearl', 'border-sapphire', 'border-obsidian', 'border-ruby', 'border-emerald'],
  560,
  1999,
  'draft'
)
on conflict (slug) do nothing;

commit;
