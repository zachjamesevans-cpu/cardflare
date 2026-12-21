"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import { Check, ChevronLeft, Library, Plus, Search } from "lucide-react";

import { OfferCardViewer } from "@/components/flares/offer-card-viewer";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/controls";
import { QuantityBadge } from "@/components/ui/quantity-badge";
import { Sheet } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { Stepper } from "@/components/ui/stepper";
import { pickBasePrinting, printingLabel, type CardResult } from "@/lib/cards/schema";
import { cn } from "@/lib/cn";
import {
  pickBinderCardsAction,
  pickBindersAction,
  pickFlaresAction,
  type PickBinder,
  type PickCard,
} from "@/lib/local/chat-cards-actions";
import {
  CHAT_CARDS_COPY,
  CHAT_CARDS_MAX,
  pickedCount,
} from "@/lib/local/chat-cards-copy";
import { safeAction } from "@/lib/safe-action";
import { catalogueKey } from "@/lib/trades/offer-lines";
import {
  ADD_TO_SIDE,
  OFFER_NEEDS_A_CARD,
  REVIEW_OFFER,
  SEND_OFFER,
  SIDE_EMPTY_GET,
  SIDE_EMPTY_GIVE,
  YOU_GET,
  YOU_GIVE,
} from "@/lib/trades/trade-offer-copy";

/*
 * The Search tab's own search, loaded when "Search for a card" is
 * chosen and not with the conversation, as AddShowcaseForm loads it.
 */
const EverythingSearch = dynamic(
  () => import("@/components/feed/everything-search").then((m) => m.EverythingSearch),
  {
    ssr: false,
    loading: () => (
      <div className="flex min-h-24 items-center justify-center">
        <Spinner />
      </div>
    ),
  },
);

/**
 * THE "+" IN A CONVERSATION'S MESSAGE BOX (2026-12-03).
 *
 * The founder: a "+" left of the message box, Instagram's, that bubbles
 * open two choices, Binders and Search for a card. Cards picked from
 * either pile up in one tray; then "Send to chat" talks about them or
 * "Offer" starts a trade with them. Only cards from your own binders go
 * on "You give"; a card from the catalogue is talked about or asked for.
 * The app's chat-cards screens draw the same pieces in the same order.
 */

/** One picked card: where it came from decides which side it may go on. */
export interface ChatPick {
  /** The binder entry, or `catalogueKey` for a card with no binder. */
  key: string;
  entryId: string | null;
  cardId: string;
  printingId: string | null;
  name: string;
  number: string;
  imageUrl: string | null;
  printingLabel: string | null;
  /** Yours (a binder of yours), theirs (a binder of theirs), or anything else. */
  from: "yours" | "theirs" | "catalogue";
  quantity: number;
  /** The most copies the line allows. */
  max: number;
}

export type PickSource = "yours" | "theirs" | "flares" | "search";

const pickOf = (card: PickCard, from: ChatPick["from"]): ChatPick => ({
  key: card.entryId ?? catalogueKey(card.cardId, card.printingId),
  entryId: card.entryId,
  cardId: card.cardId,
  printingId: card.printingId,
  name: card.name,
  number: card.number,
  imageUrl: card.imageUrl,
  printingLabel: card.printingLabel,
  from: card.entryId ? from : "catalogue",
  quantity: 1,
  max: card.entryId ? Math.max(1, card.quantity) : 99,
});

/**
 * The "+" and the menu it bubbles open: scaled and faded out of the
 * button's own corner, never a sheet sliding up. A click anywhere else,
 * or Escape, folds it back.
 */
export function PlusMenu({
  onChoose,
  disabled = false,
}: {
  onChoose: (source: "binders" | "search") => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  const choose = (source: "binders" | "search") => {
    setOpen(false);
    onChoose(source);
  };

  return (
    <div ref={box} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((was) => !was)}
        disabled={disabled}
        aria-label={CHAT_CARDS_COPY.plus}
        aria-expanded={open}
        aria-haspopup="menu"
        className={cn(
          "flex size-9 cursor-pointer items-center justify-center rounded-full bg-elevated text-text-primary transition-transform duration-200 hover:bg-border focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:opacity-50 motion-reduce:transition-none",
          open && "rotate-45",
        )}
      >
        <Plus className="size-5" aria-hidden="true" />
      </button>
      <div
        role="menu"
        aria-hidden={!open}
        className={cn(
          "absolute bottom-full left-0 z-20 mb-2 flex w-52 origin-bottom-left flex-col overflow-hidden rounded-[var(--radius-card)] border border-border bg-elevated p-1 shadow-[var(--shadow-panel)]",
          "transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] motion-reduce:transition-none",
          open
            ? "scale-100 opacity-100"
            : "pointer-events-none invisible scale-[0.6] opacity-0",
        )}
      >
        <MenuRow
          icon={<Library className="size-4" aria-hidden="true" />}
          label={CHAT_CARDS_COPY.binders}
          onClick={() => choose("binders")}
          hidden={!open}
        />
        <MenuRow
          icon={<Search className="size-4" aria-hidden="true" />}
          label={CHAT_CARDS_COPY.search}
          onClick={() => choose("search")}
          hidden={!open}
        />
      </div>
    </div>
  );
}

