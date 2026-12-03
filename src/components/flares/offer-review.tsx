"use client";

import { useState, useTransition } from "react";
import { Check } from "lucide-react";

import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/controls";
import { Stepper } from "@/components/ui/stepper";
import { QuantityBadge } from "@/components/ui/quantity-badge";
import { OfferCardViewer } from "@/components/flares/offer-card-viewer";
import { OFFER_EMPTY_LINE } from "@/lib/local/offer-message";
import { selectionSummary } from "@/lib/feed/offer-copy";
import { MAX_OFFER_MESSAGE } from "@/lib/matching/schema";

/**
 * "I have these": the review before an offer goes.
 *
 * One sheet for every place an offer starts: the card viewer, a post's
 * full list and a hunt on a profile. The caller owns the selection and
 * the server call; this lists what was picked, takes the one optional
 * message, and says what happened - including which cards could not
 * be taken, by name, so nobody wonders why two of three went. The
 * server refuses a card only when it is no longer up; somebody else's
 * offer never gates yours.
 *
 * THE NUMBER IS RAISED HERE. The audit of 2026-10-02: "Viewer offers
 * always send 1 copy... The review shows '1 copy' as plain text, with
 * no stepper." So every line carries a stepper, capped at what the
 * line allows, and a Remove; the viewer's picks come in as one copy
 * each and this is where they become three. Since build 122 both live
 * in the full card view a click on a card opens, and taking the last
 * card out leaves the review up with Send disabled and a line saying
 * why.
 *
 * The same sheet reviews an offer on a trade binder's cards. That one
 * sends a message rather than raising a hand, so its words come in as
 * props (the send button, the note's placeholder and limit) and it
 * closes on a send instead of saying "Offer sent": the binder says
 * what happened, with the way into the chat. Every prop has the
 * Flare's value as its default, so a Flare review is drawn exactly as
 * it always was.
 */

export interface OfferLine {
  /** What the server keys the line by: the Flare's id. */
  key: string;
  name: string;
  imageUrl: string | null;
  printingLabel: string | null;
  quantity: number;
  /** The most the line allows: the card's remaining, or its quantity. */
  max: number;
}

export interface OfferOutcome {
  ok: boolean;
  message?: string;
  offered?: number;
  /** Keys refused by the server. */
  refused: string[];
}

/**
 * The selection a list of offerable cards builds up: which lines, and
 * how many copies of each, never above what the line allows. The
 * summary it prints is `selectionSummary` in lib/feed/offer-copy, a
 * plain module, so the server-rendered card can say the same words.
 */
export function useSelection(maxFor: (key: string) => number) {
  const [selected, setSelected] = useState<Record<string, number>>({});
  const keys = Object.keys(selected);
  const remove = (key: string) =>
    setSelected((current) => {
      const rest = { ...current };
      delete rest[key];
      return rest;
    });
  return {
    selected,
    has: (key: string) => key in selected,
    quantity: (key: string) => selected[key] ?? 0,
    toggle: (key: string) =>
      setSelected((current) => {
        if (key in current) {
          const rest = { ...current };
          delete rest[key];
          return rest;
        }
        return { ...current, [key]: Math.min(1, Math.max(1, maxFor(key))) };
      }),
    setQuantity: (key: string, value: number) =>
      setSelected((current) => ({
        ...current,
        [key]: Math.max(1, Math.min(maxFor(key), Math.round(value))),
      })),
    remove,
    clear: () => setSelected({}),
    count: keys.length,
    copies: keys.reduce((sum, key) => sum + (selected[key] ?? 0), 0),
  };
}

