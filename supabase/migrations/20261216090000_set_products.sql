-- Each set is its own App Store product (2026-12-16).
--
-- Apple turned the first submission back: its reviewer could not find
-- the six shared price-point products, and the founder: "it didn't feel
-- super premium to click on the iap and it said something like '.99
-- purchase'". So a set is sold for money as its OWN non-consumable,
-- named for the set in App Store Connect, and a single piece is Embers
-- only (src/lib/shop/shop-rules.ts). A set with no product here is
-- Embers only on both platforms.
--
-- The product id is Apple's and can never be reused once created, so
-- it is unique here and shaped like the ones in App Store Connect.
begin;

alter table public.shop_bundles
  add column if not exists apple_product_id text unique
    check (apple_product_id is null or apple_product_id ~ '^gg\.cardflare\.app\.set\.[a-z0-9.]+$');

update public.shop_bundles set apple_product_id = 'gg.cardflare.app.set.inferno'
  where slug = 'inferno-set';
update public.shop_bundles set apple_product_id = 'gg.cardflare.app.set.frost'
  where slug = 'frost-set';

commit;
