import { Handshake } from "lucide-react";

import { HAVE_IT_COPY } from "@/lib/local/offer-message";
import { offerNoteLine, offeredThisLine, VIEW_OFFER } from "@/lib/events/room-view";
import { PlayerAvatar } from "@/components/players/player-avatar";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { offerTradeAction, withdrawOfferAction } from "@/lib/matching/actions";
import { MAX_OFFER_MESSAGE, pledgeTally, type Offer } from "@/lib/matching/schema";
import { confirmTradeAction } from "@/lib/trades/actions";

/**
 * The two sides of an offer, rendered inside a Flare row.
 *
 * Server Components throughout: the forms post to Server Actions, so a board
 * of forty rows still ships no JavaScript for any of this. The message field
 * lives behind a native `<details>` for the same reason — the closed state
 * costs nothing and opening it needs no hydration.
 */

/**
 * What anyone can do on somebody else's Flare: offer to answer it.
 *
 * No longer gated on a binder match — the founder's call. Somebody who
 * knows their box at home has the card should be able to say "I got you"
 * without having typed an inventory in first.
 */
export function OfferPanel({
  code,
  flareId,
  ownOffer,
  early = false,
  flareQuantity = 1,
}: {
  code: string;
  flareId: string;
  /** The viewer's own standing offer on this Flare, when they have one. */
  ownOffer?: Offer;
  /** Early board: the offer is a promise to bring the card, so say so. */
  early?: boolean;
  /** How many the Flare asks for; above one, the offer asks "how many". */
  flareQuantity?: number;
}) {
  if (ownOffer) {
    return (
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[var(--radius-control)] border border-accent/30 bg-accent/[0.07] px-3 py-2">
        <p className="min-w-0 flex-1 basis-40 text-sm text-text-secondary">
          <span className="font-medium text-accent">
            {early ? "You've got them." : "You offered."}
          </span>{" "}
          {ownOffer.quantity > 1 && `You said ${ownOffer.quantity} copies. `}
          {ownOffer.message
            ? `They were told: “${ownOffer.message}”`
            : early
              ? "They know you're bringing it."
              : "They can see your name, so keep an eye out."}
        </p>

        <form action={withdrawOfferAction} className="shrink-0">
          <input type="hidden" name="code" value={code} />
          <input type="hidden" name="flareId" value={flareId} />
          <SubmitButton
            label="Withdraw"
            pendingLabel="Withdrawing…"
            variant="ghost"
            size="sm"
          />
        </form>
      </div>
    );
  }

  return (
    <details className="group mt-2">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-accent underline-offset-4 hover:underline [&::-webkit-details-marker]:hidden">
        <Handshake className="size-4" aria-hidden="true" />
        {early ? "I got you. I'll bring it" : HAVE_IT_COPY.button}
      </summary>

      <form
        action={offerTradeAction}
        className="mt-2 flex flex-wrap items-center gap-2"
      >
        <input type="hidden" name="code" value={code} />
        <input type="hidden" name="flareId" value={flareId} />
        {/*
         * Optional on purpose, and the placeholder is the whole instruction.
         * A full labelled Field is heavier than this deserves — it is one
         * throwaway line inside a row, not a form of record.
         */}
        <input
          type="text"
          name="message"
          maxLength={MAX_OFFER_MESSAGE}
          placeholder="Where to find you? (optional)"
          aria-label="Where can they find you?"
          className="w-full min-w-0 flex-1 basis-52 rounded-[var(--radius-control)] border border-border bg-canvas px-3 py-2 text-sm text-text-primary placeholder:text-text-muted hover:border-border-strong focus:border-accent focus:outline-none sm:w-auto"
        />
        {/*
         * "How many can you bring?" — only when the ask is for more than
         * one, because that is when partial help is worth saying out loud:
         * two of a 2x covered by two different people is the plan working.
         */}
        {flareQuantity > 1 && (
          <label className="flex shrink-0 items-center gap-1.5 text-sm text-text-secondary">
            How many
            <input
              type="number"
              name="quantity"
              min={1}
              max={flareQuantity}
              defaultValue={1}
              inputMode="numeric"
              aria-label="How many can you bring?"
              className="w-14 rounded-[var(--radius-control)] border border-border bg-canvas px-2 py-2 text-sm text-text-primary focus:border-accent focus:outline-none"
            />
          </label>
        )}
        <SubmitButton
          label="Send"
          pendingLabel="Sending…"
          size="sm"
          className="shrink-0"
        />
      </form>
    </details>
  );
}