export function OfferReview({
  open,
  onClose,
  lines,
  onQuantity,
  onRemove,
  onSubmit,
  onSent,
  sendLabel = "Send offer",
  notePlaceholder = "Where to find you, or what you would take for them",
  noteMax = MAX_OFFER_MESSAGE,
  closeOnSent = false,
}: {
  open: boolean;
  onClose: () => void;
  lines: OfferLine[];
  /** The stepper on a line moved; the caller clamps and keeps it. */
  onQuantity: (key: string, value: number) => void;
  /** A line's Remove was pressed. */
  onRemove: (key: string) => void;
  onSubmit: (message: string) => Promise<OfferOutcome>;
  /** Called once an offer landed, so the caller can clear its selection. */
  onSent: () => void;
  /** The send button's word. A binder's offer says its own. */
  sendLabel?: string;
  /** What the empty message field suggests. */
  notePlaceholder?: string;
  /** The message's limit. */
  noteMax?: number;
  /**
   * Close on a send rather than saying "Offer sent" here: the caller
   * says what happened (a binder's offer, with its way into the chat).
   */
  closeOnSent?: boolean;
}) {
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ offered: number; refused: string[] } | null>(null);
  const [pending, start] = useTransition();

  const copies = lines.reduce((sum, line) => sum + line.quantity, 0);
  const refusedNames = (keys: string[]) =>
    keys
      .map((key) => lines.find((line) => line.key === key)?.name)
      .filter((name): name is string => Boolean(name));

  /* The card open in the full view, by its place in the row. */
  const [viewing, setViewing] = useState<number | null>(null);
  const closeViewer = () => setViewing(null);

  const close = () => {
    setError(null);
    setSent(null);
    setMessage("");
    setViewing(null);
    onClose();
  };

  const send = () => {
    if (pending || lines.length === 0) return;
    setError(null);
    start(async () => {
      const outcome = await onSubmit(message);
      if (!outcome.ok) {
        const names = refusedNames(outcome.refused);
        setError(
          names.length > 0
            ? `${outcome.message ?? "Could not send the offer."} ${names.join(", ")} could not be taken.`
            : (outcome.message ?? "Could not send the offer."),
        );
        return;
      }
      if (closeOnSent) {
        onSent();
        close();
        return;
      }
      setSent({ offered: outcome.offered ?? lines.length, refused: outcome.refused });
      onSent();
    });
  };

  return (
    <Sheet
      open={open}
      onClose={close}
      title={sent ? "Offer sent" : "Review your offer"}
      footer={
        sent ? (
          <Button type="button" onClick={close} className="w-full">
            Done
          </Button>
        ) : (
          <div className="flex flex-col gap-2">
            {lines.length > 0 && (
              <p className="text-xs text-text-muted tabular-nums">
                {selectionSummary(lines.length, copies)}
              </p>
            )}
            <Button
              type="button"
              onClick={send}
              disabled={pending || lines.length === 0}
              className="w-full"
            >
              {pending ? "Sending…" : sendLabel}
            </Button>
          </div>
        )
      }
    >
      {sent ? (
        <div className="flex flex-col gap-2">
          <p className="flex items-center gap-2 font-semibold text-accent">
            <Check className="size-5" aria-hidden="true" />
            {sent.offered === 1
              ? "They know you have it."
              : `They know you have ${sent.offered} of these.`}
          </p>
          {sent.refused.length > 0 && (
            <p className="text-sm text-text-secondary">
              {refusedNames(sent.refused).join(", ")} could not be taken, so{" "}
              {sent.refused.length === 1 ? "that one" : "those"} did not go.
            </p>
          )}
          <p className="text-sm text-text-secondary">
            Your name is on the offer. Keep an eye on your messages.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {/*
           * THE CARDS, AS ONE ROW (founder, build 122). This was a
           * column of wide rows, so two cards scrolled the sheet. Now
           * the row is one height whatever the count, with nothing under
           * the cards; a click opens the full view, where the count is
           * raised and a card is taken out. The app draws the same row.
           */}
          {lines.length > 0 ? (
            <div className="-mx-4 flex snap-x [scrollbar-width:none] gap-2 overflow-x-auto px-4 py-1 [&::-webkit-scrollbar]:hidden">
              {lines.map((line, index) => (
                <button
                  key={line.key}
                  type="button"
                  onClick={() => setViewing(index)}
                  aria-label={`View ${line.name}`}
                  className="relative w-24 shrink-0 cursor-pointer snap-start overflow-hidden rounded-[6px] border border-border bg-elevated transition-transform hover:ring-2 hover:ring-accent/60 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none active:scale-95"
                >
                  <span className="block aspect-[63/88] w-full">
                    {line.imageUrl && (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={line.imageUrl}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="size-full object-contain"
                      />
                    )}
                  </span>
                  <QuantityBadge
                    quantity={line.quantity}
                    size="md"
                    className="absolute top-1 left-1"
                  />
                </button>
              ))}
            </div>
          ) : (
            <p className="text-sm text-text-secondary">{OFFER_EMPTY_LINE}</p>
          )}
          {viewing !== null && (
            <OfferCardViewer
              cards={lines.map((line) => ({
                key: line.key,
                imageUrl: line.imageUrl,
                name: line.name,
                caption: line.printingLabel ?? "Any printing",
              }))}
              index={viewing}
              onClose={closeViewer}
              onRemove={onRemove}
              below={(key) => {
                const line = lines.find((entry) => entry.key === key);
                if (!line || line.max <= 1) return null;
                return (
                  <Stepper
                    value={line.quantity}
                    min={1}
                    max={line.max}
                    label={`copies of ${line.name}`}
                    onChange={(value) => onQuantity(line.key, value)}
                  />
                );
              }}
            />
          )}
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-text-secondary">
              Message <span className="font-normal text-text-muted">Optional</span>
            </span>
            <Textarea
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              maxLength={noteMax}
              rows={2}
              placeholder={notePlaceholder}
              className="min-h-0"
            />
          </label>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
        </div>
      )}
    </Sheet>
  );
}
