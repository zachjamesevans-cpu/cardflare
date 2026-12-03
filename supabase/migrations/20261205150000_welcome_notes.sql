-- The two notes a new player sees once each (2026-12-05): the shop's
-- welcome popup (+150 Embers) and the founder's note on the Feed.
-- Null until dismissed; src/lib/players/welcome-notes.ts reads and
-- writes them. Only a player the welcome gift was paid to
-- (ember_ledger ref 'welcome:<player_id>') is ever shown either, so no
-- backfill: existing accounts have no welcome row and never qualify.
-- Re-runnable.

alter table public.players
  add column if not exists welcome_shop_seen_at timestamptz,
  add column if not exists founder_note_seen_at timestamptz;
