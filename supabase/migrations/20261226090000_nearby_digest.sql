-- The daily nearby digest (2026-12-25): one push a day, at six in the
-- evening where the player is, about what is new near them, instead of
-- a push per nearby match. See src/lib/notifications/nearby-digest.ts.
--
-- One more notice kind, 'nearby-digest'. Nothing else: the digest's own
-- notice is the "last digest" marker (its dedupe key names the player's
-- local day, nearby-digest:<player>:<yyyy-mm-dd>), so there is no
-- column to keep in step. Until this has run the code records the
-- digest as a 'nearby-match' notice under the same key, so a day is
-- still sent at most once.
--
-- To roll back (nothing else depends on it):
--   begin;
--   update public.notifications set kind = 'nearby-match' where kind = 'nearby-digest';
--   alter table public.notifications drop constraint if exists notifications_kind_check;
--   alter table public.notifications add constraint notifications_kind_check
--     check (kind in (
--       'offer-received', 'trade-confirmed', 'early-board', 'board-open',
--       'new-follower', 'room-flare', 'message-received', 'nearby-match',
--       'post-comment', 'store-post', 'night-match', 'night-reminder',
--       'pages-ready', 'support-reply', 'support-new', 'referral-reward',
--       'gift-received', 'store-reply'
--     ));
--   commit;

begin;

-- The list is 20261225090000_store_inbox.sql's with 'nearby-digest' added.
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
      'gift-received',
      'store-reply',
      'nearby-digest'
    ));

commit;
