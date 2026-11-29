-- A trade confirmed face to face.
--
-- The founder (2026-11-29): "we need a better way to confirm trades",
-- then yes to a QR handshake: the side who said "We traded" shows a
-- code that changes every 30 seconds, the other side scans it, and the
-- trade is confirmed on the spot. A scanned trade pays full Embers; a
-- trade confirmed by two taps alone pays a little (ember-rules.ts).
--
-- One nullable column, set once, when the code was scanned. Additive,
-- so nothing already recorded changes.

alter table public.trades
  add column if not exists in_person_at timestamptz;

comment on column public.trades.in_person_at is
  'When the other side scanned this trade''s handshake code, face to face. Null for a trade confirmed by taps alone.';
