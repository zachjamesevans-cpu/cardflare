"use client";

import { Sheet } from "@/components/ui/sheet";
import { AddingToHunt } from "@/components/flares/composer-sheets";
import {
  useEffect,
  useState,
  useSyncExternalStore,
  useTransition,
  type ReactNode,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Check, ChevronLeft, ChevronRight, Plus, Store, Trash2 } from "lucide-react";

import { variantName } from "@/lib/cards/price-shape";

import { CART_CHANGED } from "@/components/flares/flare-cart";
import { FlareComposerPreview } from "@/components/flares/flare-composer-preview";
import {
  CAPTION_MAX,
  chosenPrinting,
  clearDraft,
  EMPTY_DRAFT,
  isEmptyDraft,
  loadDraft,
  saveDraft,
  type Draft,
  type DraftCard,
  keyOf,
  withCardFirst,
} from "@/components/flares/draft";
import { Button, buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/controls";
import { QuantityBadge } from "@/components/ui/quantity-badge";
import { Spinner } from "@/components/ui/spinner";
import { Stepper } from "@/components/ui/stepper";
import type { CardResult } from "@/lib/cards/schema";
import { cn } from "@/lib/cn";
import { MAX_COPIES, mergeItems } from "@/lib/flares/draft-rules";
import { publishPostAction } from "@/lib/flares/publish-actions";
import { postSummary } from "@/lib/flares/post-summary";

/**
 * One composer: select cards, compose one Flare, post.
 *
 * The founder's model: a Flare is one social post of one or many
 * cards, pointing one way, with one caption, optionally into a hunt.
 * So there is one intent for the whole post, one caption, one hunt
 * setting (Looking for only), and a tray of cards each with its own
 * printing and copies. The first card is the cover.
 *
 * The draft lives in this browser until it is posted, so a reload, a
 * phone call or a wrong tab does not lose three minutes of picking.
 * Posting is the one write, and it is guarded against a second tap.
 *
 * THE PREVIEW IS OPTIONAL. It used to be a step every post walked
 * through; now the compose step posts on its own, and "Preview" beside
 * it opens the same look at the post for anyone who wants one. Both
 * buttons run the one `post` below, under the one `pending`, so a tap
 * on each cannot make two posts.
 */

export interface ComposerViewer {
  id: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface ComposerRoom {
  name: string;
  storeName: string;
}

type Step = "compose" | "preview" | "posted";

const subscribeNothing = () => () => {};

export function FlareComposer(props: {
  viewer: ComposerViewer;
  hunts: { id: string; name: string }[];
  /** The room's game from a tournament QR, which narrows the search. */
  game?: string | null;
  /** The room the poster is standing in, when they are. */
  room: ComposerRoom | null;
  /** "Add cards" on a hunt arrives with the hunt already chosen. */
  initialHuntId: string | null;
  /** "Post a Flare for it" on a card page arrives with the card. */
  initialCard?: CardResult | null;
  /** The art it was flared from: a line of its own. */
  initialPrinting?: string | null;
  /** The cards and arts already on your Flares: a small flame on a tile
      that would be a second Flare for one (the founder, 2026-11-25). */
  flared?: { cardId: string; printingId: string | null }[];
  /** A row at the foot of the compose step: the room's open-to-trades switch. */
  footer?: ReactNode;
}) {
  /*
   * The draft is read from storage, which the server does not have, so
   * the body mounts only once this is the browser: the first client
   * paint matches the server's and no effect has to set state.
   */
  const mounted = useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  );
  if (!mounted) {
    return (
      <Card className="flex flex-col gap-2 p-4 sm:p-6">
        <h1 className="text-xl font-bold text-text-primary">Post a Flare</h1>
        <p role="status" className="flex items-center gap-2 text-sm text-text-muted">
          <Spinner size="sm" />
          Loading your draft…
        </p>
      </Card>
    );
  }
  return <ComposerBody {...props} />;
}

function ComposerBody({
  viewer,
  hunts,
  game = null,
  room,
  initialHuntId,
  initialCard = null,
  initialPrinting = null,
  flared = [],
  footer,
}: {
  viewer: ComposerViewer;
  hunts: { id: string; name: string }[];
  game?: string | null;
  room: ComposerRoom | null;
  initialHuntId: string | null;
  initialCard?: CardResult | null;
  initialPrinting?: string | null;
  flared?: { cardId: string; printingId: string | null }[];
  footer?: ReactNode;
}) {
  const [draft, setDraft] = useState<Draft>(() => {
    const loaded = loadDraft() ?? EMPTY_DRAFT;
    /* A card handed in goes first, as a want; the rest of the draft stays. */
    const saved: Draft = initialCard
      ? {
          ...loaded,
          intent: "want",
          cards: withCardFirst(loaded.cards, initialCard, initialPrinting),
        }
      : loaded;
    if (initialHuntId && hunts.some((hunt) => hunt.id === initialHuntId)) {
      return {
        ...saved,
        intent: "want",
        hunt: { kind: "existing", id: initialHuntId },
      };
    }
    return saved;
  });
  const [step, setStep] = useState<Step>("compose");
  const [editing, setEditing] = useState<string | null>(null);
  /** The line key being dragged, while a tile is in the air. */
  const [dragging, setDragging] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const pathname = usePathname();
  const [posted, setPosted] = useState<{
    posted: number;
    huntId: string | null;
    /** "Posted 18 of 20 · 2 were already up", or null when all went up. */
    summary: string | null;
  } | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    saveDraft(draft);
  }, [draft]);

  /* Cards added by a card's + while away on "Add cards" (or in another
     tab): the draft on disk is the truth for its cards. */
  useEffect(() => {
    const reload = () => {
      const cards = loadDraft()?.cards;
      if (cards) setDraft((current) => ({ ...current, cards }));
    };
    window.addEventListener(CART_CHANGED, reload);
    return () => window.removeEventListener(CART_CHANGED, reload);
  }, []);

  const patch = (next: Partial<Draft>) =>
    setDraft((current) => ({ ...current, ...next }));
  /* Every line is one card in one printing; `keyOf` is its name. */
  const patchCard = (key: string, next: Partial<DraftCard>) =>
    patch({
      cards: draft.cards.map((item) =>
        keyOf(item) === key ? { ...item, ...next } : item,
      ),
    });
  /**
   * Drop `key` into slot `to`. The same splice `move` did, keyed on
   * where the tile landed rather than on a direction.
   */
  const reorder = (key: string, to: number) => {
    const from = draft.cards.findIndex((item) => keyOf(item) === key);
    if (from < 0 || to < 0 || to >= draft.cards.length || from === to) return;
    const next = [...draft.cards];
    const [moved] = next.splice(from, 1);
    if (moved) next.splice(to, 0, moved);
    patch({ cards: next });
  };

  const remove = (key: string) => {
    patch({ cards: draft.cards.filter((item) => keyOf(item) !== key) });
    if (editing === key) setEditing(null);
  };

  /* Only ever the hunt the composer was opened from (AddingToHunt). */
  const choice = draft.hunt;
  const huntName =
    choice.kind === "existing"
      ? (hunts.find((hunt) => hunt.id === choice.id)?.name ?? null)
      : null;

  const post = () => {
    if (pending || draft.cards.length === 0) return;
    setError(null);
    start(async () => {
      const hunt = draft.hunt.kind === "existing" ? { id: draft.hunt.id } : null;
      const result = await publishPostAction({
        intent: draft.intent,
        caption: draft.caption.trim() || null,
        items: mergeItems(
          draft.cards.map((item) => ({
            cardId: item.card.id,
            printingId: item.printingId,
            quantity: item.quantity,
            cardNote: item.cardNote?.trim() || null,
          })),
        ),
        hunt,
        /* No "Trade or cash" choice any more: the founder, "people can type
           that on their own. it will free up space." Every post is the plain
           default, open to trade, and a draft saved before still posts that. */
        acceptsTrade: true,
        acceptsCash: false,
        toRoom: room !== null,
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      clearDraft();
      setDraft(EMPTY_DRAFT);
      setEditing(null);
      /*
       * Straight to the Feed, the Flare at its top: the founder
       * (2026-11-25), "when you post a flare, it should immediately
       * automatically take you to the main feed with your flare there".
       */
      /* Every post goes to the Feed, a partial one too, its note said
         there: "there is ZERO reason to have a 'see it in the feed'
         button, truly, or anything after the flare gets posted." */
      const note = result.posted === result.total ? null : postSummary(result);
      router.push(
        note ? `/feed?posted=1&note=${encodeURIComponent(note)}` : "/feed?posted=1",
      );
      router.refresh();
    });
  };

  if (step === "posted" && posted) {
    return (
      <Card className="flex flex-col gap-3 p-4 sm:p-6">
        <p className="flex items-center gap-2 text-lg font-bold text-accent">
          <Check className="size-5" aria-hidden="true" />
          Your flare is up.
        </p>
        <p className="text-sm text-text-secondary">
          {posted.posted === 1 ? "One card" : `${posted.posted} cards`} posted
          {room ? ` to ${room.name}` : " to your area"}
          {posted.huntId ? ", and on your hunt." : "."}
        </p>
        {posted.summary && (
          <p role="status" className="text-sm text-text-secondary">
            {posted.summary}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {posted.huntId && (
            <Link
              href={`/hunts/${posted.huntId}`}
              className={buttonStyles("secondary", "sm")}
            >
              Open the hunt
            </Link>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setPosted(null);
              setStep("compose");
            }}
          >
            Post another
          </Button>
        </div>
      </Card>
    );
  }

  if (step === "preview") {
    return (
      <Card className="flex flex-col gap-4 p-4 sm:p-6">
        <FlareComposerPreview
          draft={draft}
          viewer={viewer}
          huntName={huntName}
          onBack={() => setStep("compose")}
          onPost={post}
          pending={pending}
          error={error}
        />
      </Card>
    );
  }

  const editingCard = editing
    ? (draft.cards.find((item) => keyOf(item) === editing) ?? null)
    : null;
  const copiesLabel = draft.intent === "want" ? "Copies needed" : "Copies available";

  return (
    <Card className="flex flex-col gap-5 p-4 sm:p-6">
      {/*
       * No title line, no "Posting to your area", no "Cards in this flare
       * · 5 cards": the founder (2026-11-25), "this screen also has too
       * much text ... all of this information is conveyed contextually".
       * The heading stays for a screen reader. Only a room is named,
       * since a Flare there goes on its board. The app's is the same.
       */}
      <h1 className="sr-only">Post a Flare</h1>
      {room && (
        <p className="flex items-center gap-1.5 text-sm text-text-secondary">
          <Store className="size-4" aria-hidden="true" />
          In {room.name} at {room.storeName}
        </p>
      )}

      {/* No hunt picker: a hunt is built from its own screen, whose "+"
          opens this with the hunt set (AddingToHunt says why). */}
      {draft.hunt.kind === "existing" && (
        <AddingToHunt
          name={huntName}
          onLeave={() => patch({ hunt: { kind: "none" } })}
        />
      )}

      {/* The cards, in order, with the cover first. */}
      <div className="flex flex-col gap-3">
        <ul
          aria-label="Cards in this flare"
          className="flex [scrollbar-width:none] gap-2 overflow-x-auto py-1 [&::-webkit-scrollbar]:hidden"
        >
          {draft.cards.map((item, index) => {
            const printing = chosenPrinting(item);
            const key = keyOf(item);
            const active = editing === key;
            return (
              <li
                key={key}
                /*
                 * DRAGGED INTO PLACE, the website's half of the app's
                 * hold-and-wiggle. The founder asked for drag rather
                 * than "move left"/"move right", and a mouse needs no
                 * long press to say it means to drag - so the tile is
                 * draggable outright, which is what a pointer expects.
                 */
                draggable
                onDragStart={(event) => {
                  setDragging(key);
                  event.dataTransfer.effectAllowed = "move";
                  /* Firefox will not start a drag without payload. */
                  event.dataTransfer.setData("text/plain", key);
                }}
                onDragEnd={() => setDragging(null)}
                onDragOver={(event) => {
                  if (!dragging || dragging === key) return;
                  /* Preventing the default is what marks this a valid
                     drop target; without it the browser refuses. */
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  if (!dragging || dragging === key) return;
                  reorder(dragging, index);
                  setDragging(null);
                }}
                className={cn(
                  "relative shrink-0 transition-opacity",
                  dragging === key && "opacity-40",
                )}
              >
                <button
                  type="button"
                  onClick={() => setEditing(active ? null : key)}
                  /*
                   * KEYBOARD REORDER. Native drag-and-drop is mouse
                   * only, so deleting "Move left"/"Move right" would
                   * have left a keyboard with no way to order a Flare
                   * at all. Arrow keys on a focused tile do what the
                   * buttons did, and the label says so.
                   */
                  onKeyDown={(event) => {
                    /* The keyboard's way to remove, now the editor has
                       no Remove button (the bin is the pointer's). */
                    if (event.key === "Delete" || event.key === "Backspace") {
                      event.preventDefault();
                      remove(key);
                      return;
                    }
                    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                    event.preventDefault();
                    reorder(key, index + (event.key === "ArrowLeft" ? -1 : 1));
                  }}
                  aria-pressed={active}
                  aria-label={`${item.card.exactName}, card ${index + 1} of ${
                    draft.cards.length
                  }. Drag to reorder, or use the arrow keys; Delete removes it.`}
                  className={cn(
                    "block h-[84px] w-[60px] cursor-grab overflow-hidden rounded-[6px] border bg-elevated transition-[box-shadow] active:cursor-grabbing",
                    active
                      ? "border-accent shadow-[0_0_8px_rgba(206,252,132,0.5)]"
                      : "border-border hover:border-border-strong",
                  )}
                >
                  {printing?.imageUrl && (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={printing.imageUrl}
                      alt=""
                      className="size-full object-cover"
                    />
                  )}
                </button>
                {/* The binder's quantity tag, the one every count of
                    copies wears. No Cover strip and no number: the
                    first card is the cover; drag one there. */}
                <QuantityBadge
                  quantity={item.quantity}
                  className="pointer-events-none absolute top-1 left-1"
                />
                {/* Already on your Flares: the same card, and this art or
                    any. A marker, never a button. */}
                {flared.some(
                  (out) =>
                    out.cardId === item.card.id &&
                    (out.printingId === null ||
                      item.printingId === null ||
                      out.printingId === item.printingId),
                ) && (
                  <span
                    aria-label="On your Flares"
                    className="pointer-events-none absolute top-1 right-1 rounded-[4px] bg-accent px-1 py-px text-[8px] leading-tight font-extrabold text-accent-contrast"
                  >
                    Flared
                  </span>
                )}
              </li>
            );
          })}
          {/* While a card is in the air, the bin: drop it here to
              remove it. It replaced the editor's Remove button, as the
              app's row has it (mobile/src/card-tray.tsx). */}
          {dragging ? (
            <li
              className="shrink-0"
              onDragOver={(event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
              }}
              onDrop={(event) => {
                event.preventDefault();
                remove(dragging);
                setDragging(null);
              }}
            >
              <span className="flex h-[84px] w-[60px] flex-col items-center justify-center gap-1 rounded-[6px] border border-dashed border-danger/70 text-danger">
                <Trash2 className="size-5" aria-hidden="true" />
                <span className="text-[10px] font-semibold">Remove</span>
              </span>
            </li>
          ) : null}
          <li className={cn("shrink-0", dragging && "hidden")}>
            {/* The Search page itself, cards only: the same tiles and the
                same card, whose + fills this draft (the founder,
                2026-11-27: "should we make them the same?"). */}
            <Link
              href={addCardsHref(pathname, game)}
              className="flex h-[84px] w-[60px] cursor-pointer flex-col items-center justify-center gap-1 rounded-[6px] border border-dashed border-border-strong text-text-secondary transition-colors hover:border-accent hover:text-accent"
            >
              <Plus className="size-5" aria-hidden="true" />
              <span className="text-[10px] font-semibold">Add cards</span>
            </Link>
          </li>
        </ul>

        {/* The card being edited, lifted out of the form into a sheet over
            the blurred page: printing, copies and its note live there and
            nowhere else. The founder: "having a text box, then another
            text box right below is quite confusing." The app's overlay
            is the same. */}
        <Sheet
          float
          open={editingCard !== null}
          onClose={() => setEditing(null)}
          title={editingCard?.card.exactName ?? ""}
        >
          {/* Along the cards in this flare without closing: the founder,
              "you should be able to swipe between the cards so you don't
              have to tap out to go to next card." Arrows, the keyboard's
              arrow keys, and a swipe on a touch screen. */}
          {editingCard && draft.cards.length > 1 && (
            <CardSteps
              index={draft.cards.findIndex(
                (item) => keyOf(item) === keyOf(editingCard),
              )}
              count={draft.cards.length}
              onStep={(index) => setEditing(keyOf(draft.cards[index]))}
            />
          )}
          {editingCard && (
            <CardEditor
              onDone={() => setEditing(null)}
              item={editingCard}
              neighbours={(() => {
                const at = draft.cards.findIndex(
                  (item) => keyOf(item) === keyOf(editingCard),
                );
                const side = (index: number) => {
                  const card = draft.cards[index];
                  return card
                    ? {
                        imageUrl: chosenPrinting(card)?.imageUrl ?? null,
                        onPick: () => setEditing(keyOf(card)),
                      }
                    : null;
                };
                return { prev: side(at - 1), next: side(at + 1) };
              })()}
              copiesLabel={copiesLabel}
              onQuantity={(quantity) => patchCard(keyOf(editingCard), { quantity })}
            />
          )}
        </Sheet>
      </div>

      {/* What goes with every card. */}
      <label className="flex flex-col gap-1.5">
        <span className="flex items-baseline justify-between text-sm font-medium text-text-secondary">
          <span>
            Caption <span className="font-normal text-text-muted">Optional</span>
          </span>
          <span className="text-xs text-text-muted tabular-nums">
            {draft.caption.length}/{CAPTION_MAX}
          </span>
        </span>
        <Textarea
          value={draft.caption}
          onChange={(event) =>
            patch({ caption: event.target.value.slice(0, CAPTION_MAX) })
          }
          maxLength={CAPTION_MAX}
          rows={2}
          placeholder={
            draft.intent === "want"
              ? "NM only, or what you can trade for them"
              : "Condition, or what you are after in return"
          }
          className="min-h-0"
        />
      </label>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      {/* Post first, the one thing this screen is for; Preview second
          and optional. The app's compose step has the same two, in the
          same order, saying the same words. */}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          onClick={post}
          disabled={pending || draft.cards.length === 0}
          className="flex-1"
        >
          {pending ? "Posting…" : "Post flare"}
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            setError(null);
            setStep("preview");
          }}
          disabled={pending || draft.cards.length === 0}
        >
          Preview
        </Button>
        {!isEmptyDraft(draft) && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={pending}
            onClick={() => {
              clearDraft();
              setDraft(EMPTY_DRAFT);
              setEditing(null);
              setError(null);
            }}
          >
            Clear draft
          </Button>
        )}
      </div>
      {draft.cards.length === 0 && (
        <p className="text-sm text-text-muted">Add at least one card to post.</p>
      )}

      {footer}
    </Card>
  );
}

