import "server-only";

import { roomTimersForStore } from "@/lib/event-hub/room-timers";
import type { RoomTimerWire } from "@/lib/event-hub/room-timer-wire";
import { isValidJoinCode, normalizeJoinCode } from "@/lib/events/join-code";
import { resolveCode } from "@/lib/events/rooms";
import { boardReadable, roomPhase } from "@/lib/events/schema";
import { listRoomFlares } from "@/lib/lists/repository";

/**
 * A look into a store's trade room from the banner at the top of the
 * app and of Rooms, before walking in. The founder (2026-11-29): "i do
 * like the idea of it still having that banner at the top when you're
 * at a store so you can see the trade room of people's flares. that
 * needs to remain a central point of cf --- seeing the timers in the
 * trade room in app, and the flares of what people are looking for."
 *
 * Read-only and public: the same board anyone can read on the room's
 * own page (rooms/[code] answers a viewer who has not joined with the
 * whole board). Never opens a walk-in room; resolveCode does not.
 */

/** How many cards the strip shows. The room has the rest. */
export const PEEK_CARDS = 8;

export interface PeekCard {
  id: string;
  cardName: string;
  imageUrl: string | null;
  /** "want" is what people are looking for; "showcase" is on offer. */
  intent: "want" | "showcase";
}

export interface StorePeek {
  /** Every open Flare in the room. */
  flareCount: number;
  /** What people are looking for first, newest first, then the rest. */
  cards: PeekCard[];
  /** The tournament clocks, as instants: the phone ticks them. */
  timers: RoomTimerWire[];
}

export const EMPTY_PEEK: StorePeek = { flareCount: 0, cards: [], timers: [] };

export async function storePeek(
  storeId: string,
  rawCode: string,
  /** The viewer's games (room-games.ts): their cards lead the strip. */
  yours: readonly string[] = [],
  /**
   * Wants only, for a store's page seen from anywhere (2026-12-01): what
   * people are looking for says nothing worth stealing; a showcase of
   * what they carry does.
   */
  wantsOnly = false,
): Promise<StorePeek> {
  const code = normalizeJoinCode(rawCode);
  if (!isValidJoinCode(code)) return EMPTY_PEEK;

  const [resolved, timers] = await Promise.all([
    resolveCode(code).catch(() => null),
    roomTimersForStore(storeId).catch(() => [] as RoomTimerWire[]),
  ]);
  const room = resolved?.outcome === "room" ? resolved.room : null;
  if (!room || room.storeId !== storeId || !boardReadable(roomPhase(room))) {
    return { ...EMPTY_PEEK, timers };
  }

  const all = await listRoomFlares(room.id);
  const flares = wantsOnly ? all.filter((entry) => entry.intent === "want") : all;
  /* Your games first, wants before offers within each. */
  const mine = (entry: { game: string | null }) =>
    yours.length === 0 || (entry.game !== null && yours.includes(entry.game));
  const ordered = flares;
  const yoursFirst = ordered.filter(mine);
  const rest = ordered.filter((entry) => !mine(entry));
  const byIntent = (list: typeof flares) => [
    ...list.filter((entry) => entry.intent !== "showcase"),
    ...list.filter((entry) => entry.intent === "showcase"),
  ];

  return {
    flareCount: flares.length,
    cards: [...byIntent(yoursFirst), ...byIntent(rest)]
      .slice(0, PEEK_CARDS)
      .map((entry) => ({
        id: entry.id,
        cardName: entry.cardName,
        imageUrl: entry.imageUrl,
        intent: entry.intent === "showcase" ? "showcase" : "want",
      })),
    timers,
  };
}
