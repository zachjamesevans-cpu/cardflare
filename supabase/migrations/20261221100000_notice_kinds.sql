-- A gift says so, and a Have list catching up stays quiet (2026-12-21).
--
-- 1. 'gift-received': a cosmetic somebody bought for you arrived with no
--    notice at all, seen only by opening the Shop. The list below is the
--    referrals migration's (20261208090000) with one kind added. Until
--    this runs the server records a gift under 'referral-reward', so
--    nothing is lost by running it late.
--
-- 2. The Have list used to stop at 200 cards and now holds every card in
--    a binder up for trade, so an owner's older cards are added to
--    player_cards the next time their binders open. Each of those inserts
--    would have told their followers they just picked the card up. The
--    server now stamps such a row with the day the card went into the
--    binder, and a row older than a day is not a pickup.
--
-- Safe to run twice.
begin;

alter table public.notifications
  drop constraint if exists notifications_kind_check;

alter table public.notifications
  add constraint notifications_kind_check
    check (kind in (
      'offer-received',
      'trade-confirmed',
      'early-board',
      'board-open',
      'new-follower',
      'room-flare',
      'message-received',
      'nearby-match',
      'post-comment',
      'store-post',
      'night-match',
      'night-reminder',
      'pages-ready',
      'support-reply',
      'support-new',
      'referral-reward',
      'gift-received'
    ));

create or replace function public.player_cards_note_pickup() returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.created_at < now() - interval '1 day' then
    return new;
  end if;
  perform public.note_binder_pickup(
    (select player_id from public.player_sessions where id = new.player_session_id),
    null,
    new.card_id
  );
  return new;
end;
$$;

revoke all on function public.player_cards_note_pickup() from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.player_cards_note_pickup() from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function public.player_cards_note_pickup() from authenticated;
  end if;
end $$;

commit;
