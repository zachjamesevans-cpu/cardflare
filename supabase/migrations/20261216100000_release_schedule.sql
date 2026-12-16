-- Scheduled releases for cosmetics and sets (2026-12-16).
--
-- The founder: "see cosmetics in admin panel and schedule them to be
-- released". A cosmetic or a set can now be set live ahead of time with
-- a moment it opens: the shop sells it only once it is live, switched on
-- (in_shop, for a cosmetic) AND that moment has passed. Null means "as
-- soon as it is live", which is every row today, so nothing on sale
-- changes when this runs. Owners keep what they own either way.
--
-- The rule lives in releasedBy (src/lib/shop/shop-rules.ts); the console
-- at /admin/packs sets and clears the moment. Stored as an instant
-- (timestamptz, UTC); the console shows it in the browser's own time.
--
-- Safe to run twice.
begin;

alter table public.cosmetics
  add column if not exists release_at timestamptz null;

alter table public.shop_bundles
  add column if not exists release_at timestamptz null;

commit;
