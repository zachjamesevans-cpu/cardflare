-- Each showcase card can wear its own catalogue border, holo and
-- animation (2026-12-02).
--
-- The founder made the Showcase the profile's first tab and asked for
-- "an easy way to apply the card borders and holos and stuff". A card's
-- own picks live here, one key per kind a card can wear:
--
--   {"border": "border-ice", "pattern": null}
--
-- A key that is absent follows the profile's own equip of that kind; a
-- key set to null is a deliberate None. Apply to all clears the column
-- back to '{}' after making the picks the profile's.
--
-- Additive only: every existing card starts at '{}', which draws exactly
-- what it drew before.
begin;

alter table public.player_showcase
  add column if not exists dress jsonb not null default '{}'::jsonb;

alter table public.player_showcase
  drop constraint if exists player_showcase_dress_object;

alter table public.player_showcase
  add constraint player_showcase_dress_object
    check (jsonb_typeof(dress) = 'object');

comment on column public.player_showcase.dress is
  'This card''s own border/pattern/animation slugs. Absent key: the profile''s equip. Null: none.';

commit;
