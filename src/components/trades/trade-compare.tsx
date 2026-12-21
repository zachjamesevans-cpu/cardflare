"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ArrowDownUp, Check } from "lucide-react";

import { startDraft } from "@/components/local/drafts";
import { Button } from "@/components/ui/button";
import { QuantityBadge } from "@/components/ui/quantity-badge";
import { cn } from "@/lib/cn";
import { openDirectThreadAction } from "@/lib/local/actions";
import { DROPPED_LINE, safeAction } from "@/lib/safe-action";
import {
  COMPARE_FAILED,
  COMPARE_MAX,
  COMPARE_RETRY,
  compareCount,
  compareDraft,
  firstNameOf,
  leftOffLine,
  messageThem,
  nothingToGet,
  nothingToGive,
  youGetFrom,
  youGive,
} from "@/lib/trades/trade-compare-copy";
import type { TradeMatch, TradeMatchCard } from "@/lib/trades/trade-match";
import { createThreadOfferAction } from "@/lib/trades/trade-offer-actions";
import { SEND_OFFER } from "@/lib/trades/trade-offer-copy";

const DROPPED = { ok: false as const, message: DROPPED_LINE };

const chosenAtFirst = (cards: TradeMatchCard[]) =>
  new Set(cards.slice(0, COMPARE_MAX).map((card) => card.cardId));

/**
 * TRADE POSSIBILITIES: both sides of a possible trade with one player.
 * Everything starts chosen, because the obvious trade is the whole match.
 * Send offer makes it a real two-sided offer and opens the chat it lands
 * in; Message opens the same chat with the cards named and nothing sent.
 * The app's screens/trade-compare.tsx is the same screen.
 */
