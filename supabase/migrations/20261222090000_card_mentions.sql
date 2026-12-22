-- Card mentions (experiment, 2026-12-22): "@Roronoa Zoro" in a Flare
-- comment or a message, tied to the exact card and printing picked.
--
-- The text stays as it is, readable everywhere. Beside it, an optional
-- list of the mentions in the order they appear:
--   [{ "label": "Roronoa Zoro (AA)", "cardId": "<uuid>", "printingId": "<uuid>|null" }]
-- The server writes only what src/lib/cards/card-mentions.ts
-- `cleanMentions` keeps (labels the text contains, uuids, at most 10).
-- Null on every row written before, and on any row without a mention.
--
-- Backward compatible: nullable, no default rewrite of old rows, and the
-- code reads and writes without the column until this has run.

begin;

alter table public.flare_post_comments
  add column if not exists mentions jsonb;

alter table public.flare_messages
  add column if not exists mentions jsonb;

alter table public.flare_post_comments
  drop constraint if exists flare_post_comments_mentions_shape;
alter table public.flare_post_comments
  add constraint flare_post_comments_mentions_shape check (
    mentions is null
    or (jsonb_typeof(mentions) = 'array' and jsonb_array_length(mentions) <= 10)
  );

alter table public.flare_messages
  drop constraint if exists flare_messages_mentions_shape;
alter table public.flare_messages
  add constraint flare_messages_mentions_shape check (
    mentions is null
    or (jsonb_typeof(mentions) = 'array' and jsonb_array_length(mentions) <= 10)
  );

comment on column public.flare_post_comments.mentions is
  'Cards mentioned in body, in order: label, cardId, printingId (card-mentions.ts).';
comment on column public.flare_messages.mentions is
  'Cards mentioned in body, in order: label, cardId, printingId (card-mentions.ts).';

commit;
