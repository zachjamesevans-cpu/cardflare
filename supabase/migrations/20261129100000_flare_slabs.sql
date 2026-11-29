-- A graded card on a Flare.
--
-- The founder (2026-11-29): "card shows have a ton of slabs", and "i
-- don't want this to be some app for slab ppl who are just collectors."
-- So it is two quiet columns on the card you have, set from the card
-- itself ("Graded?" under your own card) and shown as a small "PSA 10".
-- The same shape as vendor_inventory's slab: a grader's short name and a
-- grade of 1-10 in half steps, or no grade for a case marked Authentic.
--
-- Only on a showcase (a card you have): a want is any copy, and asking
-- for a grade is a different feature nobody has asked for. Additive and
-- nullable, so nothing already posted changes.

alter table public.flares
  add column if not exists grader text,
  add column if not exists grade numeric(3, 1);

alter table public.flares
  add constraint flares_grader_shape
    check (grader is null or grader ~ '^[A-Z]{2,8}$'),
  add constraint flares_grade_steps
    check (grade is null or (grade >= 1 and grade <= 10 and grade * 2 = floor(grade * 2))),
  add constraint flares_grade_needs_grader
    check (grade is null or grader is not null),
  add constraint flares_slab_on_showcase
    check (grader is null or intent = 'showcase');

comment on column public.flares.grader is
  'The grading company of a slabbed card you have (PSA, BGS, CGC, SGC, TAG); null is a raw card. Showcase only.';
comment on column public.flares.grade is
  'The slab''s grade, 1-10 in half steps; null with a grader is a case marked Authentic.';
