/**
 * Everything a trade room has to explain, in one place: behind the ?
 * at the top of the room. The founder (2026-11-29): "delete all that
 * text under '1 player' ... try to consolidate all of the information
 * of a trade room into that question mark thing at the top." The room
 * itself says only what is happening; how it works lives here.
 *
 * Free of imports so the app carries a word-for-word twin
 * (mobile/src/room-help-copy.ts). The board's cap is MAX_FLARES
 * (lib/lists/schema.ts); tests/unit/room-help.test.ts holds them equal.
 */

export const ROOM_HELP_LABEL = "How the trade room works";

export const ROOM_HELP_TITLE = "How the trade room works";

export const ROOM_HELP_LINES: readonly string[] = [
  "Being at the store puts you in its room. Open cardflare inside and you are in, with your Flares up on the board.",
  "The board is what everyone here is looking for and has to trade. Tap a card to offer yours.",
  "Your account is one seat here however you got in, so nothing is ever posted twice.",
  "The board holds 100 Flares per player. The rest stay on your list, and the Feed still shows them.",
  "Traded? Confirm it in your chat with the QR code and you both earn Embers.",
  "Checking in pays 1 Ember a day, 5 at CardFlare Ultra stores, and 2 more for starting an empty room.",
  "When the store runs a tournament, its round clocks show at the top of the room.",
];

export const TOURNAMENT_HELP_LINK = "New to tournaments? Read the guide";