export function TradeCompare({
  playerId,
  name,
  match,
}: {
  playerId: string;
  name: string;
  /** Null when it could not be read, which is not the same as no match. */
  match: TradeMatch | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  if (!match) {
    return (
      <p role="alert" className="py-8 text-center text-text-muted">
        {COMPARE_FAILED}{" "}
        <button
          type="button"
          disabled={pending}
          onClick={() => start(() => router.refresh())}
          className="cursor-pointer font-semibold text-accent hover:underline disabled:opacity-55"
        >
          {COMPARE_RETRY}
        </button>
      </p>
    );
  }
  return <Sides playerId={playerId} name={name} match={match} />;
}

function Sides({
  playerId,
  name,
  match,
}: {
  playerId: string;
  name: string;
  match: TradeMatch;
}) {
  const router = useRouter();
  const first = firstNameOf(name);
  const [get, setGet] = useState(() => chosenAtFirst(match.get));
  const [give, setGive] = useState(() => chosenAtFirst(match.give));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  /* Held once an offer has landed, so a second tap cannot send another
     while the chat opens. */
  const [sent, setSent] = useState(false);
  const [doing, setDoing] = useState<"offer" | "message" | null>(null);
  const busy = pending || sent;

  const chosenGet = match.get.filter((card) => get.has(card.cardId));
  const chosenGive = match.give.filter((card) => give.has(card.cardId));
  const lines = (cards: TradeMatchCard[]) =>
    cards.flatMap((card) =>
      card.entryId ? [{ entryId: card.entryId, quantity: card.quantity }] : [],
    );
  const offerable = lines(chosenGet).length + lines(chosenGive).length > 0;
  const leftOff = leftOffLine(
    chosenGive.filter((card) => !card.entryId).map((card) => card.name),
  );

  const offer = () => {
    if (busy || !offerable) return;
    setDoing("offer");
    setError(null);
    start(async () => {
      const thread = await safeAction(() => openDirectThreadAction(playerId), DROPPED);
      if (!thread.ok) {
        setError(thread.message);
        return;
      }
      const result = await safeAction(
        () =>
          createThreadOfferAction(thread.threadId, {
            give: lines(chosenGive),
            get: lines(chosenGet),
            note: null,
          }),
        DROPPED,
      );
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setSent(true);
      router.replace(`/local?thread=${encodeURIComponent(result.threadId)}`);
    });
  };

  const message = () => {
    if (busy) return;
    setDoing("message");
    setError(null);
    start(async () => {
      const thread = await safeAction(() => openDirectThreadAction(playerId), DROPPED);
      if (!thread.ok) {
        setError(thread.message);
        return;
      }
      startDraft(
        thread.threadId,
        compareDraft(
          first,
          chosenGet.map((card) => card.name),
          chosenGive.map((card) => card.name),
        ),
      );
      router.push(`/local?thread=${encodeURIComponent(thread.threadId)}`);
    });
  };

  return (
    <div className="flex flex-col gap-5">
      <Side
        title={youGetFrom(first)}
        empty={nothingToGet(first)}
        cards={match.get}
        picked={get}
        onChange={setGet}
      />
      <ArrowDownUp className="mx-auto size-5 text-text-muted" aria-hidden="true" />
      <Side
        title={youGive(first)}
        empty={nothingToGive(first)}
        cards={match.give}
        picked={give}
        onChange={setGive}
      />
      {/* Solid to the bottom of the screen: no cards showing under it,
          behind the tab bar. */}
      <div className="sticky bottom-[4.75rem] z-30 flex flex-col gap-2 border-t border-border bg-canvas py-3 after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-[4.75rem] after:bg-canvas">
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        {leftOff && <p className="text-xs text-text-muted">{leftOff}</p>}
        <p className="text-center text-xs text-text-secondary tabular-nums">
          {compareCount(lines(chosenGet).length, lines(chosenGive).length)}
        </p>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="secondary"
            className="flex-1"
            disabled={busy}
            onClick={message}
          >
            {busy && doing === "message" ? "Opening…" : messageThem(first)}
          </Button>
          <Button
            type="button"
            className="flex-1"
            disabled={busy || !offerable}
            onClick={offer}
          >
            {busy && doing === "offer" ? "Opening…" : SEND_OFFER}
          </Button>
        </div>
      </div>
    </div>
  );
}

function Side({
  title,
  empty,
  cards,
  picked,
  onChange,
}: {
  title: string;
  empty: string;
  cards: TradeMatchCard[];
  picked: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
}) {
  const toggle = (cardId: string) => {
    const next = new Set(picked);
    if (next.has(cardId)) next.delete(cardId);
    else if (next.size < COMPARE_MAX) next.add(cardId);
    onChange(next);
  };
  return (
    <section className="flex flex-col gap-2.5">
      <h2 className="text-[15px] font-extrabold text-text-primary">{title}</h2>
      {cards.length === 0 ? (
        <p className="text-[13px] text-text-muted">{empty}</p>
      ) : (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {cards.map((card) => {
            const on = picked.has(card.cardId);
            return (
              <button
                key={card.cardId}
                type="button"
                role="checkbox"
                aria-checked={on}
                aria-label={card.name}
                onClick={() => toggle(card.cardId)}
                className="flex min-w-0 cursor-pointer flex-col gap-1 text-left"
              >
                <span
                  className={cn(
                    "relative block aspect-[63/88] w-full overflow-hidden rounded-[6px] border-2 bg-elevated",
                    on ? "border-accent" : "border-border opacity-55",
                  )}
                >
                  {card.imageUrl && (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={card.imageUrl}
                      alt=""
                      loading="lazy"
                      className="size-full object-contain"
                    />
                  )}
                  {on && (
                    <span className="absolute top-1 right-1 flex size-5 items-center justify-center rounded-full bg-accent text-accent-contrast">
                      <Check className="size-3.5" aria-hidden="true" />
                    </span>
                  )}
                  <QuantityBadge
                    quantity={card.quantity}
                    className="absolute right-1 bottom-1"
                  />
                </span>
                <span className="truncate text-[11px] text-text-secondary">
                  {card.name}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
