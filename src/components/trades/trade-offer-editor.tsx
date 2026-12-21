"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
  ASKED_FOR,
  DECLINE,
  OFFER_DROPPED,
  offerStatusLine,
  SEND_BACK,
  WITHDRAW,
  YOU_GET,
  YOU_GIVE,
} from "@/lib/trades/trade-offer-copy";
import type { OfferLine } from "@/lib/trades/offer-lines";
import type { OfferBinder, OfferCard, OfferView } from "@/lib/trades/trade-offers";

type Picks = Record<string, number>;
const toPicks = (cards: { entryId: string; quantity: number }[]): Picks =>
  Object.fromEntries(cards.map((card) => [card.entryId, card.quantity]));
/*
 * Back to lines: a binder entry by its id, a catalogue card asked for
 * (2026-12-03) by its card and art, never by the key it is drawn under.
 */
const toLines = (picks: Picks, offered: OfferCard[]): OfferLine[] =>
  Object.entries(picks).flatMap(([key, quantity]): OfferLine[] => {
    const asked = offered.find((card) => card.catalogue && card.entryId === key);
    if (asked)
      return [{ cardId: asked.cardId, printingId: asked.printingId, quantity }];
    return key.startsWith("catalogue:") ? [] : [{ entryId: key, quantity }];
  });
/* The catalogue cards on one side, drawn as one more shelf to pick from. */
const withAsked = (binders: OfferBinder[], cards: OfferCard[]): OfferBinder[] => {
  const asked = cards.filter(
    (card) => card.catalogue || !binders.some((binder) => binder.id === card.binderId),
  );
  return asked.length > 0
    ? [...binders, { id: "asked", name: ASKED_FOR, cover: "", cards: asked }]
    : binders;
};
const same = (a: Picks, b: Picks) =>
  Object.keys(a).length === Object.keys(b).length &&
  Object.entries(a).every(([key, value]) => b[key] === value);

/** Both sides' binders, every card a click in or out; the move at the foot. */
export function TradeOfferEditor({ offer }: { offer: OfferView }) {
  const router = useRouter();
  const [get, setGet] = useState<Picks>(() => toPicks(offer.youGet));
  const [give, setGive] = useState<Picks>(() => toPicks(offer.youGive));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const editable = offer.yourTurn;
  const waiting =
    !offer.yourTurn && (offer.status === "open" || offer.status === "countered");
  const changed =
    !same(get, toPicks(offer.youGet)) || !same(give, toPicks(offer.youGive));
  const back = `/local?thread=${encodeURIComponent(offer.threadId)}`;

  const act = (
    input:
      | {
          action: "change";
          get: OfferLine[];
          give: OfferLine[];
        }
      | { action: "accept" }
      | { action: "decline" }
      | { action: "withdraw" },
  ) =>
    start(async () => {
      setError(null);
      const result = await safeAction(
        () =>
          input.action === "withdraw"
            ? withdrawTradeOfferAction(offer.id)
            : answerTradeOfferAction(offer.id, input),
        { ok: false as const, message: OFFER_DROPPED },
      );
      if (result.ok) router.push(back);
      else setError(result.message);
    });

  return (
    <div className="flex flex-col gap-6 pb-28">
      <p className="text-sm text-text-secondary">
        {offerStatusLine(
          offer.status,
          offer.yourTurn,
          offer.them.displayName,
          offer.withdrawnBy,
        )}
      </p>
      {offer.note && <p className="text-sm text-text-secondary">“{offer.note}”</p>}
      <Half
        title={`${YOU_GET} · from ${offer.them.displayName}`}
        binders={withAsked(offer.theirBinders, offer.youGet)}
        picks={get}
        editable={editable}
        onPicks={setGet}
      />
      <Half
        title={`${YOU_GIVE} · from your binders`}
        binders={withAsked(offer.yourBinders, offer.youGive)}
        picks={give}
        editable={editable}
        onPicks={setGive}
        empty="No binders of yours are on this offer."
      />
      {editable ? (
        <div className="fixed inset-x-4 bottom-24 z-40 mx-auto flex max-w-xl flex-col gap-2 rounded-[var(--radius-panel)] border border-border bg-canvas p-3 shadow-[var(--shadow-panel)]">
          {error && <p className="text-sm text-danger">{error}</p>}
          <p className="text-sm text-text-secondary">
            You get {Object.keys(get).length} · you give {Object.keys(give).length}
          </p>
          <div className="flex gap-2">
            {changed || offer.youGet.length === 0 ? (
              <button
                type="button"
                disabled={
                  pending ||
                  (Object.keys(get).length === 0 && Object.keys(give).length === 0)
                }
                onClick={() =>
                  act({
                    action: "change",
                    get: toLines(get, offer.youGet),
                    give: toLines(give, offer.youGive),
                  })
                }
                className={cn(buttonStyles("primary", "md"), "flex-1 cursor-pointer")}
              >
                {SEND_BACK}
              </button>
            ) : (
              <button
                type="button"
                disabled={pending}
                onClick={() => act({ action: "accept" })}
                className={cn(buttonStyles("primary", "md"), "flex-1 cursor-pointer")}
              >
                {ACCEPT}
              </button>
            )}
            <button
              type="button"
              disabled={pending}
              onClick={() => act({ action: "decline" })}
              className={cn(buttonStyles("secondary", "md"), "cursor-pointer")}
            >
              {DECLINE}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <Link href={back} className={buttonStyles("secondary", "md")}>
            Back to the chat
          </Link>
          {waiting && (
            <button
              type="button"
              disabled={pending}
              onClick={() => act({ action: "withdraw" })}
              className={cn(buttonStyles("ghost", "md"), "cursor-pointer")}
            >
              {WITHDRAW}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Half({
  title,
  binders,
  picks,
  editable,
  onPicks,
  empty,
}: {
  title: string;
  binders: OfferBinder[];
  picks: Picks;
  editable: boolean;
  onPicks: (next: Picks) => void;
  empty?: string;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-extrabold text-text-primary">{title}</h2>
      {binders.length === 0 && (
        <p className="text-sm text-text-muted">{empty ?? "Nothing to pick from."}</p>
      )}
      {binders.map((binder) => (
        <div key={binder.id} className="flex flex-col gap-2">
          <p className="text-sm font-bold text-text-muted">{binder.name}</p>
          <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6">
            {binder.cards.map((card) => {
              const on = Boolean(picks[card.entryId]);
              return (
                <li key={card.entryId}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    aria-label={card.name}
                    disabled={!editable}
                    onClick={() => {
                      const next = { ...picks };
                      if (on) delete next[card.entryId];
                      else next[card.entryId] = 1;
                      onPicks(next);
                    }}
                    className={cn(
                      "relative block w-full cursor-pointer rounded-[6px] border-2 transition-opacity",
                      on ? "border-accent" : "border-transparent",
                      !editable && !on && "opacity-45",
                    )}
                  >
                    {card.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={card.imageUrl}
                        alt=""
                        loading="lazy"
                        className="aspect-[63/88] w-full rounded-[4px] object-cover"
                      />
                    ) : (
                      <span className="flex aspect-[63/88] w-full items-center justify-center rounded-[4px] bg-elevated p-1 text-center text-[10px] text-text-muted">
                        {card.name}
                      </span>
                    )}
                    {on && (
                      <span className="absolute top-1 right-1 flex size-5 items-center justify-center rounded-full bg-accent">
                        <Check
                          className="size-3.5 text-accent-contrast"
                          aria-hidden="true"
                        />
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
