-- The four drawn sets get their App Store products (2026-12-25).
--
-- Created in App Store Connect as non-consumables at $9.99, the way
-- 20261216090000_set_products.sql linked Flame-Flame and Frost:
--
--   five-mana-gems   gg.cardflare.app.set.gems
--   heartbeat-set    gg.cardflare.app.set.heartbeat
--   starfall-set     gg.cardflare.app.set.starfall
--   storm-set        gg.cardflare.app.set.storm
--
-- With a product id (and price_cents 999, set when the sets were seeded)
-- a set shows its $9.99 on an iPhone beside its Embers price
-- (bundleMoneyFor). Apple sells them only once they are approved, with
-- the next app version: until then StoreKit returns no product and the
-- app offers Embers alone.
--
-- To roll back: set apple_product_id = null on the same slugs.
--
-- Safe to run twice.

begin;

update public.shop_bundles set apple_product_id = 'gg.cardflare.app.set.gems'
where slug = 'five-mana-gems';
update public.shop_bundles set apple_product_id = 'gg.cardflare.app.set.heartbeat'
where slug = 'heartbeat-set';
update public.shop_bundles set apple_product_id = 'gg.cardflare.app.set.starfall'
where slug = 'starfall-set';
update public.shop_bundles set apple_product_id = 'gg.cardflare.app.set.storm'
where slug = 'storm-set';

commit;

select slug, name, apple_product_id, price_cents
from public.shop_bundles
where slug in ('inferno-set', 'frost-set', 'five-mana-gems', 'heartbeat-set', 'starfall-set', 'storm-set')
order by slug;
