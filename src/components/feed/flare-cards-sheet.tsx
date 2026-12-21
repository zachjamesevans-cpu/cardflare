"use client";

import { HAVE_IT_COPY } from "@/lib/local/offer-message";
import { useContext, useEffect, useState } from "react";
import { Check } from "lucide-react";

import { OfferPicksContext } from "@/components/cards/card-image-zoom";
import {
  OfferReview,
  useSelection,
  type OfferLine,
} from "@/components/flares/offer-review";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { Stepper } from "@/components/ui/stepper";
import { cn } from "@/lib/cn";
import { cardCountLabel } from "@/lib/feed/card-copy";
import { reviewLabel, selectionSummary } from "@/lib/feed/offer-copy";
import { loadPostCardsAction, offerItemsAction } from "@/lib/feed/post-actions";
import type { FeedCard } from "@/lib/feed/repository";
import { DROPPED_LINE, safeAction } from "@/lib/safe-action";

/**
 * Every card of a post, in one list, and the way to say which you have.
 *
 * Opened from the post's menu, from "See all N cards" on the carousel,
 * or by "Offer cards" to answer: the same sheet every way, because
 * reading the list is how you decide. A visitor picks cards and how
 * many copies of each, never above what is still wanted, then reviews
 * and sends one offer for the lot. The author's own post opens the
 * list with no toggles; a post with nothing left says so instead of
 * offering a button that cannot work.
 *
 * The words are the viewer's: "I have this card", "Added to your
 * offer", and `reviewLabel` for the way on. The audit of 2026-10-02
 * found two wordings for one action. And a row never jumps: every
 * stepper is drawn from the start, dimmed until its card is added,
 * so adding one changes nothing below it ("my next tap missed").
 *
 * ONE PICK STORE. Inside a Feed post the picks are the post's, read
 * from `OfferPicksContext`: a card ticked here is the same pick the
 * viewer shows under the art and the "N in your offer · Review" line
 * counts, and a card added in the viewer is already ticked when this
 * list opens. The review this sheet opens is the post's review, drawn
 * once by the post. With no provider around it (no post), the sheet
 * keeps a build of its own and draws its own review, the same rule at
 * the smaller scope. The app's sheet takes the post's picks as props
 * for the same reason.
 *
 * Controlled: whoever renders the button that opens it holds `open`.
 * The count line and the buttons that used to sit beside them are gone
 * from under the cards — the founder wanted the post concise, with its
 * extras "only visible when you need it".
 */
