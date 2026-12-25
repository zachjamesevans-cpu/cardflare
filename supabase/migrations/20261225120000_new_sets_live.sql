-- The four drawn sets go on sale (2026-12-25).
--
-- The founder: "add all those cosmetics to the shop. the new ones we
-- worked on." Five Mana Gems, Heartbeat, Starfall and Storm landed as
-- drafts (20261216110000, 20261217090000, 20261217100000,
-- 20261217110000), each piece and each set waiting for the founder to
-- make it live. This makes every one of them on sale now: live, in the
-- shop, and released (no future release time). Prices are untouched;
-- they were set by rarity in those migrations.
--
-- On sale is onSaleNow (src/lib/shop/shop-rules.ts): status 'live',
-- in_shop not false, release_at null or past.
--
-- To roll back: set status = 'draft' on the same slugs.
--
-- Safe to run twice.

begin;

update public.cosmetics
set status = 'live', in_shop = true, release_at = null
where slug in (
  -- Five Mana Gems
  'border-white-pearl', 'border-sapphire', 'border-obsidian', 'border-ruby', 'border-emerald',
  -- Heartbeat
  'pattern-hearts', 'anim-heart-particles', 'ring-heart', 'aura-hearts',
  -- Starfall
  'pattern-star-shapes', 'anim-floating-stars', 'border-starfield', 'ring-starfield',
  'aura-stars', 'scene-shooting-stars',
  -- Storm
  'border-lightning', 'ring-electric', 'aura-static', 'bg-lightning-storm',
  'pattern-lightning', 'anim-electric-arcs'
);

update public.shop_bundles
set status = 'live', release_at = null
where slug in ('five-mana-gems', 'heartbeat-set', 'starfall-set', 'storm-set');

commit;

-- What is on sale now, to read back after running.
select 'set' as what, slug, name, status, null::boolean as in_shop, price_embers as embers
from public.shop_bundles
where slug in ('five-mana-gems', 'heartbeat-set', 'starfall-set', 'storm-set')
union all
select 'piece', slug, name, status, in_shop, cost_embers
from public.cosmetics
where slug in (
  'border-white-pearl', 'border-sapphire', 'border-obsidian', 'border-ruby', 'border-emerald',
  'pattern-hearts', 'anim-heart-particles', 'ring-heart', 'aura-hearts',
  'pattern-star-shapes', 'anim-floating-stars', 'border-starfield', 'ring-starfield',
  'aura-stars', 'scene-shooting-stars',
  'border-lightning', 'ring-electric', 'aura-static', 'bg-lightning-storm',
  'pattern-lightning', 'anim-electric-arcs'
)
order by what desc, slug;
