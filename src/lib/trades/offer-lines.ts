import { z } from "zod";

/**
 * The lines of a two-sided offer (2026-12-03), the parts any file may
 * import: the shape, the check a public POST gets, and the rules that
 * decide which side a card may go on. Pure, so the rules are tested as
 * rules and not by reading the file.
 *
 * The founder: "You give" holds only cards in your own binders; "You
 * get" holds cards from their binders, or any card in the catalogue (a
 * request: "do you have this?"). So a line is one of two things:
 *
 *   * a binder entry: `{ entryId, quantity }`, a pointer to a
 *     binder_cards row, the only kind the offers of 2026-12-02 knew;
 *   * a catalogue card: `{ cardId, printingId, quantity }`, no binder
 *     behind it. It may only ever be ASKED FOR: it goes on the asker's
 *     "You get". On the giver's own side it survives a change only
 *     because the other person asked for it, never because the giver
 *     put it there.
 *
 * Both live in the same jsonb lists (trade_offers.proposer_gets and
 * receiver_gets), so an old offer reads exactly as it did.
 */

export interface OfferLine {
  /** A binder entry; absent on a catalogue card. */
  entryId?: string;
  /** A catalogue card; absent on a binder entry. */
  cardId?: string;
  /** The art asked for on a catalogue card; null for any printing. */
  printingId?: string | null;
  quantity: number;
}

/** Copies one line may carry. */
export const OFFER_LINE_MAX_COPIES = 99;

/** One line, as a request carries it: an entry or a catalogue card. */
export const offerLineInput = z.union([
  z.object({
    entryId: z.guid(),
    quantity: z.number().int().min(1).max(OFFER_LINE_MAX_COPIES),
  }),
  z.object({
    cardId: z.guid(),
    printingId: z.guid().nullable().optional(),
    quantity: z.number().int().min(1).max(OFFER_LINE_MAX_COPIES),
  }),
]);

export const isCatalogueLine = (line: OfferLine): boolean =>
  !line.entryId && Boolean(line.cardId);

/** The key a catalogue card is drawn and picked under: one per card and art. */
export function catalogueKey(
  cardId: string,
  printingId: string | null | undefined,
): string {
  return `catalogue:${cardId}:${printingId ?? "any"}`;
}

/** The same key for any line: its entry, or its card and art. */
export function lineKey(line: OfferLine): string {
  return line.entryId ?? catalogueKey(line.cardId ?? "", line.printingId);
}

const copies = (quantity: number, cap = OFFER_LINE_MAX_COPIES) =>
  Math.min(cap, Math.max(1, Math.round(quantity || 1)));

export type GiveCheck =
  | { ok: true; lines: OfferLine[] }
  /** A card on "You give" that is not in the giver's binders. */
  | { ok: false; reason: "not-yours" };

/**
 * "You give", checked. Every binder entry must be one of the giver's own
 * (`owned`: entry id to the copies in it); a catalogue card is let
 * through only when `asked` (the list as it stood, which the other side
 * wrote) already held it. Anything else is refused outright, never
 * quietly dropped: an offer that silently loses a card is worse than one
 * that says no.
 */
export function checkGive(
  lines: OfferLine[],
  owned: ReadonlyMap<string, number>,
  asked: OfferLine[] = [],
): GiveCheck {
  const requested = new Set(asked.filter(isCatalogueLine).map(lineKey));
  const seen = new Set<string>();
  const kept: OfferLine[] = [];
  for (const line of lines) {
    const key = lineKey(line);
    if (seen.has(key)) continue;
    seen.add(key);
    if (line.entryId) {
      const held = owned.get(line.entryId);
      if (held === undefined || held <= 0) return { ok: false, reason: "not-yours" };
      kept.push({ entryId: line.entryId, quantity: copies(line.quantity, held) });
    } else if (line.cardId && requested.has(key)) {
      kept.push({
        cardId: line.cardId,
        printingId: line.printingId ?? null,
        quantity: copies(line.quantity),
      });
    } else {
      return { ok: false, reason: "not-yours" };
    }
  }
  return { ok: true, lines: kept };
}

/**
 * "You get", kept to what may be asked for: an entry in one of the other
 * side's binders the asker may see (`theirs`: entry id to copies), or a
 * card that exists in the catalogue (`known`, with each art that belongs
 * to it). Anything else is dropped: a card that left their binder since.
 */
export function cleanGet(
  lines: OfferLine[],
  theirs: ReadonlyMap<string, number>,
  known: ReadonlyMap<string, ReadonlySet<string>>,
): OfferLine[] {
  const seen = new Set<string>();
  return lines.flatMap((line): OfferLine[] => {
    const key = lineKey(line);
    if (seen.has(key)) return [];
    seen.add(key);
    if (line.entryId) {
      const held = theirs.get(line.entryId);
      return held && held > 0
        ? [{ entryId: line.entryId, quantity: copies(line.quantity, held) }]
        : [];
    }
    if (!line.cardId) return [];
    const arts = known.get(line.cardId);
    if (!arts) return [];
    const printingId =
      line.printingId && arts.has(line.printingId) ? line.printingId : null;
    return [{ cardId: line.cardId, printingId, quantity: copies(line.quantity) }];
  });
}

/** One card moving in a settled swap, as trade-binders.ts moves it. */
export interface SwapMove {
  giver: string;
  receiver: string;
  cardId: string;
  printingId: string | null;
  quantity: number;
  /** The giver's binder it comes out of; null to look in their trade binders. */
  binderId: string | null;
}

/**
 * Every card an agreed offer moves, BOTH WAYS: what the proposer gets
 * comes from the receiver, what the receiver gets comes from the
 * proposer. A binder entry names the binder it leaves; a catalogue
 * card names none, so the giver's binders up for trade are searched for
 * it (`planGave`), and when they hold none it is simply not taken out.
 */
export function swapMoves(
  offer: {
    proposer_id: string;
    receiver_id: string;
    proposer_gets: OfferLine[];
    receiver_gets: OfferLine[];
  },
  entries: ReadonlyMap<
    string,
    { binder_id: string; card_id: string; printing_id: string | null }
  >,
): SwapMove[] {
  const sides = [
    {
      list: offer.proposer_gets,
      giver: offer.receiver_id,
      receiver: offer.proposer_id,
    },
    {
      list: offer.receiver_gets,
      giver: offer.proposer_id,
      receiver: offer.receiver_id,
    },
  ];
  return sides.flatMap((side) =>
    (side.list ?? []).flatMap((line): SwapMove[] => {
      const quantity = copies(line.quantity);
      if (line.entryId) {
        const entry = entries.get(line.entryId);
        if (!entry) return [];
        return [
          {
            giver: side.giver,
            receiver: side.receiver,
            cardId: entry.card_id,
            printingId: entry.printing_id,
            quantity,
            binderId: entry.binder_id,
          },
        ];
      }
      if (!line.cardId) return [];
      return [
        {
          giver: side.giver,
          receiver: side.receiver,
          cardId: line.cardId,
          printingId: line.printingId ?? null,
          quantity,
          binderId: null,
        },
      ];
    }),
  );
}
