import { useSyncExternalStore } from "react";

/* Types only: demo-server.ts reads this module, and api.ts reads
   demo-server.ts, so a value import from api.ts here would be a cycle
   that runs before api.ts has finished loading. */
import type { TradeOfferLine } from "./api";
import { CHAT_CARDS_MAX } from "./chat-cards-copy";

/**
 * THE CARDS PICKED FROM A CONVERSATION'S "+" (2026-12-03).
 *
 * The founder: a "+" left of the message box opens Binders and Search
 * for a card; several cards can be picked from either, piling up in one
 * tray, and then "Send to chat" talks about them or "Offer" starts a
 * trade with them. The picker, the Card screen's "Add to your picks"
 * and the offer's review are three screens apart, so the picks live
 * here, in the module, the way showcase-pick.ts keeps the Showcase's.
 *
 * Three piles, one per thing being filled:
 *   tray - what the "+" picked, before choosing Send to chat or Offer;
 *   give - the review's "You give": cards in YOUR binders only;
 *   get  - the review's "You get": their binders, their Flares, or any
 *          card in the catalogue (asked for).
 * `target` says which pile a pick lands in. The server checks the same
 * rule again (src/lib/trades/offer-lines.ts): only your own binder
 * entries go on "You give".
 */

export type PickTarget = "tray" | "give" | "get";

export interface PickedCard {
  /** One per card: the binder entry, or `catalogue:<card>:<printing|any>`. */
  key: string;
  cardId: string;
  printingId: string | null;
  name: string;
  number: string;
  imageUrl: string | null;
  /** The binder entry it came from; null for a catalogue card. */
  entryId: string | null;
  /** Whose binder: yours, theirs, or null for the catalogue (a Flare too). */
  from: "you" | "them" | null;
  quantity: number;
  /** The most copies the line allows: what the binder holds. */
  max: number;
}

interface State {
  threadId: string | null;
  target: PickTarget;
  tray: readonly PickedCard[];
  give: readonly PickedCard[];
  get: readonly PickedCard[];
  /** What was typed in the box when the "+" opened: the share's note. */
  note: string | null;
  /** Set once "Send to chat" landed, so the conversation clears its box. */
  shared: number;
}

const EMPTY: State = {
  threadId: null,
  target: "tray",
  tray: [],
  give: [],
  get: [],
  note: null,
  shared: 0,
};

let state: State = EMPTY;
const listeners = new Set<() => void>();
function set(next: State): void {
  state = next;
  for (const listener of listeners) listener();
}

export function catalogueKey(cardId: string, printingId: string | null): string {
  return `catalogue:${cardId}:${printingId ?? "any"}`;
}

/**
 * Start picking in a conversation: every pile fresh, so nothing from
 * another conversation (or another account on this phone) rides along.
 */
export function beginChatPick(threadId: string, note: string | null): void {
  set({ ...EMPTY, threadId, note, shared: state.shared });
}

/** Which pile the next pick lands in. */
export function pickInto(target: PickTarget): void {
  set({ ...state, target });
}

export function chatPick(): State {
  return state;
}

export function useChatPick(): State {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}

/** The pile being filled. */
const pile = (target: PickTarget = state.target) => state[target];

export function isPicked(key: string, target: PickTarget = state.target): boolean {
  return pile(target).some((card) => card.key === key);
}

/**
 * A card into the pile being filled, or out of it when already there.
 * A catalogue card never lands on "You give". Answers whether it is in.
 */
export function togglePick(
  card: PickedCard,
  target: PickTarget = state.target,
): boolean {
  if (target === "give" && card.from !== "you") return false;
  const list = pile(target);
  if (list.some((entry) => entry.key === card.key)) {
    set({ ...state, [target]: list.filter((entry) => entry.key !== card.key) });
    return false;
  }
  if (list.length >= CHAT_CARDS_MAX) return false;
  set({
    ...state,
    [target]: [...list, { ...card, quantity: Math.max(1, card.quantity) }],
  });
  return true;
}

/** A card into the pile (no toggle): the Card screen's "Add to your picks". */
export function addPick(card: PickedCard, target: PickTarget = state.target): void {
  if (isPicked(card.key, target)) return;
  togglePick(card, target);
}

export function removePick(key: string, target: PickTarget): void {
  set({ ...state, [target]: pile(target).filter((card) => card.key !== key) });
}

export function setPickQuantity(
  key: string,
  target: PickTarget,
  quantity: number,
): void {
  set({
    ...state,
    [target]: pile(target).map((card) =>
      card.key === key
        ? { ...card, quantity: Math.max(1, Math.min(card.max, Math.round(quantity))) }
        : card,
    ),
  });
}

/**
 * "Offer" from the tray: your binder cards go on "You give", every other
 * card (the catalogue, their binders) on "You get".
 */
export function trayToOffer(): void {
  const give = state.tray.filter((card) => card.from === "you");
  const get = state.tray.filter((card) => card.from !== "you");
  set({ ...state, target: "give", tray: [], give, get });
}

/** The tray as "Send to chat" sends it, and the note typed before it. */
export function trayToShare(): { cardId: string; printingId: string | null }[] {
  return state.tray.map((card) => ({
    cardId: card.cardId,
    printingId: card.printingId,
  }));
}

/** "Send to chat" landed: the tray empties and the box is told. */
export function shareSent(): void {
  set({ ...state, tray: [], note: null, shared: state.shared + 1 });
}

/** The offer went: every pile empties. */
export function offerSent(): void {
  set({ ...EMPTY, threadId: state.threadId, shared: state.shared });
}

/** A picked card as the server's offer line. */
export function lineOf(card: PickedCard): TradeOfferLine {
  return card.entryId
    ? { entryId: card.entryId, quantity: card.quantity }
    : { cardId: card.cardId, printingId: card.printingId, quantity: card.quantity };
}

/* The faces of cards sent by key, for demo mode, which has no server
   to read a binder entry's name and art from (demo-server.ts). */
const faces = new Map<string, PickedCard>();

/** Remembers how these cards look, by entry: demo mode draws them. */
export function noteFaces(cards: readonly PickedCard[]): void {
  for (const card of cards) faces.set(card.entryId ?? card.key, card);
}

/** A card remembered by `noteFaces`, by its entry or key. */
export function faceOf(key: string): PickedCard | null {
  return faces.get(key) ?? null;
}
