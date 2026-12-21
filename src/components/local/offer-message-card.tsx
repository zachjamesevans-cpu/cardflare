import Link from "next/link";
import {
  ArrowLeftRight,
  CheckCircle2,
  GalleryHorizontal,
  Loader2,
  MapPin,
  Users,
  XCircle,
} from "lucide-react";

import { Button } from "@/components/ui/button";

import { cn } from "@/lib/cn";
import {
  OFFER_SIDE_EMPTY,
  OFFER_SIDES_DIVIDER,
  haveItAlso,
  offerCardCount,
  offerSender,
  offerSides,
  tradedWith,
  type OfferMessageView,
} from "@/lib/local/offer-message";
import { WE_TRADED } from "@/lib/trades/thread-trade-copy";
import {
  CONFIRM_TRADE,
  CONFIRM_TRADE_HINT,
  TRADE_AGREED,
  TRADE_CONFIRMED,
} from "@/lib/trades/trade-offer-copy";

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
  trade = null,
  have = null,
}: {
  view: OfferMessageView;
  cards: MessageCard[];
  yours: boolean;
  theirName: string | null;
  /** The trade's state, on the newest trade offer: "Your move." */
  status?: { text: string; live: boolean } | null;
  /**
   * The agreed trade's one step (founder, 2026-12-03): Confirm trade
   * until either side clicks it, then Traded. In place of the pill.
   */
  trade?:
    | { confirm: () => void; pending: boolean; meet?: string | null }
    | { done: true }
    | null;
  /**
   * A plain "I have it" once you have met: "We traded" hands its cards
   * over, then Traded. The title stays "I have it", nothing under it.
   */
  have?: { confirm: () => void; pending: boolean } | { done: true } | null;
}) {
  /* "I have it" (2026-12-03): who has what, and the extras from the "+". */
  const haveCount = view.haveCount ?? cards.length;
  /*
   * "I have it" stands alone (founder, 2026-12-16): "it should just say
   * 'I have it' then delete the text below it". The old line, "Maya has
   * your Zoro", read as if the card were already yours. The pictures
   * and the count say which card.
   */
  const subtitle =
    view.kind === "have"
      ? null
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
  /* An agreed trade's card says so in its title (2026-12-03). */
  const title = trade ? TRADE_AGREED : view.title;
  const Icon =
    trade || view.kind === "traded" || view.kind === "accepted"
      ? CheckCircle2
      : view.kind === "declined"
        ? XCircle
        : view.kind === "cards"
          ? GalleryHorizontal
          : ArrowLeftRight;

  return (
    <section
      aria-label={[title, subtitle, offerCardCount(cards.length)]
        .filter(Boolean)
        .join(", ")}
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
            {title}
          </span>
          {subtitle && (
            <span className="line-clamp-2 text-xs text-text-muted">{subtitle}</span>
          )}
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
        {trade && "confirm" in trade ? (
          <div className="mt-0.5 flex flex-col gap-2 border-t border-border pt-2.5">
            <p className="flex items-center gap-1.5 text-[13px] leading-snug text-text-secondary">
              <Users className="size-4 shrink-0 text-accent" aria-hidden="true" />
              {CONFIRM_TRADE_HINT}
            </p>
            {trade.meet && (
              <p className="flex items-center gap-1.5 text-[13px] leading-snug text-text-secondary">
                <MapPin className="size-4 shrink-0 text-accent" aria-hidden="true" />
                {trade.meet}
              </p>
            )}
            <Button
              type="button"
              size="sm"
              disabled={trade.pending}
              onClick={trade.confirm}
              className="w-full"
            >
              {trade.pending ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Confirming…
                </>
              ) : (
                CONFIRM_TRADE
              )}
            </Button>
          </div>
        ) : have && "confirm" in have ? (
          <Button
            type="button"
            size="sm"
            disabled={have.pending}
            onClick={have.confirm}
            className="mt-0.5 w-full"
          >
            {have.pending ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                Confirming…
              </>
            ) : (
              WE_TRADED
            )}
          </Button>
        ) : (trade && "done" in trade) || have ? (
          <span className="inline-flex items-center gap-1 self-start rounded-full bg-accent/10 px-2.5 py-0.5 text-xs font-extrabold text-accent">
            <CheckCircle2 className="size-3.5" aria-hidden="true" />
            {TRADE_CONFIRMED}
          </span>
        ) : null}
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
