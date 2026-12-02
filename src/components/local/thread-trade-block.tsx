"use client";

import { useState } from "react";
import {
  ArrowLeftRight,
  BookOpen,
  Check,
  Handshake,
  QrCode,
  ScanLine,
  Undo2,
  X,
} from "lucide-react";

import { CardSearch } from "@/components/cards/card-search";
import { HandshakeCodeSheet, HandshakeScanSheet } from "@/components/trades/handshake";
import { Button } from "@/components/ui/button";
import { Stepper } from "@/components/ui/stepper";
import {
  pickBasePrinting,
  printingLabel,
  type CardPrinting,
  type CardResult,
} from "@/lib/cards/schema";
import { cn } from "@/lib/cn";
import { THREAD_TRADE_QUANTITY_MAX, WE_TRADED } from "@/lib/trades/thread-trade-copy";
import {
  inLine,
  NEW_TRADE_BINDER,
  outLine,
  UNDO,
} from "@/lib/trades/trade-binder-copy";
import type { TradeBinderAction, TradeBinderState } from "@/lib/trades/trade-binders";
import type { ProposeInput, ThreadTrade } from "@/lib/trades/thread-trades";

/**
 * "We traded", inside a conversation.
 *
 * The audit: "zero confirmed trades in 30 days suggests confirming is
 * too hard, and confirming is the only way to earn Embers." A trade
 * could only be written in a room. Now either side of a conversation
 * says it here, the other side is asked, and the second tap pays both.
 *
 * Three states, drawn from the newest trade the thread carries:
 *
 *   a) nothing pending: the last settled trade as one muted line, and
 *      the form once "We traded" is tapped;
 *   b) pending, and the viewer said it: a card that says so and waits;
 *   c) pending, and the viewer is the one asked: the same card with
 *      "Yes, we did" and "No".
 *
 * Prop-driven on purpose. The screen that hosts it owns the action
 * calls and the reload; this component only knows what to draw and
 * what to say, so it can be rendered in every state without a
 * database behind it. The app's thread screen draws the same three
 * states with the same words.
 */

const LABEL = "text-sm font-medium text-text-secondary";

/* The handshake's words, the app's too (mobile/src/screens/thread.tsx). */
const SHOW_CODE = "Show code";
const SCAN_CODE = "Scan their code";

type Direction = "got" | "gave";