/**
 * One card's own settings, kept to what a line needs: the founder, "it
 * is ALL over the place ... so much info", then "just the swipe is
 * needed on this screen". The art and its name, how many copies, Done;
 * step to the next card. Each art is its own card already, so there is
 * nothing to pick here. The order and removing live in the row: drag a
 * card to the front for the cover, onto the bin to remove it. The app's
 * editor is the same (mobile/src/screens/flare-composer.tsx).
 */
function CardEditor({
  item,
  neighbours,
  copiesLabel,
  onQuantity,
  onDone,
}: {
  onDone: () => void;
  item: DraftCard;
  /* The cards either side, showing at the sheet's edges so the row
     reads as a carousel: the founder (2026-11-29), "make the cards
     closer together so you know to swipe." A tap steps to one. */
  neighbours: { prev: Neighbour | null; next: Neighbour | null };
  copiesLabel: string;
  onQuantity: (quantity: number) => void;
}) {
  const printing = chosenPrinting(item);

  /* One choice per picture: a foil and a normal sharing an image are one
     art, as on the card page's carousel. */
  const arts: { imageUrl: string; label: string; printingId: string }[] = [];
  for (const entry of item.card.printings) {
    if (!entry.imageUrl || arts.some((art) => art.imageUrl === entry.imageUrl))
      continue;
    arts.push({
      imageUrl: entry.imageUrl,
      label: entry.variantType ? variantName(entry.variantType) : "Standard",
      printingId: entry.id,
    });
  }
  const chosen = item.printingId
    ? item.card.printings.find((entry) => entry.id === item.printingId)
    : undefined;
  const chosenArt = chosen
    ? arts.find((art) => art.imageUrl === chosen.imageUrl)
    : undefined;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col items-center gap-2 text-center">
        {/* Wider than the sheet's padding, so a neighbour runs off the
            edge as a carousel's does. */}
        <div className="-mx-4 flex w-[calc(100%+2rem)] items-center justify-center gap-3 overflow-hidden">
          <NeighbourCard card={neighbours.prev} label="Previous card" />
          <span className="block h-[224px] w-[160px] shrink-0 overflow-hidden rounded-[8px] border border-border bg-elevated">
            {printing?.imageUrl && (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={printing.imageUrl}
                alt=""
                className="size-full object-contain"
              />
            )}
          </span>
          <NeighbourCard card={neighbours.next} label="Next card" />
        </div>
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="truncate text-lg font-extrabold text-text-primary">
            {item.card.exactName}
          </p>
          <p className="text-sm text-text-muted">
            {[
              item.card.canonicalCardNumber,
              chosenArt ? chosenArt.label : arts.length > 1 ? "Any art" : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <span className="font-semibold text-text-primary">
          {copiesLabel === "Copies needed" ? "Copies" : copiesLabel}
        </span>
        <Stepper
          value={item.quantity}
          min={1}
          max={MAX_COPIES}
          label={`copies of ${item.card.exactName}`}
          onChange={onQuantity}
        />
      </div>

      <Button type="button" onClick={onDone}>
        Done
      </Button>
    </div>
  );
}

type Neighbour = { imageUrl: string | null; onPick: () => void };

/** A card beside the one being edited, dimmed; an empty slot keeps the
    middle card centred at either end of the row. */
function NeighbourCard({ card, label }: { card: Neighbour | null; label: string }) {
  if (!card)
    return <span aria-hidden="true" className="block h-[224px] w-[160px] shrink-0" />;
  return (
    <button
      type="button"
      onClick={card.onPick}
      aria-label={label}
      className="block h-[224px] w-[160px] shrink-0 cursor-pointer overflow-hidden rounded-[8px] border border-border bg-elevated opacity-45 transition-opacity hover:opacity-70"
    >
      {card.imageUrl && (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img src={card.imageUrl} alt="" className="size-full object-contain" />
      )}
    </button>
  );
}

/**
 * "‹ 2 of 3 ›" over the card in the sheet, and the same steps from the
 * keyboard's arrows and a sideways swipe: the cards in this flare, one
 * after another, without closing. The app's overlay swipes the same way.
 */
function CardSteps({
  index,
  count,
  onStep,
}: {
  index: number;
  count: number;
  onStep: (index: number) => void;
}) {
  const go = (delta: number) => {
    const next = index + delta;
    if (next >= 0 && next < count) onStep(next);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      /* Not while typing: the arrows move the caret in the note. */
      const typing = (event.target as HTMLElement | null)?.closest("input, textarea");
      if (typing) return;
      if (event.key === "ArrowLeft") go(-1);
      if (event.key === "ArrowRight") go(1);
    };
    document.addEventListener("keydown", onKey);
    const start = { x: 0 };
    const onTouchStart = (event: TouchEvent) => {
      start.x = event.touches[0]?.clientX ?? 0;
    };
    const onTouchEnd = (event: TouchEvent) => {
      const dx = (event.changedTouches[0]?.clientX ?? 0) - start.x;
      if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1);
    };
    document.addEventListener("touchstart", onTouchStart);
    document.addEventListener("touchend", onTouchEnd);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("touchstart", onTouchStart);
      document.removeEventListener("touchend", onTouchEnd);
    };
  });

  return (
    <div className="mb-3 flex items-center justify-center gap-4">
      <button
        type="button"
        onClick={() => go(-1)}
        disabled={index === 0}
        aria-label="Previous card"
        className="cursor-pointer rounded-full p-1.5 text-text-secondary hover:text-text-primary disabled:cursor-default disabled:opacity-30"
      >
        <ChevronLeft className="size-5" aria-hidden="true" />
      </button>
      <span className="text-sm text-text-muted">
        {index + 1} of {count}
      </span>
      <button
        type="button"
        onClick={() => go(1)}
        disabled={index === count - 1}
        aria-label="Next card"
        className="cursor-pointer rounded-full p-1.5 text-text-secondary hover:text-text-primary disabled:cursor-default disabled:opacity-30"
      >
        <ChevronRight className="size-5" aria-hidden="true" />
      </button>
    </div>
  );
}

/** "Add cards": the search, cards only, narrowed to the room's game, and
    Done back to this composer, on /flare or in a room. */
function addCardsHref(pathname: string, game: string | null): string {
  const params = new URLSearchParams({ adding: "1", back: pathname });
  if (game) params.set("game", game);
  return `/search?${params.toString()}`;
}
