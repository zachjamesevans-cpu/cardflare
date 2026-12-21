/**
 * Which of a player's Flares and saved wants a card they just received
 * answers, worked out as arithmetic before anything is written. Free of
 * server imports so the rules are tested as rules.
 *
 * A NEED is one card in one printing (or any printing). The same ask can
 * be up in several places at once: on a hunt, on two boards, and as a
 * saved want. Those are one need, so one received copy counts once on
 * each of them. Two hunts that both ask for the card are two asks and
 * share the copies out.
 *
 * Printing aware: a card asked for in one printing is only answered by
 * that printing; an ask for any printing is answered by whichever came.
 * A trade that never said which printing it was answers only the second.
 */

export interface ReceivedCard {
  cardId: string;
  /** The printing that changed hands, or null when nobody said. */
  printingId: string | null;
  copies: number;
}

/** One open want Flare. `requestId` when a hunt line holds its count. */
export interface LookingFlare {
  id: string;
  cardId: string;
  printingId: string | null;
  quantity: number;
  found: number;
  requestId: string | null;
}

/** One hunt line with an open Flare behind it, oldest first. */
export interface LookingRequest {
  id: string;
  cardId: string;
  printingId: string | null;
  needed: number;
  found: number;
}

export interface LookingWant {
  id: string;
  cardId: string;
  printingId: string | null;
  quantity: number;
}

export interface NeedClosure {
  cardId: string;
  /** The printing asked for, null for any. */
  printingId: string | null;
  copies: number;
  /** Copies to count on each hunt line. */
  requests: { id: string; copies: number }[];
  /** Copies to count on each loose Flare. */
  flares: { id: string; copies: number }[];
  /** The saved want, and whether nothing is left of it. */
  want: { id: string; copies: number; clear: boolean } | null;
}

interface Need {
  cardId: string;
  printingId: string | null;
  requests: { id: string; left: number }[];
  flares: { id: string; left: number }[];
  want: LookingWant | null;
  left: number;
  taken: number;
}

const keyOf = (cardId: string, printingId: string | null) =>
  `${cardId}|${printingId ?? ""}`;

export function planClosures(
  received: readonly ReceivedCard[],
  looking: {
    flares: readonly LookingFlare[];
    requests: readonly LookingRequest[];
    wants: readonly LookingWant[];
  },
): NeedClosure[] {
  const needs = new Map<string, Need>();
  const needFor = (cardId: string, printingId: string | null): Need => {
    const key = keyOf(cardId, printingId);
    const seen = needs.get(key);
    if (seen) return seen;
    const made: Need = {
      cardId,
      printingId,
      requests: [],
      flares: [],
      want: null,
      left: 0,
      taken: 0,
    };
    needs.set(key, made);
    return made;
  };

  for (const request of looking.requests) {
    const left = Math.max(0, request.needed - request.found);
    if (left > 0)
      needFor(request.cardId, request.printingId).requests.push({
        id: request.id,
        left,
      });
  }
  for (const flare of looking.flares) {
    if (flare.requestId) continue;
    const left = Math.max(0, flare.quantity - flare.found);
    if (left > 0)
      needFor(flare.cardId, flare.printingId).flares.push({ id: flare.id, left });
  }
  for (const want of looking.wants) {
    needFor(want.cardId, want.printingId).want = want;
  }
  for (const need of needs.values()) {
    const hunted = need.requests.reduce((sum, row) => sum + row.left, 0);
    const posted = Math.max(0, ...need.flares.map((row) => row.left));
    /* Posted somewhere: what is posted says how many are still wanted.
       A saved want speaks for itself only when it stands alone. */
    need.left = Math.max(hunted, posted) || (need.want?.quantity ?? 0);
  }

  /* An unnamed printing can only answer "any", so it is placed first and
     a named one, which has somewhere else to go, does not take its spot. */
  const ordered = [...received].sort(
    (a, b) => Number(a.printingId !== null) - Number(b.printingId !== null),
  );
  for (const card of ordered) {
    let copies = Math.max(0, Math.round(card.copies));
    const keys = card.printingId
      ? [keyOf(card.cardId, card.printingId), keyOf(card.cardId, null)]
      : [keyOf(card.cardId, null)];
    for (const key of keys) {
      const need = needs.get(key);
      if (!need) continue;
      const take = Math.min(copies, need.left);
      need.left -= take;
      need.taken += take;
      copies -= take;
    }
  }

  return [...needs.values()].flatMap((need): NeedClosure[] => {
    if (need.taken <= 0) return [];
    let share = need.taken;
    const requests = need.requests.flatMap((row) => {
      const copies = Math.min(row.left, share);
      share -= copies;
      return copies > 0 ? [{ id: row.id, copies }] : [];
    });
    const flares = need.flares.map((row) => ({
      id: row.id,
      copies: Math.min(row.left, need.taken),
    }));
    const posted = need.requests.length + need.flares.length > 0;
    const want = need.want
      ? need.left === 0
        ? { id: need.want.id, copies: need.want.quantity, clear: true }
        : /* Still partly up: the Flares hold the count, the want stays. */
          posted
          ? null
          : { id: need.want.id, copies: need.taken, clear: false }
      : null;
    return [
      {
        cardId: need.cardId,
        printingId: need.printingId,
        copies: Math.min(99, need.taken),
        requests,
        flares,
        want,
      },
    ];
  });
}