export function ThreadTradeBlock({
  trade,
  kind,
  cardName,
  withName,
  imagesEnabled,
  playerGames,
  onPropose,
  onAnswer,
  pending,
  error,
  composing,
  onComposingChange,
  showCode = false,
  onShowCodeChange,
  onSettled,
  swapLabel = null,
  onBinders,
}: {
  trade: ThreadTrade | null;
  kind: "flare" | "want" | "direct";
  /** The conversation's card, when it has one. */
  cardName: string | null;
  withName: string | null;
  imagesEnabled: boolean;
  playerGames: readonly string[];
  onPropose: (input: ProposeInput) => void;
  onAnswer: (tradeId: string, yes: boolean) => void;
  pending: boolean;
  error: string | null;
  /**
   * Whether the form is open. The thread screen controls this so the
   * chat header's ⋯ can open it too; left out, the block keeps the
   * state itself. Either way the block draws the button.
   */
  composing?: boolean;
  onComposingChange?: (open: boolean) => void;
  /**
   * The handshake code is up. The thread opens it the moment "We
   * traded" is said, since the two are usually standing together.
   */
  showCode?: boolean;
  onShowCodeChange?: (open: boolean) => void;
  /** A scan confirmed the trade: the thread reloads. */
  onSettled?: () => void;
  /** A swap from an agreed offer: the whole swap, named (2026-12-02). */
  swapLabel?: string | null;
  /** After a confirmed trade: Undo, keep, add to a binder, or skip. */
  onBinders?: (tradeId: string, answer: TradeBinderAction) => void;
}) {
  const [ownShowCode, setOwnShowCode] = useState(false);
  const [scanning, setScanning] = useState(false);
  const codeOpen = showCode || ownShowCode;
  const setCodeOpen = (next: boolean) => {
    setOwnShowCode(next);
    onShowCodeChange?.(next);
  };
  const [ownComposing, setOwnComposing] = useState(false);
  const controlled = onComposingChange !== undefined;
  const open = controlled ? (composing ?? false) : ownComposing;
  const setOpen = (next: boolean) => {
    if (controlled) onComposingChange(next);
    else setOwnComposing(next);
  };

  const they = withName ?? "They";

  /* "We traded", one line, only while there is something to do
     (2026-12-02): "so much dead space in that block ... simple and
     contextual", and no hint under it. The app's trade-strip.tsx. */

  /* b) The viewer's own word, waiting on the other side's. */
  if (trade && trade.status === "pending" && trade.saidByYou) {
    return (
      <>
        <TradeLine waiting={false}>
          <span className="min-w-0 flex-1 text-sm text-text-secondary">
            Waiting on {they} to confirm {swapLabel ?? tradeName(trade)}
          </span>
          <RoundButton label={SHOW_CODE} onClick={() => setCodeOpen(true)}>
            <QrCode className="size-4" aria-hidden="true" />
          </RoundButton>
        </TradeLine>
        {error && <ErrorLine>{error}</ErrorLine>}
        <HandshakeCodeSheet
          tradeId={trade.id}
          withName={withName}
          open={codeOpen}
          onClose={() => setCodeOpen(false)}
          onConfirmed={() => {
            setCodeOpen(false);
            onSettled?.();
          }}
        />
      </>
    );
  }

  /* c) The other side's word, and the viewer's answer is what it waits for. */
  if (trade && trade.status === "pending" && trade.awaitingYou) {
    return (
      <>
        <TradeLine waiting>
          <span className="min-w-0 flex-1 text-sm font-bold text-text-primary">
            {they} says you {swapLabel ? "swapped" : "traded"}{" "}
            {swapLabel ?? tradeName(trade)}
          </span>
          <RoundButton
            label="Yes, we traded"
            primary
            disabled={pending}
            onClick={() => onAnswer(trade.id, true)}
          >
            <Check className="size-4" aria-hidden="true" />
          </RoundButton>
          <RoundButton
            label="No, we didn't"
            disabled={pending}
            onClick={() => onAnswer(trade.id, false)}
          >
            <X className="size-4" aria-hidden="true" />
          </RoundButton>
          <RoundButton
            label={SCAN_CODE}
            disabled={pending}
            onClick={() => setScanning(true)}
          >
            <ScanLine className="size-4" aria-hidden="true" />
          </RoundButton>
        </TradeLine>
        {error && <ErrorLine>{error}</ErrorLine>}
        <HandshakeScanSheet
          open={scanning}
          onClose={() => setScanning(false)}
          onConfirmed={() => {
            setScanning(false);
            onSettled?.();
          }}
        />
      </>
    );
  }

  /* a) Nothing pending: what was settled last, and the form on request. */

  /* No settled line and no pill (2026-12-02): a confirmed trade leaves
     its line in the chat, and "We traded" is in the "⋯" until there is
     something to answer. The form opens from there. */
  return (
    <div className="flex flex-col gap-2">
      {trade && trade.status === "confirmed" && trade.binder && onBinders ? (
        <BinderLines
          state={trade.binder}
          pending={pending}
          onAnswer={(answer) => onBinders(trade.id, answer)}
        />
      ) : null}
      {open ? (
        <ProposeForm
          kind={kind}
          cardName={cardName}
          imagesEnabled={imagesEnabled}
          playerGames={playerGames}
          onPropose={onPropose}
          onCancel={() => setOpen(false)}
          pending={pending}
          error={error}
        />
      ) : null}
    </div>
  );
}

/**
 * The button that opens the form, in plain sight above the composer.
 *
 * It lived only in the chat header's ⋯ for a while, behind View
 * profile, and the audit this block opens with had already said what
 * that costs: "zero confirmed trades in 30 days suggests confirming is
 * too hard". The one action a conversation exists to end in should not
 * need a menu to find. Small on purpose: the founder did not want
 * massive buttons in the chat, so it is a pill the size of a chip, and
 * the ⋯ still has it for the thumb that learned it there. The app's
 * thread draws the same pill in the same place.
 */
export function TradeTrigger({
  onClick,
  className,
}: {
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-accent/40 bg-accent/10 px-3.5 text-sm font-semibold text-accent hover:border-accent/70",
        className,
      )}
    >
      <Handshake className="size-4" aria-hidden="true" />
      {WE_TRADED}
    </button>
  );
}

