-- Inferno and Frozen become drawings (2026-12-03).
--
-- The founder, on the Fire & Ice drop: "i think the flame and frost
-- rings around the avatar are kinda meh. they're just rotating colored
-- circles basically... discord has full wraps around the profile pic,
-- and sometimes obstructs them. make them both better".
--
-- Both were CSS art: a conic-gradient band that spins
-- (.cfa-ring-inferno / .cfa-ring-frozen). They are now illustrated,
-- self-animating SVG decorations generated from src/cosmetics/*.tsx by
-- `npm run cosmetics:svg` and shipped in public/cosmetics, the same way
-- ring-lightning is. They are the "wrap rings" of
-- src/lib/players/wrap-rings.ts: the only worn rings allowed onto the
-- picture's outer rim (never its middle).
--
-- cosmetics_art_source_check (20260914090000_cosmetic_html_art.sql)
-- gives each kind exactly its own art: an 'svg' row carries svg_path
-- and no rive_path or html_path. Both columns move in one statement, so
-- the row is never checked half-switched. Price, rarity, the drop,
-- ownership and equips are untouched: what people bought is the same
-- cosmetic, drawn better.

update public.cosmetics
set
  art_kind = 'svg',
  svg_path = case slug
    when 'ring-inferno' then '/cosmetics/ring-inferno.svg'
    when 'ring-frozen' then '/cosmetics/ring-frozen.svg'
  end,
  rive_path = null,
  html_path = null
where slug in ('ring-inferno', 'ring-frozen');