function MenuRow({
  icon,
  label,
  onClick,
  hidden,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  hidden: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      tabIndex={hidden ? -1 : 0}
      onClick={onClick}
      className="flex cursor-pointer items-center gap-2.5 rounded-[var(--radius-control)] px-3 py-2.5 text-left text-sm font-semibold text-text-primary hover:bg-border/60 focus-visible:bg-border/60 focus-visible:outline-none"
    >
      <span className="text-accent">{icon}</span>
      {label}
    </button>
  );
}

/**
 * The picker: binders (yours or theirs), their Flares, or the whole
 * catalogue through the Search tab's own search. A tap picks or unpicks;
 * the picks are the caller's, so the tray keeps them across sources.
 */
export function CardPickerSheet({
  open,
  onClose,
  title,
  sources,
  initial,
  otherPlayerId,
  picks,
  onToggle,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  sources: PickSource[];
  initial: PickSource;
  otherPlayerId: string | null;
  picks: ChatPick[];
  onToggle: (pick: ChatPick) => void;
  footer: ReactNode;
}) {
  const [source, setSource] = useState<PickSource>(initial);
  /* Each open starts on the source that opened it. */
  const [opened, setOpened] = useState(open);
  if (open !== opened) {
    setOpened(open);
    if (open) setSource(initial);
  }
  const label: Record<PickSource, string> = {
    yours: CHAT_CARDS_COPY.yourBinders,
    theirs: CHAT_CARDS_COPY.theirBinders,
    flares: CHAT_CARDS_COPY.theirFlares,
    search: CHAT_CARDS_COPY.searchTitle,
  };
  const picked = new Set(picks.map((pick) => pick.key));
  const full = picks.length >= CHAT_CARDS_MAX;
  const toggle = (pick: ChatPick) => {
    if (!picked.has(pick.key) && full) return;
    onToggle(pick);
  };

  return (
    <Sheet open={open} onClose={onClose} title={title} footer={footer}>
      <div className="flex flex-col gap-3">
        {sources.length > 1 && (
          <div className="flex [scrollbar-width:none] gap-1.5 overflow-x-auto [&::-webkit-scrollbar]:hidden">
            {sources.map((entry) => (
              <button
                key={entry}
                type="button"
                onClick={() => setSource(entry)}
                aria-pressed={source === entry}
                className={cn(
                  "shrink-0 cursor-pointer rounded-full border px-3 py-1.5 text-xs font-bold",
                  source === entry
                    ? "border-accent bg-accent text-accent-contrast"
                    : "border-border text-text-secondary hover:text-text-primary",
                )}
              >
                {label[entry]}
              </button>
            ))}
          </div>
        )}
        {source === "search" ? (
          <SearchPick picked={picked} onToggle={toggle} />
        ) : source === "flares" && otherPlayerId ? (
          <FlarePick ownerId={otherPlayerId} picked={picked} onToggle={toggle} />
        ) : (
          <BinderPick
            key={source}
            ownerId={source === "theirs" ? otherPlayerId : null}
            from={source === "theirs" ? "theirs" : "yours"}
            picked={picked}
            onToggle={toggle}
          />
        )}
      </div>
    </Sheet>
  );
}

