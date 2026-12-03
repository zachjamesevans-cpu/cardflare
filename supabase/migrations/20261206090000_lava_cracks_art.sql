-- Lava Cracks becomes a drawing, like Ice (2026-12-06).
--
-- The founder: "Lava Cracks needs a new pass. I want it to be similar
-- to the Ice one where it bleeds into the card."
--
-- It was CSS art (a dark gradient frame with a tiled crack texture). It
-- is now a self-animating SVG drawing generated from
-- src/cosmetics/border-lava-cracks.tsx by `npm run cosmetics:svg`,
-- shipped in public/cosmetics and listed in src/lib/players/shipped-art.ts
-- (twinned at mobile/src/shipped-art.ts), which already draws it by slug.
-- This row change is so every surface that reads the catalogue's file
-- gets the same drawing.
--
-- cosmetics_art_source_check gives each kind exactly its own art: an
-- 'svg' row carries svg_path and no rive_path or html_path, all moved
-- in one statement. Price, rarity, packs, ownership and equips are
-- untouched: what people bought is the same cosmetic, drawn better.

update public.cosmetics
set
  art_kind = 'svg',
  svg_path = '/cosmetics/border-lava-cracks.svg',
  rive_path = null,
  html_path = null
where slug = 'border-lava-cracks';
