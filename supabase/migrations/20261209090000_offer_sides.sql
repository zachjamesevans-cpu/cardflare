-- Two-sided offers and cards sent to a chat (2026-12-03).
--
-- The founder: an offer says who gets what. "You give" (cards from your
-- own binders) and "You get" (cards from their binders, or any card in
-- the catalogue, asked for). In the chat the offer's card shows two
-- rows: "<Name> gives" and "<Other> gives".
--
-- A message already carries its cards in order (card_ids). This says
-- where the line falls between the two sides: the first give_count
-- cards are what the SENDER gives, the rest what they get. Null on
-- every other message and on every offer sent before this, which keep
-- drawing as one row.
--
-- trade_offers needs nothing: its two lists are jsonb, and a catalogue
-- card asked for is a line { cardId, printingId, quantity } beside the
-- binder entries { entryId, quantity } they already hold.
--
-- Additive and safe before the deploy: the server writes give_count
-- only when it can, and reads messages without it when it is missing.
begin;

alter table public.flare_messages
  add column if not exists give_count smallint;

alter table public.flare_messages
  drop constraint if exists flare_messages_give_count_range;
alter table public.flare_messages
  add constraint flare_messages_give_count_range
  check (give_count is null or (give_count >= 0 and give_count <= coalesce(cardinality(card_ids), 0)));

comment on column public.flare_messages.give_count is
  'A two-sided offer step: how many of card_ids, from the first, the sender gives; the rest they get.';

commit;