function BinderPick({
  ownerId,
  from,
  picked,
  onToggle,
}: {
  ownerId: string | null;
  from: "yours" | "theirs";
  picked: Set<string>;
  onToggle: (pick: ChatPick) => void;
}) {
  const [binders, setBinders] = useState<PickBinder[] | null>(null);
  const [binder, setBinder] = useState<PickBinder | null>(null);
  const [cards, setCards] = useState<PickCard[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [, start] = useTransition();

  /* A request that never came back is not an empty binder. */
  const loadBinders = useCallback(() => {
    setFailed(false);
    start(async () => {
      const found = await safeAction(() => pickBindersAction(ownerId), null);
      if (found) setBinders(found);
      else setFailed(true);
    });
  }, [ownerId]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadBinders();
  }, [loadBinders]);

  const openBinder = (next: PickBinder) => {
    setBinder(next);
    setCards(null);
    setFailed(false);
    start(async () => {
      const found = await safeAction(
        () => pickBinderCardsAction(ownerId, next.id),
        null,
      );
      if (found) setCards(found);
      else setFailed(true);
    });
  };

  if (binder) {
    return (
      <div className="flex flex-col gap-3">
        <button
          type="button"
          onClick={() => setBinder(null)}
          className="-ml-1 flex cursor-pointer items-center gap-1 self-start text-sm font-semibold text-text-secondary hover:text-text-primary"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          {binder.name}
        </button>
        {failed ? (
          <LoadFailed onRetry={() => openBinder(binder)} />
        ) : cards === null ? (
          <Loading />
        ) : cards.length === 0 ? (
          <p className="text-sm text-text-muted">{CHAT_CARDS_COPY.emptyBinder}</p>
        ) : (
          <Grid cards={cards} from={from} picked={picked} onToggle={onToggle} />
        )}
      </div>
    );
  }
  if (failed) return <LoadFailed onRetry={loadBinders} />;
  if (binders === null) return <Loading />;
  if (binders.length === 0)
    return <p className="text-sm text-text-muted">{CHAT_CARDS_COPY.noBinders}</p>;
  return (
    <ul className="flex flex-col">
      {binders.map((entry) => (
        <li key={entry.id} className="border-t border-border first:border-t-0">
          <button
            type="button"
            onClick={() => openBinder(entry)}
            className="flex w-full cursor-pointer items-center justify-between gap-3 py-3 text-left"
          >
            <span className="truncate font-semibold text-text-primary">
              {entry.name}
            </span>
            <span className="shrink-0 text-xs text-text-muted tabular-nums">
              {entry.count}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The list did not come back, and the way to ask again. */
function LoadFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <p role="alert" className="text-sm text-danger">
      Could not load these.{" "}
      <button
        type="button"
        onClick={onRetry}
        className="cursor-pointer font-semibold underline underline-offset-2"
      >
        Try again
      </button>
    </p>
  );
}

function FlarePick({
  ownerId,
  picked,
  onToggle,
}: {
  ownerId: string;
  picked: Set<string>;
  onToggle: (pick: ChatPick) => void;
}) {
  const [cards, setCards] = useState<PickCard[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [, start] = useTransition();
  const load = useCallback(() => {
    setFailed(false);
    start(async () => {
      const found = await safeAction(() => pickFlaresAction(ownerId), null);
      if (found) setCards(found);
      else setFailed(true);
    });
  }, [ownerId]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);
  if (failed) return <LoadFailed onRetry={load} />;
  if (cards === null) return <Loading />;
  if (cards.length === 0)
    return <p className="text-sm text-text-muted">{CHAT_CARDS_COPY.noBinders}</p>;
  return <Grid cards={cards} from="catalogue" picked={picked} onToggle={onToggle} />;
}

/**
 * The catalogue, through the Search tab's search. A result shows its
 * arts, the way the card page does, and the art chosen is what is added.
 */
function SearchPick({
  picked,
  onToggle,
}: {
  picked: Set<string>;
  onToggle: (pick: ChatPick) => void;
}) {
  const [card, setCard] = useState<CardResult | null>(null);
  const [art, setArt] = useState(0);

  if (!card) {
    return (
      <EverythingSearch
        onChatPick={(next) => {
          setCard(next);
          const base = pickBasePrinting(next.printings, next.exactName);
          const arts = next.printings.filter((printing) => printing.imageUrl);
          setArt(
            Math.max(0, base ? arts.findIndex((entry) => entry.id === base.id) : 0),
          );
        }}
      />
    );
  }

  const arts = card.printings.filter((printing) => printing.imageUrl);
  const shown = arts[art] ?? null;
  const key = catalogueKey(card.id, shown?.id ?? null);
  const already = picked.has(key);
  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        onClick={() => setCard(null)}
        className="-ml-1 flex cursor-pointer items-center gap-1 self-start text-sm font-semibold text-text-secondary hover:text-text-primary"
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
        {CHAT_CARDS_COPY.searchTitle}
      </button>
      <div className="mx-auto w-44 overflow-hidden rounded-[8px] border border-border bg-elevated">
        <span className="block aspect-[63/88] w-full">
          {shown?.imageUrl && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={shown.imageUrl} alt="" className="size-full object-contain" />
          )}
        </span>
      </div>
      <p className="text-center text-sm">
        <span className="font-semibold text-text-primary">{card.exactName}</span>
        <span className="block text-xs text-text-muted">
          {card.canonicalCardNumber}
          {shown
            ? ` · ${printingLabel(shown, card.exactName) ?? shown.setName ?? ""}`
            : ""}
        </span>
      </p>
      {arts.length > 1 && (
        <div className="flex [scrollbar-width:none] gap-1.5 overflow-x-auto [&::-webkit-scrollbar]:hidden">
          {arts.map((printing, index) => (
            <button
              key={printing.id}
              type="button"
              onClick={() => setArt(index)}
              aria-pressed={index === art}
              aria-label={printingLabel(printing, card.exactName) ?? card.exactName}
              className={cn(
                "w-12 shrink-0 cursor-pointer overflow-hidden rounded-[4px] border-2",
                index === art ? "border-accent" : "border-transparent",
              )}
            >
              <span className="block aspect-[63/88] w-full bg-elevated">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={printing.imageUrl ?? ""}
                  alt=""
                  loading="lazy"
                  className="size-full object-contain"
                />
              </span>
            </button>
          ))}
        </div>
      )}
      <Button
        type="button"
        variant={already ? "secondary" : "primary"}
        onClick={() => {
          onToggle({
            key,
            entryId: null,
            cardId: card.id,
            printingId: shown?.id ?? null,
            name: card.exactName,
            number: card.canonicalCardNumber,
            imageUrl: shown?.imageUrl ?? null,
            printingLabel: shown ? printingLabel(shown, card.exactName) : null,
            from: "catalogue",
            quantity: 1,
            max: 99,
          });
          if (!already) setCard(null);
        }}
      >
        {already ? (
          <>
            <Check className="size-4" aria-hidden="true" />
            {CHAT_CARDS_COPY.added}
          </>
        ) : (
          CHAT_CARDS_COPY.addThis
        )}
      </Button>
    </div>
  );
}

function Grid({
  cards,
  from,
  picked,
  onToggle,
}: {
  cards: PickCard[];
  from: ChatPick["from"];
  picked: Set<string>;
  onToggle: (pick: ChatPick) => void;
}) {
  return (
    <div className="grid grid-cols-4 gap-2">
      {cards.map((card) => {
        const pick = pickOf(card, from);
        const on = picked.has(pick.key);
        return (
          <button
            key={pick.key}
            type="button"
            onClick={() => onToggle(pick)}
            aria-pressed={on}
            aria-label={card.name}
            className={cn(
              "relative cursor-pointer overflow-hidden rounded-[6px] border-2 transition-transform active:scale-95",
              on ? "border-accent" : "border-transparent",
            )}
          >
            <span className="block aspect-[63/88] w-full bg-elevated">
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
            {on && (
              <span className="absolute top-1 right-1 flex size-5 items-center justify-center rounded-full bg-accent text-accent-contrast">
                <Check className="size-3.5" aria-hidden="true" />
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function Loading() {
  return (
    <p role="status" className="flex justify-center py-6">
      <Spinner />
    </p>
  );
}

/** The tray under the picker: the count, then Send to chat and Offer. */
export function PickTray({
  count,
  pending,
  error = null,
  onSend,
  onOffer,
  onClear,
}: {
  count: number;
  pending: boolean;
  /** Why the last send did not go; said here, over the chat. */
  error?: string | null;
  onSend: () => void;
  onOffer: () => void;
  onClear: () => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-text-primary tabular-nums">
          {pickedCount(count)}
        </p>
        {count > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="cursor-pointer text-xs font-semibold text-text-muted hover:text-text-primary"
          >
            {CHAT_CARDS_COPY.clear}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button
          type="button"
          className="flex-1"
          disabled={count === 0 || pending}
          onClick={onSend}
        >
          {CHAT_CARDS_COPY.sendToChat}
        </Button>
        <Button
          type="button"
          variant="secondary"
          className="flex-1"
          disabled={count === 0 || pending}
          onClick={onOffer}
        >
          {CHAT_CARDS_COPY.offer}
        </Button>
      </div>
    </div>
  );
}

/**
 * REVIEW OFFER, BOTH SIDES (2026-12-03). "You give" and "You get" as two
 * rows of the review's thumbnails; a click opens the full view with
 * "Remove from offer", and each side's Add opens the picker for that
 * side alone. Send waits for a card on either side.
 */
export function OfferBuilderSheet({
  open,
  onClose,
  give,
  get,
  onChange,
  onAdd,
  onSend,
}: {
  open: boolean;
  onClose: () => void;
  give: ChatPick[];
  get: ChatPick[];
  onChange: (side: "give" | "get", next: ChatPick[]) => void;
  onAdd: (side: "give" | "get") => void;
  /** Sends; answers an error's words, or null once it went. */
  onSend: (note: string) => Promise<string | null>;
}) {
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const empty = give.length === 0 && get.length === 0;

  const send = () => {
    if (empty || pending) return;
    setError(null);
    start(async () => {
      const failed = await onSend(note);
      if (failed) setError(failed);
      else setNote("");
    });
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={REVIEW_OFFER}
      footer={
        <div className="flex flex-col gap-2">
          {empty && <p className="text-xs text-text-muted">{OFFER_NEEDS_A_CARD}</p>}
          <Button
            type="button"
            onClick={send}
            disabled={empty || pending}
            className="w-full"
          >
            {pending ? "Sending…" : SEND_OFFER}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {/* Them on top, you below (founder, 2026-12-03), as every
            trade block in the chat reads. */}
        <SideRow
          title={YOU_GET}
          empty={SIDE_EMPTY_GET}
          cards={get}
          onChange={(next) => onChange("get", next)}
          onAdd={() => onAdd("get")}
        />
        <SideRow
          title={YOU_GIVE}
          empty={SIDE_EMPTY_GIVE}
          cards={give}
          onChange={(next) => onChange("give", next)}
          onAdd={() => onAdd("give")}
        />
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-text-secondary">
            Message <span className="font-normal text-text-muted">Optional</span>
          </span>
          <Textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={500}
            rows={2}
            className="min-h-0"
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </div>
    </Sheet>
  );
}

function SideRow({
  title,
  empty,
  cards,
  onChange,
  onAdd,
}: {
  title: string;
  empty: string;
  cards: ChatPick[];
  onChange: (next: ChatPick[]) => void;
  onAdd: () => void;
}) {
  const [viewing, setViewing] = useState<number | null>(null);
  return (
    <section className="flex flex-col gap-2" aria-label={title}>
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-text-primary">
          {title}
          {cards.length > 0 && (
            <span className="font-normal text-text-muted"> · {cards.length}</span>
          )}
        </h3>
        <Button type="button" size="sm" variant="secondary" onClick={onAdd}>
          <Plus className="size-4" aria-hidden="true" />
          {ADD_TO_SIDE}
        </Button>
      </div>
      {cards.length > 0 ? (
        <div className="-mx-4 flex snap-x [scrollbar-width:none] gap-2 overflow-x-auto px-4 py-1 [&::-webkit-scrollbar]:hidden">
          {cards.map((card, index) => (
            <button
              key={card.key}
              type="button"
              onClick={() => setViewing(index)}
              aria-label={`View ${card.name}`}
              className="relative w-24 shrink-0 cursor-pointer snap-start overflow-hidden rounded-[6px] border border-border bg-elevated transition-transform hover:ring-2 hover:ring-accent/60 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none active:scale-95"
            >
              <span className="block aspect-[63/88] w-full">
                {card.imageUrl && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={card.imageUrl}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="size-full object-contain"
                  />
                )}
              </span>
              <QuantityBadge
                quantity={card.quantity}
                size="md"
                className="absolute top-1 left-1"
              />
            </button>
          ))}
        </div>
      ) : (
        <p className="text-sm text-text-muted">{empty}</p>
      )}
      {viewing !== null && (
        <OfferCardViewer
          cards={cards.map((card) => ({
            key: card.key,
            imageUrl: card.imageUrl,
            name: card.name,
            caption: card.printingLabel ?? "Any printing",
          }))}
          index={viewing}
          onClose={() => setViewing(null)}
          onRemove={(key) => onChange(cards.filter((card) => card.key !== key))}
          below={(key) => {
            const card = cards.find((entry) => entry.key === key);
            if (!card || card.max <= 1) return null;
            return (
              <Stepper
                value={card.quantity}
                min={1}
                max={card.max}
                label={`copies of ${card.name}`}
                onChange={(value) =>
                  onChange(
                    cards.map((entry) =>
                      entry.key === key ? { ...entry, quantity: value } : entry,
                    ),
                  )
                }
              />
            );
          }}
        />
      )}
    </section>
  );
}
