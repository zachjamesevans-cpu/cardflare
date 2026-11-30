/**
 * Everything a trade room has to explain, behind the ? at its top. The
 * founder (2026-11-29): "consolidate all of the information of a trade
 * room into that question mark thing", then of the first try, a long
 * scroll through every game: "this needs to go down to like 20% of
 * this", then "delete the 'first tournament' thing and all that text
 * below it." So: the room, in four lines.
 *
 * Free of imports so the app carries a word-for-word twin
 * (mobile/src/room-help-copy.ts).
 */

export const ROOM_HELP_LABEL = "How the trade room works";

export const ROOM_HELP_TITLE = "How the trade room works";

export const ROOM_HELP_LINES: readonly string[] = [
  "Open cardflare in the store and you're in, with your Flares on the board.",
  "Tap a card on the board to offer a trade.",
  "Confirm a trade with the QR code in your chat. You both earn Embers.",
  "1 Ember a day for showing up, 5 at Ultra stores, and 2 more if you start the room.",
];
