-- The daily nearby digest's Notifications row (2026-12-26): "3 new
-- matches nearby" over up to three faces and the lead's short line.
-- The push keeps its own words (title and body); the row's count,
-- line and face ids are stored here when the digest is written, so
-- the list can draw the people who were in it. Null for every other
-- notice. See src/lib/nearby/digest-copy.ts and
-- src/lib/notifications/inbox.ts.
--
-- Until this has run the digest still goes in (without meta), and the
-- row works its count and line back from the title and body, with the
-- lead's face alone.
--
-- To roll back (nothing else depends on it):
--   begin;
--   alter table public.notifications drop column if exists meta;
--   commit;

begin;

alter table public.notifications
  add column if not exists meta jsonb;

comment on column public.notifications.meta is
  'What a row draws beyond its words: the nearby digest''s { count, line, faceIds }. Null otherwise.';

commit;
