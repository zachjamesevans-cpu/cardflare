-- The store inbox (2026-12-25): a player messages a store from its page
-- and the store's staff answer from the store console, as the store.
-- The store page's "Directions" button becomes "Message" on a claimed
-- store.
--
-- The same shape as the Support inbox (20261130090000_support_inbox.sql):
-- one conversation per player per store, the store answering under its
-- own name. Staff are store_members auth users, not players, so a store
-- line records the auth user who wrote it (sender_user_id); the player
-- only ever sees the store.
--
-- Server only, like player_home_store: RLS on, and nothing granted to
-- anon or authenticated. Every read and write goes through the service
-- role in src/lib/stores/inbox.ts, which checks the player or the
-- store membership first.
--
-- Backward compatible: two new tables and one more notice kind. The
-- code treats missing tables as "no conversations" until this has run.
--
-- To roll back (nothing else depends on it):
--   begin;
--   drop table if exists public.store_messages;
--   drop table if exists public.store_threads;
--   delete from public.notifications where kind = 'store-reply';
--   alter table public.notifications drop constraint if exists notifications_kind_check;
--   alter table public.notifications add constraint notifications_kind_check
--     check (kind in (
--       'offer-received', 'trade-confirmed', 'early-board', 'board-open',
--       'new-follower', 'room-flare', 'message-received', 'nearby-match',
--       'post-comment', 'store-post', 'night-match', 'night-reminder',
--       'pages-ready', 'support-reply', 'support-new', 'referral-reward',
--       'gift-received'
--     ));
--   commit;

begin;

create table if not exists public.store_threads (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  player_id uuid not null references public.players (id) on delete cascade,
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),

  constraint store_threads_one_per_player unique (store_id, player_id)
);

comment on table public.store_threads is
  'One conversation between a player and a store. Server only.';

create index if not exists store_threads_store_recent
  on public.store_threads (store_id, last_message_at desc);

create index if not exists store_threads_player_recent
  on public.store_threads (player_id, last_message_at desc);

create table if not exists public.store_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.store_threads (id) on delete cascade,
  created_at timestamptz not null default now(),
  /* Said by the store (any of its staff) or by the player. */
  from_store boolean not null default false,
  /* The staff auth user behind a store line. Null for the player's own. */
  sender_user_id uuid,
  body text not null,
  /* When the other side read it. Null is unread. */
  read_at timestamptz,

  constraint store_messages_body_bounded
    check (char_length(btrim(body)) between 1 and 2000)
);

comment on table public.store_messages is
  'One message between a player and a store. read_at is the other side reading it. Server only.';

create index if not exists store_messages_thread
  on public.store_messages (thread_id, created_at);

alter table public.store_threads enable row level security;
alter table public.store_messages enable row level security;

revoke all on public.store_threads from anon;
revoke all on public.store_threads from authenticated;
revoke all on public.store_messages from anon;
revoke all on public.store_messages from authenticated;

-- One more notice: a store answered you. The list is
-- 20261221100000_notice_kinds.sql's with 'store-reply' added.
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
      'store-reply'
    ));

commit;