export function FlareCardsSheet({
  open,
  onClose,
  postId,
  cards: railCards,
  total,
  direction,
  yours,
  completed,
  posterName = null,
}: {
  open: boolean;
  onClose: () => void;
  postId: string;
  cards: FeedCard[];
  total: number;
  direction: "want" | "showcase";
  yours: boolean;
  completed: boolean;
  /** Whose post: "Let Maya know" (2026-12-03). */
  posterName?: string | null;
}) {
  const [review, setReview] = useState(false);

  /*
   * EVERY CARD, NOT THE RAIL'S. The Feed ships a post's first twenty
   * cards; a thirty-card deck said "30 cards wanted" over a list of
   * twenty. When the post has more than it carried, the whole post is
   * read once on opening and the list is the post's own.
   */
  const [fullCards, setFullCards] = useState<FeedCard[] | null>(null);
  const partial = total > railCards.length;
  useEffect(() => {
    if (!open || !partial || fullCards) return;
    let live = true;
    loadPostCardsAction(postId)
      .then((read) => {
        if (live && read) setFullCards(read);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [open, partial, fullCards, postId]);
  const cards = fullCards ?? railCards;

  /*
   * OFFERED AT ONCE. An offer sent from the zoom, or from this very
   * sheet, says so under the card before the refresh brings the
   * server's word: the founder, "immediately visually show that I've
   * made an offer on it without having to refresh the feed."
   */
  const [offered, setOffered] = useState<ReadonlySet<string>>(() => new Set());
  /* The post's picks when there is a post around this sheet; the
     sheet's own otherwise. The hook is always run, so the fallback is
     inert rather than conditional. */
  const shared = useContext(OfferPicksContext);
  const sharesPicks = shared !== null;
  useEffect(() => {
    const onOffered = (event: Event) => {
      const { postId: sentFor, flareIds } = (
        event as CustomEvent<{ postId: string; flareIds: string[] }>
      ).detail;
      setOffered((current) => new Set([...current, ...flareIds]));
      /* Sent from the post's review, which this sheet opened: the
         list has done its job and goes, as the sheet's own review
         closes it below. */
      if (sharesPicks && sentFor === postId) onClose();
    };
    window.addEventListener("cardflare:offered", onOffered);
    return () => window.removeEventListener("cardflare:offered", onOffered);
  }, [postId, sharesPicks, onClose]);
  const rows = cards.map((card) =>
    card.flareId && offered.has(card.flareId) ? { ...card, youOffered: true } : card,
  );

  const offerable = direction === "want" && !yours && !completed;
  const canPick = (card: FeedCard) =>
    offerable &&
    Boolean(card.flareId) &&
    card.state !== "found" &&
    (card.remaining ?? card.quantity ?? 1) > 0;

  const remainingFor = (flareId: string) => {
    const card = cards.find((row) => row.flareId === flareId);
    return card ? (card.remaining ?? card.quantity ?? 1) : 0;
  };
  const own = useSelection(remainingFor);
  const picked = shared ? shared.picks : own.selected;
  const selection = {
    selected: picked,
    has: (flareId: string) => flareId in picked,
    quantity: (flareId: string) => picked[flareId] ?? 0,
    toggle: shared ? shared.toggle : own.toggle,
    setQuantity: shared ? shared.setQuantity : own.setQuantity,
    remove: shared ? shared.remove : own.remove,
    clear: shared ? shared.clear : own.clear,
    count: Object.keys(picked).length,
    copies: Object.values(picked).reduce((sum, quantity) => sum + quantity, 0),
  };
  const openReview = shared ? shared.openReview : () => setReview(true);
  const lines: OfferLine[] = Object.entries(selection.selected).flatMap(
    ([flareId, quantity]) => {
      const card = cards.find((row) => row.flareId === flareId);
      return card
        ? [
            {
              key: flareId,
              name: card.cardName,
              imageUrl: card.imageUrl,
              printingLabel: card.printingLabel ?? null,
              quantity,
              max: remainingFor(flareId),
            },
          ]
        : [];
    },
  );

  return (
    <>
      <Sheet
        open={open}
        onClose={onClose}
        title={
          direction === "showcase"
            ? `${total} ${total === 1 ? "card" : "cards"} on offer`
            : `${total} ${total === 1 ? "card" : "cards"} wanted`
        }
        footer={
          offerable ? (
            <div className="flex items-center justify-between gap-3">
              <p className="min-w-0 text-sm font-semibold text-text-primary tabular-nums">
                {selection.count > 0
                  ? selectionSummary(selection.count, selection.copies)
                  : "Tick the cards you have"}
              </p>
              {/* Drawn disabled until a card is added, so its room is
                  kept and it wears the accent the moment one is. */}
              <Button
                type="button"
                size="sm"
                disabled={selection.count === 0}
                onClick={openReview}
                className="shrink-0"
              >
                {selection.count > 0 ? reviewLabel(selection.count) : "Review"}
              </Button>
            </div>
          ) : null
        }
      >
        <ul className="flex flex-col gap-2">
          {rows.map((card) => {
            const pickable = canPick(card);
            const flareId = card.flareId ?? "";
            const picked = pickable && selection.has(flareId);
            return (
              <li
                key={card.cardId}
                className={cn(
                  "flex items-stretch gap-3 rounded-[var(--radius-control)] border bg-elevated/60 p-3",
                  picked ? "border-accent" : "border-border",
                  card.state === "found" && "opacity-70",
                )}
              >
                {/* The art fills the left of the row, top to bottom;
                    everything else is one left-aligned column beside
                    it. The founder, on the first cut: "the card would
                    be larger in view, and take up the whole left side
                    of the panel. No text below it, and only text to
                    the right and everything aligned." */}
                <span className="block h-[7.75rem] w-[5.5rem] shrink-0 overflow-hidden rounded-[8px] border border-border bg-elevated">
                  {card.imageUrl && (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={card.imageUrl}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="size-full object-cover"
                    />
                  )}
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <p className="truncate text-sm font-semibold text-text-primary">
                    {card.cardName}
                  </p>
                  <p className="truncate text-xs text-text-muted">
                    {card.printingLabel ?? "Any printing"}
                    <span aria-hidden="true"> · </span>
                    <span className="font-semibold text-accent tabular-nums">
                      {cardCountLabel(card, direction)}
                    </span>
                  </p>
                  {card.youOffered && (
                    <p className="text-xs text-text-secondary">
                      {HAVE_IT_COPY.sentTag}
                    </p>
                  )}
                  {pickable && (
                    <>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        aria-pressed={picked}
                        onClick={() => selection.toggle(flareId)}
                        className="w-full"
                      >
                        {picked && (
                          <Check className="size-4 text-accent" aria-hidden="true" />
                        )}
                        {picked ? HAVE_IT_COPY.added : HAVE_IT_COPY.button}
                      </Button>
                      {/* Reserved from the start: disabled and dimmed
                          until the card is added, never absent. */}
                      <Stepper
                        value={picked ? selection.quantity(flareId) : 1}
                        min={1}
                        max={remainingFor(flareId)}
                        disabled={!picked}
                        label={`copies of ${card.cardName} you have`}
                        onChange={(value) => selection.setQuantity(flareId, value)}
                        className={cn("self-start", !picked && "opacity-50")}
                      />
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </Sheet>

      {/* The sheet's own review, only when no post draws one. */}
      {offerable && !shared && (
        <OfferReview
          toName={posterName}
          open={review}
          onClose={() => setReview(false)}
          lines={lines}
          onQuantity={selection.setQuantity}
          onRemove={selection.remove}
          onSubmit={async (message, give) => {
            const result = await safeAction(
              () =>
                offerItemsAction(
                  postId,
                  lines.map((line) => ({ flareId: line.key, quantity: line.quantity })),
                  message,
                  give,
                ),
              { ok: false as const, message: DROPPED_LINE, refused: [] },
            );
            if (result.ok) {
              /* The same word the zoom sends, so the carousel behind
                 this sheet reads OFFERED on the same paint. */
              const refused = new Set(result.refused);
              window.dispatchEvent(
                new CustomEvent("cardflare:offered", {
                  detail: {
                    postId,
                    flareIds: lines
                      .map((line) => line.key)
                      .filter((flareId) => !refused.has(flareId)),
                  },
                }),
              );
            }
            return result;
          }}
          onSent={() => {
            selection.clear();
            onClose();
          }}
        />
      )}
    </>
  );
}
