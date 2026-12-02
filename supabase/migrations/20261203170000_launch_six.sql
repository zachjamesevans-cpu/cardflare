-- Six cosmetics in the shop for launch (2026-12-03).
--
-- The founder: "let's start with 6 total cosmetics for launch. just the
-- items in the fire and ice packs for now, then we can add more later",
-- and "keep all the ones u made... on the back end... that i can 'turn
-- on'". So nothing is deleted: every cosmetic keeps its row, its art and
-- its owners, and a new switch, in_shop, says whether the shop sells it.
-- The admin console flips it per cosmetic (Put in shop / Take out).
--
-- On sale: the Fire & Ice ring, card border and scene of each set. The
-- sets become 3-piece bundles.
begin;

alter table public.cosmetics
  add column if not exists in_shop boolean not null default true;

comment on column public.cosmetics.in_shop is
  'Whether the shop sells it. Off keeps it live for everyone who owns it.';

update public.cosmetics
set in_shop = slug in (
  'ring-inferno', 'border-lava-cracks', 'scene-falling-embers',
  'ring-frozen', 'border-ice', 'scene-snow'
);

update public.shop_bundles
set items = array['ring-inferno', 'border-lava-cracks', 'scene-falling-embers'],
    tagline = 'Ring, card border and scene. Everything on fire.',
    price_embers = 1500
where slug = 'inferno-set';

update public.shop_bundles
set items = array['ring-frozen', 'border-ice', 'scene-snow'],
    tagline = 'Ring, card border and scene. Everything frozen.',
    price_embers = 1500
where slug = 'frost-set';

commit;
