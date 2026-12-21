"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import { buttonStyles } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { safeAction } from "@/lib/safe-action";
import {
  answerTradeOfferAction,
  withdrawTradeOfferAction,
} from "@/lib/trades/trade-offer-actions";
import {
  ACCEPT,
  CHANGE,
  DECLINE,
  OFFER_DROPPED,
  OFFER_TITLE,
  offerStatusLine,
  PICK_BACK,
  WITHDRAW,
  YOU_GET,
  YOU_GIVE,
} from "@/lib/trades/trade-offer-copy";
import type { OfferCard, OfferView } from "@/lib/trades/trade-offers";

/**
 * A trade offer in the chat, above the box you type in (2026-12-02):
 * both sides, whose move, the move. The app's trade-offer-card.tsx.
 */
export function TradeOfferCard({
  offer: initial,
  onChanged,
}: {
  offer: OfferView;
  /** An answer landed: the chat reloads, so its trade card shows it. */
  onChanged?: () => void;
}) {
  const [offer, setOffer] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const live = offer.status === "open" || offer.status === "countered";
  const firstPick = offer.youGet.length === 0 && offer.yourTurn;

  /* Declined, or agreed: the trade card in the chat carries it from
     there, Confirm trade and all (founder, 2026-12-03). */
  if (offer.status === "declined" || offer.status === "agreed") return null;

  const answer = (action: "accept" | "decline" | "withdraw") =>
    start(async () => {
      setError(null);
      const result = await safeAction(
        () =>
          action === "withdraw"
            ? withdrawTradeOfferAction(offer.id)
            : answerTradeOfferAction(offer.id, { action }),
        { ok: false as const, message: OFFER_DROPPED },
      );
      if (result.ok) {
        setOffer(result.offer);
        onChanged?.();
      } else setError(result.message);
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
          {offerStatusLine(
            offer.status,
            offer.yourTurn,
            offer.them.displayName,
            offer.withdrawnBy,
          )}
        </span>
      </div>
      <Side title={YOU_GET} cards={offer.youGet} />
      <Side title={YOU_GIVE} cards={offer.youGive} />
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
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
          {!offer.yourTurn && (
            <button
              type="button"
              disabled={pending}
              onClick={() => answer("withdraw")}
              className={cn(buttonStyles("ghost", "sm"), "cursor-pointer")}
            >
              {WITHDRAW}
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
