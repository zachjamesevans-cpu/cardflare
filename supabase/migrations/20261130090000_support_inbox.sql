-- CardFlare Support and CardFlare Team: talking to the people who run
-- cardflare, inside the app (2026-11-29).
--
-- The founder: "a way for me to always respond to people ... inbox,
-- support, suggestions". A player has at most one conversation per
-- queue: Support (bugs, trades, people, accounts, anything else) and
-- Suggestions. Accounts with support access read both queues and reply
-- as "CardFlare Support" or "CardFlare Team"; the player never sees who.
-- A conversation can be resolved, and a new message from the player
-- opens it again.
--
-- Its own tables rather than flare_threads: those are between two
-- players about a card, and this is between a player and cardflare.
-- Additive: nothing already stored changes.

alter table public.players
  add column if not exists support_access boolean not null default false;

comment on column public.players.support_access is
  'May read the Support and Suggestions queues and reply as cardflare. Set from the admin panel.';

create table if not exists public.support_threads (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players (id) on delete cascade,
  queue text not null check (queue in ('support', 'suggestions')),
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.players (id) on delete set null
);

comment on table public.support_threads is
  'One conversation per player per queue with cardflare: Support or Suggestions.';

create unique index if not exists support_threads_one_per_queue
  on public.support_threads (player_id, queue);

create index if not exists support_threads_queue_recent
  on public.support_threads (queue, status, last_message_at desc);

create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.support_threads (id) on delete cascade,
  created_at timestamptz not null default now(),
  /* Said by cardflare (any account with support access) or by the player. */
  from_staff boolean not null default false,
  /* Who wrote it. Shown to staff only; the player sees the queue's name. */
  sender_player_id uuid references public.players (id) on delete set null,
  body text not null,
  /* Why the player got in touch, on the message that opened or reopened it. */
  reason text check (
    reason is null
    or reason in ('suggestion', 'bug', 'trade', 'person', 'account', 'report', 'other')
  ),
  /* A bug report's details: app version, device, the screen it came from. */
  context jsonb,
  /* When the other side read it. Null is unread. */
  read_at timestamptz,

  constraint support_messages_body_bounded
    check (char_length(btrim(body)) between 1 and 2000)
);

comment on table public.support_messages is
  'One message in a conversation with cardflare. read_at is the other side reading it.';

create index if not exists support_messages_thread
  on public.support_messages (thread_id, created_at);

alter table public.support_threads enable row level security;
alter table public.support_messages enable row level security;

-- Two new notices: cardflare answered you, and (to staff) somebody wrote in.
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
      'support-new'
    ));
