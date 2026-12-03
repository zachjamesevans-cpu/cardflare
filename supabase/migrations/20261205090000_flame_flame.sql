-- The fire set's name (2026-12-05). The founder: "rename the fire
-- collection the "Flame-Flame Collection"" and "3pc frost to Frost
-- Collection". Name only; slug, items and
-- prices stay as they are.
begin;

update public.shop_bundles
set name = 'Flame-Flame Collection'
where slug = 'inferno-set';

update public.shop_bundles
set name = 'Frost Collection'
where slug = 'frost-set';

commit;
