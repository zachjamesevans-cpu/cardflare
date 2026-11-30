-- "Show me in rooms when I'm at a store": the switch for being seated in
-- a store's room by being there (2026-11-29). On by default. Off, the
-- check-in still pays the day's Embers, but the account is not put on
-- the room's roster and its Flares do not go up on the room's board.
-- Additive: nothing already stored changes.

alter table public.players
  add column if not exists show_in_rooms boolean not null default true;

comment on column public.players.show_in_rooms is
  'Whether being at a store puts this account in its room automatically. Off, the check-in still pays Embers. On by default.';
