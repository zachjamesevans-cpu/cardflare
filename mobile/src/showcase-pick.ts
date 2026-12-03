import { useSyncExternalStore } from "react";

import { onSignedOut, type ShowcaseCard } from "./api";

/**
 * Cards put on the Showcase ahead of the server, in the app.
 *
 * The founder (2026-12-02): "when clicking add card to showcase, it
 * takes like 3 seconds for it to load. can u make it more instant, even
 * before the server actually puts it there?" So "Add to showcase" on
 * the Card screen (screens/card.tsx, opened with `showcase: true` from
 * the Showcase's Add a card) lays the card here and closes straight
 * back onto the profile; the grid (showcase-grid.tsx) draws it at once,
 * in its printing's art and no dress, while the write runs behind it.
 * The write's answer gives it the server's id, under the same React
 * key, so nothing redraws; a refusal (full, already there, the network)
 * takes it back off and says why. The profile is not read again.
 *
 * The add and the grid are two screens apart, so this lives in the
 * module, not in either component. The website keeps the same store
 * (src/lib/players/showcase-pending.ts).
 */

export interface PendingAdd {
  /** The tile's React key, from the tap until the card leaves the grid. */
  key: string;
  /** The card as drawn. Its `id` is `key` until the server answers. */
  card: ShowcaseCard;
  /** True until the write lands. */
  saving: boolean;
}

interface Pending {
  adds: readonly PendingAdd[];
  /** The last refusal, in SHOWCASE_WORDS, shown under the grid. */
  failed: string | null;
  /** Bumped when the profile must be read again to show an add. */
  reread: number;
}

let state: Pending = { adds: [], failed: null, reread: 0 };
const listeners = new Set<() => void>();
/* A server id -> the key its tile was first drawn under. */
const keys = new Map<string, string>();
let counter = 0;

function set(next: Pending): void {
  state = next;
  for (const listener of listeners) listener();
}

/* Cards on their way up belong to the account that put them there:
   signing out drops them, so the next account's showcase never draws
   them. */
onSignedOut(() => {
  keys.clear();
  set({ adds: [], failed: null, reread: 0 });
});

/**
 * Puts a card up on screen. Null when this very art is already on its
 * way up: a second tap never sends a second write.
 */
export function beginShowcaseAdd(card: Omit<ShowcaseCard, "id">): string | null {
  const inFlight = state.adds.some(
    (add) =>
      add.saving &&
      add.card.cardId === card.cardId &&
      add.card.printingId === card.printingId,
  );
  if (inFlight) return null;
  counter += 1;
  const key = `showcase-pending-${counter}`;
  set({
    ...state,
    adds: [...state.adds, { key, card: { ...card, id: key }, saving: true }],
    failed: null,
  });
  return key;
}

/** The write landed: the card takes the server's id, same tile. */
export function settleShowcaseAdd(key: string, id: string): void {
  keys.set(id, key);
  set({
    ...state,
    adds: state.adds.map((add) =>
      add.key === key ? { ...add, card: { ...add.card, id }, saving: false } : add,
    ),
  });
}

/** The write was refused: the card comes back off, and why is said. */
export function failShowcaseAdd(key: string, message: string): void {
  set({ ...state, adds: state.adds.filter((add) => add.key !== key), failed: message });
}

/**
 * The write landed on a server too old to name the new row: the card
 * comes off this list and the profile is read again to show it, the
 * way every add worked before.
 */
export function rereadShowcaseAdd(key: string): void {
  set({
    ...state,
    adds: state.adds.filter((add) => add.key !== key),
    reread: state.reread + 1,
  });
}

/** Taken off the showcase: never laid back over a fresh read. */
export function forgetShowcaseCard(id: string): void {
  if (!state.adds.some((add) => add.card.id === id)) return;
  set({ ...state, adds: state.adds.filter((add) => add.card.id !== id) });
}

export function clearShowcaseFailed(): void {
  if (state.failed !== null) set({ ...state, failed: null });
}

/** A tile's React key: the one it was first drawn under. */
export function showcaseTileKey(id: string): string {
  return keys.get(id) ?? id;
}

/** Landed adds the cards given do not have yet, after them. */
export function withSettled(
  cards: readonly ShowcaseCard[],
  adds: readonly PendingAdd[],
): ShowcaseCard[] {
  const have = new Set(cards.map((card) => card.id));
  const more = adds
    .filter((add) => !add.saving && !have.has(add.card.id))
    .map((add) => add.card);
  return more.length > 0 ? [...cards, ...more] : [...cards];
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const read = () => state;

export function useShowcasePending(): Pending {
  return useSyncExternalStore(subscribe, read, read);
}
