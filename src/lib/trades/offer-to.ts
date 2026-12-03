/**
 * Whom an offer sheet's offer is to, for its "+" (2026-12-03): cards from
 * your binders added there go to them too. The server finds the player
 * (trade-offers.ts `recipientOf`). The app's twin type is in
 * mobile/src/offer-plus.tsx.
 */
export type OfferTo = { kind: "post" | "binder" | "hunt" | "player"; id: string };

/** A binder's owner, as an offer's recipient. */
export const offerToBinder = (id: string): OfferTo => ({ kind: "binder", id });
