-- Snow, Falling Embers and Ice become drawings (launch, 2026-12-03).
--
-- The founder, on the six launch cosmetics: "please focus on making the
-- snow scene better and more accurate, and the card border more icy,
-- and then fix the falling embers scene to be better too. its just
-- basically fire emojis with red dots in the background. pretty ugly.
-- needs to look insane."
--
-- All three were CSS art (a tiled glyph, a pale gradient frame). They
-- are now self-animating SVG drawings generated from src/cosmetics/*.tsx
-- by `npm run cosmetics:svg` and shipped in public/cosmetics, listed in
-- src/lib/players/shipped-art.ts (twinned at mobile/src/shipped-art.ts),
-- which already draws them by slug - this row change is so every
-- surface that reads the catalogue's file gets the same drawing.
--
-- cosmetics_art_source_check gives each kind exactly its own art: an
-- 'svg' row carries svg_path and no rive_path or html_path, all moved
-- in one statement. Price, rarity, packs, ownership and equips are
-- untouched: what people bought is the same cosmetic, drawn better.

update public.cosmetics
set
  art_kind = 'svg',
  svg_path = case slug
    when 'scene-snow' then '/cosmetics/scene-snow.svg'
    when 'scene-falling-embers' then '/cosmetics/scene-falling-embers.svg'
    when 'border-ice' then '/cosmetics/border-ice.svg'
  end,
  rive_path = null,
  html_path = null
where slug in ('scene-snow', 'scene-falling-embers', 'border-ice');