/**
 * The room-readable state of a hunt: how much of the ask is spoken for.
 *
 * Visible to everyone, not just the requester — the founder's example is
 * Damian wanting 2x Brook with Chunc bringing one. The next Brook holder
 * should read "still needs 1 more" and know their copy matters, and once
 * everything is offered, nobody wastes a trip.
 */
export function PledgeSummary({ offers, asked }: { offers: Offer[]; asked: number }) {
  if (offers.length === 0) return null;

  const { remaining } = pledgeTally(offers, asked);

  return (
    <p className="mt-1.5 text-sm font-medium text-accent">
      {remaining === 0
        ? asked > 1
          ? `All ${asked} offered.`
          : "Offered."
        : `${asked - remaining} of ${asked} offered. Still needs ${remaining} more.`}
    </p>
  );
}

/**
 * What the Flare's author sees once somebody has raised a hand, and the
 * button that closes the loop.
 *
 * 2026-12-27: one line saying who offered, the note they left on its own
 * line in quotes, and one quiet "View offer" button. "We traded" is
 * inside what that opens: it writes the trade with this partner and
 * closes the Flare, and the offer row is the proof they said "I have
 * this", which is what entitles them to appear in the history. No
 * Spoken for: nothing marks an offer accepted until that trade is
 * logged. A native `<details>`, so the closed state ships no JavaScript.
 */
export function OfferList({
  offers,
  code,
  flareId,
  early = false,
}: {
  offers: Offer[];
  code: string;
  flareId: string;
  early?: boolean;
}) {
  return (
    <ul className="mt-2 flex flex-col gap-1.5">
      {offers.map((offer) => {
        const note = offerNoteLine(offer.message);
        return (
          <li
            key={offer.responderSessionId}
            className="flex flex-col gap-1.5 rounded-[var(--radius-control)] border border-border bg-surface px-3 py-2 text-sm"
          >
            <span className="flex items-center gap-2">
              <PlayerAvatar
                displayName={offer.displayName ?? "?"}
                seed={offer.responderSessionId}
                size="sm"
              />
              <span className="min-w-0 text-text-primary">
                {early
                  ? `${offer.displayName ?? "A player"} ${
                      offer.quantity > 1
                        ? `is bringing ${offer.quantity} to the event.`
                        : "is bringing it to the event."
                    }`
                  : offeredThisLine(offer.displayName, offer.quantity)}
              </span>
            </span>

            {note && <span className="text-text-secondary italic">{note}</span>}

            <details className="group">
              <summary className="inline-flex h-8 cursor-pointer list-none items-center rounded-[var(--radius-control)] border border-border px-3 text-sm font-medium text-text-secondary group-open:hidden hover:border-border-strong hover:text-text-primary [&::-webkit-details-marker]:hidden">
                {VIEW_OFFER}
              </summary>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                {!offer.present && !early && (
                  <span className="text-xs text-text-muted">away right now</span>
                )}
                <form action={confirmTradeAction}>
                  <input type="hidden" name="code" value={code} />
                  <input type="hidden" name="flareId" value={flareId} />
                  <input
                    type="hidden"
                    name="partnerSessionId"
                    value={offer.responderSessionId}
                  />
                  <Button type="submit" variant="secondary" size="sm">
                    We traded
                  </Button>
                </form>
              </div>
            </details>
          </li>
        );
      })}
    </ul>
  );
}
