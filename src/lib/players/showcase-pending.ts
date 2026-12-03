import { useSyncExternalStore } from "react";

import type { ShowcaseCard } from "@/lib/players/profile";

/**
 * Cards put on the Showcase ahead of the server.
 *
 * The founder (2026-12-02): "when clicking add card to showcase, it
 * takes like 3 seconds for it to load. can u make it more instant, even
 * before the server actually puts it there?" So "Add to showcase" on a
 * card's view (add-to-showcase-button.tsx) lays the card here and goes
 * straight back to the profile; the grid (showcase-dress.tsx) draws it
 * at once, in its printing's art and no dress, while the write runs
 * behind it. The write's answer gives it the server's id, under the
 * same React key, so nothing redraws; a refusal (full, already there,
 * the network) takes it back off and says why.
 *
 * The add and the grid are two pages apart, so this lives in the
 * module, not in either component. The app keeps the same store
 * (mobile/src/showcase-pick.ts).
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
}

let state: Pending = { adds: [], failed: null };
const listeners = new Set<() => void>();
/* A server id -> the key its tile was first drawn under. */
const keys = new Map<string, string>();
let counter = 0;

function set(next: Pending): void {
  state = next;
  for (const listener of listeners) listener();
}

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
  set({ adds: state.adds.filter((add) => add.key !== key), failed: message });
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
