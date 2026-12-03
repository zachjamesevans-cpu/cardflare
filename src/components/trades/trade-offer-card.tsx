"use client";

import { CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";

import { buttonStyles } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { answerTradeOfferAction } from "@/lib/trades/trade-offer-actions";
import { agreedLine } from "@/lib/local/offer-message";
import {
  ACCEPT,
  CHANGE,
  DECLINE,
  OFFER_TITLE,
  offerStatusLine,
  PICK_BACK,
  YOU_GET,
  YOU_GIVE,
  WE_SWAPPED,
} from "@/lib/trades/trade-offer-copy";
import type { OfferCard, OfferView } from "@/lib/trades/trade-offers";

/**
 * A trade offer in the chat, above the box you type in (2026-12-02):
 * both sides, whose move, the move. The app's trade-offer-card.tsx.
 */
export function TradeOfferCard({
  offer: initial,
  swapStarted = false,
  onSwapped,
}: {
  offer: OfferView;
  /** "We swapped" has been said since it was agreed (2026-12-02). */
  swapStarted?: boolean;
  /** "We swapped" on an agreed offer: the one claim for the swap. */
  onSwapped?: () => void;
}) {
  const [offer, setOffer] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const live = offer.status === "open" || offer.status === "countered";
  const firstPick = offer.youGet.length === 0 && offer.yourTurn;

  /* Declined, or agreed and the swap already said: the chat's lines and
     the line under it say the rest. */
  if (offer.status === "declined" || (offer.status === "agreed" && swapStarted))
    return null;

  /* Agreed: one row, the whole swap, and We swapped. */
  if (offer.status === "agreed") {
    return (
      <div className="flex min-h-12 items-center gap-2 rounded-full border border-accent bg-elevated py-1 pr-1.5 pl-4">
        <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden="true" />
        <span className="min-w-0 flex-1 text-sm font-bold text-text-primary">
          {agreedLine(
            offer.youGet.map((card) => card.name),
            offer.youGive.map((card) => card.name),
          )}
        </span>
        {onSwapped && (
          <button
            type="button"
            onClick={onSwapped}
            className="shrink-0 cursor-pointer rounded-full bg-accent px-3 py-2 text-sm font-extrabold text-accent-contrast hover:bg-accent-hover"
          >
            {WE_SWAPPED}
          </button>
        )}
      </div>
    );
  }

  const answer = (action: "accept" | "decline") =>
    start(async () => {
      setError(null);
      const result = await answerTradeOfferAction(offer.id, { action });
      if (result.ok) setOffer(result.offer);
      else setError(result.message);
    });

  return (
    <section
      className={cn(
        /* The accent edge every offer in the chat wears (build 122). */
        "flex flex-col gap-3 rounded-[var(--radius-card)] border border-l-[3px] bg-surface p-3",
        live && offer.yourTurn ? "border-accent" : "border-border border-l-accent",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-extrabold text-text-primary">{OFFER_TITLE}</h3>
        <span
          className={cn(
            "text-sm font-bold",
            live && offer.yourTurn ? "text-accent" : "text-text-muted",
          )}
        >
          {offerStatusLine(offer.status, offer.yourTurn, offer.them.displayName)}
        </span>
      </div>
      <Side title={YOU_GET} cards={offer.youGet} />
      <Side title={YOU_GIVE} cards={offer.youGive} />
      {error && <p className="text-sm text-danger">{error}</p>}
      {live && (
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/offers/${offer.id}`}
            className={cn(
              buttonStyles(offer.yourTurn ? "primary" : "secondary", "sm"),
              "flex-1",
            )}
          >
            {offer.yourTurn ? (firstPick ? PICK_BACK : CHANGE) : "See the binders"}
          </Link>
          {offer.yourTurn && !firstPick && (
            <button
              type="button"
              disabled={pending}
              onClick={() => answer("accept")}
              className={cn(buttonStyles("secondary", "sm"), "flex-1 cursor-pointer")}
            >
              {ACCEPT}
            </button>
          )}
          {offer.yourTurn && (
            <button
              type="button"
              disabled={pending}
              onClick={() => answer("decline")}
              className={cn(buttonStyles("ghost", "sm"), "cursor-pointer")}
            >
              {DECLINE}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function Side({ title, cards }: { title: string; cards: OfferCard[] }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-xs font-bold text-text-muted">
        {title}
        {cards.length ? ` · ${cards.length}` : ""}
      </p>
      {cards.length === 0 ? (
        <p className="text-sm text-text-muted">Nothing yet.</p>
      ) : (
        <ul className="flex gap-1.5 overflow-x-auto pb-1">
          {cards.map((card) => (
            <li key={card.entryId} className="relative w-11 shrink-0">
              {card.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={card.imageUrl}
                  alt={card.name}
                  loading="lazy"
                  className="aspect-[63/88] w-full rounded-[3px] object-cover"
                />
              ) : (
                <span className="flex aspect-[63/88] w-full items-center justify-center rounded-[3px] bg-surface p-0.5 text-center text-[9px] text-text-muted">
                  {card.name}
                </span>
              )}
              {card.quantity > 1 && (
                <span className="absolute right-0.5 bottom-0.5 text-[10px] font-extrabold text-text-primary">
                  ×{card.quantity}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
