import Link from "next/link";
import { ArrowLeftRight, CheckCircle2, GalleryHorizontal, XCircle } from "lucide-react";

import { cn } from "@/lib/cn";
import {
  OFFER_SIDE_EMPTY,
  OFFER_SIDES_DIVIDER,
  haveItAlso,
  haveItSubtitle,
  offerCardCount,
  offerSender,
  offerSides,
  tradedWith,
  type OfferMessageView,
} from "@/lib/local/offer-message";

type MessageCard = {
  cardId: string;
  name: string;
  number: string;
  imageUrl: string | null;
};

/**
 * AN OFFER IN THE CHAT, AS ONE CARD (founder, build 122).
 *
 * It was every card its own bubble, stacked, then the words in a third.
 * Now it is one object that reads as official: a header with the accent
 * edge, what it is ("Offer", "Trade offer", "Traded") and who sent it,
 * the cards as one row of compact thumbnails, the server's line naming
 * them, and what the sender wrote. A card still opens its page. The
 * app's mobile/src/offer-message-card.tsx is the same card.
 */
export function OfferMessageCard({
  view,
  cards,
  yours,
  theirName,
  status = null,
}: {
  view: OfferMessageView;
  cards: MessageCard[];
  yours: boolean;
  theirName: string | null;
  /** The trade's state, on the newest trade offer: "Your move." */
  status?: { text: string; live: boolean } | null;
}) {
  /* "I have it" (2026-12-03): who has what, and the extras from the "+". */
  const haveCount = view.haveCount ?? cards.length;
  const subtitle =
    view.kind === "have"
      ? haveItSubtitle(
          yours,
          theirName,
          cards.slice(0, haveCount).map((card) => card.name),
        )
      : view.kind === "traded"
        ? tradedWith(theirName)
        : offerSender(yours, theirName);
  const also =
    view.kind === "have"
      ? haveItAlso(
          yours,
          cards.slice(haveCount).map((card) => card.name),
        )
      : null;
  const quiet = view.kind === "declined";
  const Icon =
    view.kind === "traded" || view.kind === "accepted"
      ? CheckCircle2
      : view.kind === "declined"
        ? XCircle
        : view.kind === "cards"
          ? GalleryHorizontal
          : ArrowLeftRight;

  return (
    <section
      aria-label={`${view.title}, ${subtitle}, ${offerCardCount(cards.length)}`}
      className={cn(
        "flex w-[min(19rem,74vw)] max-w-full flex-col overflow-hidden rounded-[var(--radius-card)] border border-l-[3px] border-border bg-surface",
        quiet ? "border-l-border-strong" : "border-l-accent",
      )}
    >
      <div className="flex items-center gap-2 px-3 pt-2.5 pb-1">
        <span
          className={cn(
            "flex size-7 shrink-0 items-center justify-center rounded-full",
            quiet ? "bg-elevated text-text-muted" : "bg-accent/10 text-accent",
          )}
        >
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[15px] leading-tight font-extrabold text-text-primary">
            {view.title}
          </span>
          <span className="line-clamp-2 text-xs text-text-muted">{subtitle}</span>
        </span>
        <span className="shrink-0 text-xs font-bold text-text-secondary">
          {offerCardCount(cards.length)}
        </span>
      </div>

      {/* A two-sided offer (2026-12-03): "Maya gives" over "You give",
          the ⇄ between them. Them on top, you below, whoever sent it; a
          receipt says "gave". Everything else is one row, as it was. */}
      {view.giveCount !== undefined ? (
        <div className="flex flex-col px-3 py-1">
          {offerSides(
            cards,
            view.giveCount,
            yours,
            theirName,
            view.kind === "traded",
          ).map((side, index) => (
            <div key={side.label} className="flex flex-col">
              {index === 1 && (
                <span
                  aria-hidden="true"
                  className="self-center py-0.5 text-sm leading-none font-bold text-accent"
                >
                  {OFFER_SIDES_DIVIDER}
                </span>
              )}
              <span className="text-xs font-bold text-text-muted">{side.label}</span>
              {side.cards.length > 0 ? (
                <Thumbs cards={side.cards} className="px-0" />
              ) : (
                <span className="py-1.5 text-xs text-text-muted">
                  {OFFER_SIDE_EMPTY}
                </span>
              )}
            </div>
          ))}
        </div>
      ) : (
        <Thumbs cards={cards} />
      )}

      <div className="flex flex-col gap-1.5 px-3 pb-3">
        {view.summary && (
          <p className="text-[13px] leading-snug text-text-secondary">{view.summary}</p>
        )}
        {also && <p className="text-[13px] leading-snug text-text-secondary">{also}</p>}
        {view.note && (
          <p className="border-t border-border pt-2 text-sm break-words whitespace-pre-wrap text-text-primary">
            {view.note}
          </p>
        )}
        {status && (
          <span
            className={cn(
              "self-start rounded-full border px-2.5 py-0.5 text-xs font-bold",
              status.live
                ? "border-accent text-accent"
                : "border-border text-text-secondary",
            )}
          >
            {status.text}
          </span>
        )}
      </div>
    </section>
  );
}

/** A row of the cards, each opening its page. */
function Thumbs({ cards, className }: { cards: MessageCard[]; className?: string }) {
  return (
    <div
      className={cn(
        "flex [scrollbar-width:none] gap-1.5 overflow-x-auto px-3 py-2 [&::-webkit-scrollbar]:hidden",
        className,
      )}
    >
      {cards.map((card, index) => (
        <Link
          key={`${card.cardId}-${index}`}
          href={`/cards/${card.cardId}`}
          aria-label={`Open ${card.name}`}
          className="block w-[3.75rem] shrink-0 overflow-hidden rounded-[4px] border border-border bg-elevated hover:ring-2 hover:ring-accent/60 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
        >
          <span className="block aspect-[63/88] w-full">
            {card.imageUrl && (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={card.imageUrl}
                alt=""
                loading="lazy"
                className="size-full object-contain"
              />
            )}
          </span>
        </Link>
      ))}
    </div>
  );
}