/**
 * The form. A thread with a card names it and asks only how many; a
 * direct message asks which card and which way it went, the same two
 * controls the log-trade form draws.
 */
function ProposeForm({
  kind,
  cardName,
  imagesEnabled,
  playerGames,
  onPropose,
  onCancel,
  pending,
  error,
}: {
  kind: "flare" | "want" | "direct";
  cardName: string | null;
  imagesEnabled: boolean;
  playerGames: readonly string[];
  onPropose: (input: ProposeInput) => void;
  onCancel: () => void;
  pending: boolean;
  error: string | null;
}) {
  const direct = kind === "direct";
  const [direction, setDirection] = useState<Direction>("got");
  const [card, setCard] = useState<{
    card: CardResult;
    printing: CardPrinting | null;
  } | null>(null);
  const [quantity, setQuantity] = useState(1);

  const ready = !direct || card !== null;

  const submit = () => {
    if (pending || !ready) return;
    if (direct) {
      onPropose({
        cardId: card?.card.id ?? null,
        printingId: card?.printing?.id ?? null,
        quantity,
        got: direction === "got",
      });
    } else {
      onPropose({ quantity });
    }
  };

  return (
    <div className="flex flex-col gap-4 rounded-[var(--radius-control)] border border-border bg-elevated/60 p-3">
      {direct ? (
        <>
          <div className="flex flex-col gap-2">
            <p className={LABEL}>Card</p>
            {card ? (
              <ChosenCard
                card={card.card}
                printing={card.printing}
                imagesEnabled={imagesEnabled}
                onChange={() => setCard(null)}
              />
            ) : (
              <CardSearch
                imagesEnabled={imagesEnabled}
                playerGames={playerGames}
                onSelect={(picked, printing) =>
                  setCard({ card: picked, printing: printing ?? null })
                }
              />
            )}
          </div>

          <div
            role="radiogroup"
            aria-label="Which way the card went"
            className="grid grid-cols-2 gap-1 rounded-[var(--radius-control)] border border-border bg-canvas p-1"
          >
            {(
              [
                ["got", "I got it"],
                ["gave", "I gave it"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={direction === value}
                onClick={() => setDirection(value)}
                className={cn(
                  "cursor-pointer rounded-[8px] py-2 text-sm font-semibold transition-colors",
                  direction === value
                    ? "bg-accent text-accent-contrast"
                    : "text-text-secondary hover:text-text-primary",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="text-sm text-text-primary">
          Traded: <span className="font-semibold">{cardName ?? "this card"}</span>
        </p>
      )}

      <div className="flex items-center justify-between gap-3">
        <p className={LABEL}>Copies</p>
        <Stepper
          value={quantity}
          min={1}
          max={THREAD_TRADE_QUANTITY_MAX}
          onChange={setQuantity}
          label="copies"
          disabled={pending}
        />
      </div>

      <p className="text-xs text-text-muted">
        Next you show them a code to scan. That confirms it and pays you both.
      </p>

      {error && <ErrorLine>{error}</ErrorLine>}

      <div className="flex items-center gap-3">
        <Button type="button" size="sm" onClick={submit} disabled={pending || !ready}>
          {pending ? "Marking…" : "Mark as traded"}
        </Button>
        <button
          type="button"
          onClick={onCancel}
          disabled={pending}
          className="text-sm font-semibold text-text-secondary hover:text-text-primary"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

/** The picked card as a row, with the way to pick again. */
function ChosenCard({
  card,
  printing,
  imagesEnabled,
  onChange,
}: {
  card: CardResult;
  printing: CardPrinting | null;
  imagesEnabled: boolean;
  onChange: () => void;
}) {
  const art = printing ?? pickBasePrinting(card.printings, card.exactName);
  const label = printing ? printingLabel(printing, card.exactName) : "Any printing";

  return (
    <div className="flex items-center gap-3 rounded-[var(--radius-control)] border border-border bg-elevated p-2.5">
      <span className="block h-14 w-10 shrink-0 overflow-hidden rounded-[6px] border border-border bg-surface">
        {imagesEnabled && art?.imageUrl && (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={art.imageUrl} alt="" className="size-full object-cover" />
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-semibold text-text-primary">
          {card.exactName}
        </span>
        <span className="truncate font-mono text-xs text-text-muted">
          {card.canonicalCardNumber}
          {label ? ` · ${label}` : ""}
        </span>
      </span>
      <button
        type="button"
        onClick={onChange}
        className="shrink-0 cursor-pointer text-sm font-semibold text-accent hover:underline"
      >
        Change
      </button>
    </div>
  );
}

/** The pending states' card: an accent handshake beside the words. */
/** "Luffy", or "Luffy ×2". */
function tradeName(trade: ThreadTrade): string {
  return trade.quantity > 1 ? `${trade.cardName} ×${trade.quantity}` : trade.cardName;
}

/** The one line: a pill the height of a chip row. */
/**
 * What a confirmed trade did to the binders (2026-12-02), one line each:
 * "Took Luffy out of Trades" with Undo, and "Add Charizard to [Trades]"
 * with ✓ and ✕. The app's trade-strip.tsx BinderStrip.
 */
function BinderLines({
  state,
  pending,
  onAnswer,
}: {
  state: TradeBinderState;
  pending: boolean;
  onAnswer: (answer: TradeBinderAction) => void;
}) {
  const [binderId, setBinderId] = useState<string | null>(state.addTo);
  return (
    <>
      {state.out.length > 0 && (
        <TradeLine waiting={false} icon="binder">
          <span className="min-w-0 flex-1 text-sm text-text-secondary">
            {outLine(state.out)}
          </span>
          <button
            type="button"
            disabled={pending}
            onClick={() => onAnswer({ action: "undo" })}
            className="flex h-9 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-border px-3 text-sm font-bold text-text-primary hover:bg-surface disabled:opacity-60"
          >
            <Undo2 className="size-4" aria-hidden="true" />
            {UNDO}
          </button>
          <RoundButton
            label="Done"
            disabled={pending}
            onClick={() => onAnswer({ action: "ok" })}
          >
            <X className="size-4" aria-hidden="true" />
          </RoundButton>
        </TradeLine>
      )}
      {state.in.length > 0 && (
        <TradeLine waiting icon="binder">
          <span className="min-w-0 flex-1 text-sm font-bold text-text-primary">
            {inLine(state.in)}{" "}
            {state.binders.length > 0 ? (
              <select
                aria-label="Binder"
                value={binderId ?? ""}
                onChange={(event) => setBinderId(event.target.value || null)}
                className="cursor-pointer rounded-md bg-surface px-1.5 py-0.5 font-bold text-accent"
              >
                {state.binders.map((binder) => (
                  <option key={binder.id} value={binder.id}>
                    {binder.name}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-accent">{NEW_TRADE_BINDER}</span>
            )}
          </span>
          <RoundButton
            label="Add"
            primary
            disabled={pending}
            onClick={() => onAnswer({ action: "add", binderId })}
          >
            <Check className="size-4" aria-hidden="true" />
          </RoundButton>
          <RoundButton
            label="Don't add"
            disabled={pending}
            onClick={() => onAnswer({ action: "skip" })}
          >
            <X className="size-4" aria-hidden="true" />
          </RoundButton>
        </TradeLine>
      )}
    </>
  );
}

function TradeLine({
  waiting,
  icon = "trade",
  children,
}: {
  waiting: boolean;
  icon?: "trade" | "binder";
  children: React.ReactNode;
}) {
  const Icon = icon === "binder" ? BookOpen : ArrowLeftRight;
  return (
    <div
      className={cn(
        "flex min-h-12 items-center gap-2 rounded-full border bg-elevated py-1 pr-1.5 pl-4",
        waiting ? "border-accent" : "border-border",
      )}
    >
      <Icon
        className={cn("size-4 shrink-0", waiting ? "text-accent" : "text-text-muted")}
        aria-hidden="true"
      />
      {children}
    </div>
  );
}

function RoundButton({
  label,
  primary = false,
  disabled = false,
  onClick,
  children,
}: {
  label: string;
  primary?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors disabled:opacity-60",
        primary
          ? "bg-accent text-accent-contrast hover:bg-accent-hover"
          : "border border-border text-text-primary hover:bg-surface",
      )}
    >
      {children}
    </button>
  );
}

function ErrorLine({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="text-sm text-danger">
      {children}
    </p>
  );
}
