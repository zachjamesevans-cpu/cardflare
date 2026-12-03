-- Referrals (2026-12-08). A player shares cardflare.gg/i/<handle>; a
-- friend who signs up with it (or types the @handle, or adds it in
-- Settings within 7 days) is their invitee. Once the invitee is set up,
-- both get 50 Embers, once. The rules live in
-- src/lib/players/referral-rules.ts (twinned at mobile/src/referral-rules.ts);
-- src/lib/players/referrals.ts reads and writes these tables.
--
-- Additive only and safe to run twice: run it before or after the code
-- deploys. Until it has run, the code reads "no referrals" and shows
-- nothing it cannot finish.

begin;

-- 1. Who invited whom. One inviter per invitee, ever (the unique index),
--    and never yourself (the check). Both ends cascade with the account:
--    deleting either player removes the row, and Embers already paid stay
--    paid (the ledger is never touched by a deletion).
create table if not exists public.referrals (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  inviter_id uuid not null references public.players (id) on delete cascade,
  invitee_id uuid not null references public.players (id) on delete cascade,
  -- How it was made: at sign-up (link, cookie or typed @handle) or added
  -- later from Settings or an invite link.
  source text not null default 'signup',
  -- When the invitee first met every rule. Null until then.
  qualified_at timestamptz,
  -- When both sides were paid. Null until then.
  rewarded_at timestamptz,
  constraint referrals_not_self check (inviter_id <> invitee_id)
);

alter table public.referrals
  drop constraint if exists referrals_source_check;
alter table public.referrals
  add constraint referrals_source_check check (source in ('signup', 'later'));

create unique index if not exists referrals_invitee_idx
  on public.referrals (invitee_id);
create index if not exists referrals_inviter_idx
  on public.referrals (inviter_id, created_at desc);

alter table public.referrals enable row level security;

-- 2. The days a player used cardflare, one row per UTC day, written on
--    the first signed-in visit of the day (idempotent by the primary
--    key). Read for "3 different days in the first 14" and for the
--    Feed's invite card.
create table if not exists public.player_active_days (
  player_id uuid not null references public.players (id) on delete cascade,
  day date not null,
  primary key (player_id, day)
);

alter table public.player_active_days enable row level security;

-- Service role only, like every table here: no policies, and nothing
-- granted to the public roles.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on public.referrals from anon;
    revoke all on public.player_active_days from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on public.referrals from authenticated;
    revoke all on public.player_active_days from authenticated;
  end if;
end
$$;

-- 3. The Feed's "Know other collectors?" card, closed for good.
alter table public.players
  add column if not exists referral_popup_seen_at timestamptz;

-- 4. The notice both players get when a referral pays. Every earlier
--    kind is kept.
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
      'referral-reward'
    ));

-- 5. Paying a referral, once, inside the inviter's monthly limit.
--
-- The Embers go through grant_embers, so they land on the spendable
-- balance only (reason 'grant', earned_delta 0): like the welcome gift,
-- a referral is not trading and does not move the badge. Each side's
-- ledger ref is unique ('referral:<invitee_id>:inviter' and
-- ':invitee'), so a second call can never pay twice.
--
-- The monthly limit counts the inviter's referral ledger rows in the
-- current UTC calendar month, under a lock on the inviter's player row,
-- so two payouts at the same moment cannot both squeeze under it. A
-- referral over the limit stays qualified and pays on the first check
-- in a later month.
--
-- Answers: 'paid', 'already', 'capped', 'not-qualified' or 'missing'.
create or replace function public.pay_referral(
  target_referral uuid,
  amount integer,
  monthly_cap integer
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  r public.referrals%rowtype;
  paid_this_month integer;
begin
  select * into r from public.referrals where id = target_referral for update;
  if not found then
    return 'missing';
  end if;
  if r.rewarded_at is not null then
    return 'already';
  end if;
  if r.qualified_at is null then
    return 'not-qualified';
  end if;

  perform 1 from public.players where id = r.inviter_id for update;

  select count(*) into paid_this_month
    from public.ember_ledger
   where player_id = r.inviter_id
     and ref like 'referral:%:inviter'
     and created_at >= (date_trunc('month', now() at time zone 'utc') at time zone 'utc');

  if paid_this_month >= monthly_cap then
    return 'capped';
  end if;

  update public.referrals set rewarded_at = now() where id = r.id;

  perform public.grant_embers(
    r.inviter_id, amount, 'referral:' || r.invitee_id::text || ':inviter', 'Referral'
  );
  perform public.grant_embers(
    r.invitee_id, amount, 'referral:' || r.invitee_id::text || ':invitee', 'Referral'
  );

  return 'paid';
end;
$function$;

revoke all on function public.pay_referral(uuid, integer, integer) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.pay_referral(uuid, integer, integer) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function public.pay_referral(uuid, integer, integer) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.pay_referral(uuid, integer, integer) to service_role;
  end if;
end
$$;

commit;
