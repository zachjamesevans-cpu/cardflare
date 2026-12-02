"use client";

import Link from "next/link";
import { useActionState, useState, useTransition, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { ArrowLeft, ArrowRight, Ban, Check, Trash2 } from "lucide-react";

import {
  CosmeticArt,
  type CosmeticArtFileRef,
} from "@/components/players/cosmetic-art";
import {
  SHOWCASE_GRID,
  ShowcaseFace,
  ShowcasePanel,
  type ShelfArt,
  type ShelfLegacy,
} from "@/components/players/showcase-shelf";
import { Rail } from "@/components/lists/rail";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import type { ShowcaseCard } from "@/lib/players/profile";
import { setShowcaseNoteAction } from "@/lib/players/profile-actions";
import { SHOP_IDLE, type ShopState } from "@/lib/players/profile-state";
import {
  dressAllCardsAction,
  dressBackgroundAction,
  dressCardAction,
  moveCardAction,
  removeCardAction,
} from "@/lib/players/showcase-actions";
import {
  DRESS_ROWS,
  SHOWCASE_MAX,
  SHOWCASE_WORDS,
  tapped,
  wornOnCard,
  type CardDressKind,
  type DressRow,
} from "@/lib/players/showcase-dress";
import { SHOWCASE_NOTE_MAX } from "@/lib/players/showcase-note";

/**
 * Your own Showcase: the grid, and the Dress view behind every card.
 *
 * The founder (2026-12-02): "an easy way to apply the card borders and
 * holos and stuff. should be very intuitive." So a tap on one of your
 * cards opens it big, and under it one row per thing it can wear -
 * Border, Holo, Animation, and the Background the whole showcase sits
 * on - each option drawn as this very card wearing it. A tap wears it
 * at once and saves behind it; a tap on the one already worn takes it
 * off. There is no Save and no Done: a failed write puts the card back
 * and says so. Only what you own is offered, plus None.
 *
 * The same component is the Showcase tab of Edit profile. The app draws
 * the same thing (mobile/src/showcase-grid.tsx, showcase-dress-sheet.tsx)
 * with the same words (showcase-dress.ts).
 */

export interface DressOption {
  slug: string;
  name: string;
  art: CosmeticArtFileRef | null;
}

type Equips = Partial<Record<DressRow, string | null>>;

export function OwnShowcase({
  cards: given,
  equips: givenEquips,
  options,
  art,
  legacy,
  imagesEnabled,
  addTile,
  addButton,
  shopHref,
}: {
  cards: ShowcaseCard[];
  /** The profile's own border, holo, animation and background. */
  equips: Equips;
  /** What you own, per row. None is always offered on top. */
  options: Record<DressRow, DressOption[]>;
  art: ShelfArt;
  legacy: ShelfLegacy;
  imagesEnabled: boolean;
  /** The add flow, as the "+" tile at the end of the grid. */
  addTile: ReactNode;
  /** The add flow, as the empty showcase's one button. */
  addButton: ReactNode;
  /** The shop, for a row with nothing owned yet; null while it is shut. */
  shopHref: string | null;
}) {
  /* What is on screen: the server's, with every tap laid over it at
     once. A fresh read from the server (after each write) replaces it. */
  const [cards, setCards] = useState(given);
  const [equips, setEquips] = useState(givenEquips);
  const [seen, setSeen] = useState({ given, givenEquips });
  if (seen.given !== given || seen.givenEquips !== givenEquips) {
    setSeen({ given, givenEquips });
    setCards(given);
    setEquips(givenEquips);
  }

  const [openId, setOpenId] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const open = cards.find((card) => card.id === openId) ?? null;
  const index = open ? cards.indexOf(open) : -1;

  const allArt: ShelfArt = { ...art };
  for (const row of DRESS_ROWS) {
    for (const option of options[row]) if (option.art) allArt[option.slug] = option.art;
  }

  /** Lays a change over the screen, runs the write, puts it back if refused. */
  const optimistic = (
    apply: () => void,
    undo: () => void,
    write: () => Promise<boolean>,
  ) => {
    setFailed(null);
    apply();
    startTransition(async () => {
      let landed = false;
      try {
        landed = await write();
      } catch {
        landed = false;
      }
      if (!landed) {
        undo();
        setFailed(SHOWCASE_WORDS.failed);
      }
    });
  };

  const pick = (row: DressRow, slug: string | null) => {
    if (!open) return;
    if (row === "background") {
      const before = equips.background ?? null;
      const next = tapped(before, slug);
      if (next === before) return;
      optimistic(
        () => setEquips((now) => ({ ...now, background: next })),
        () => setEquips((now) => ({ ...now, background: before })),
        () => dressBackgroundAction(next),
      );
      return;
    }
    const kind: CardDressKind = row;
    const worn = wornOnCard(open.dress, equips);
    const next = tapped(worn[kind], slug);
    if (next === worn[kind]) return;
    const id = open.id;
    const beforeDress = open.dress;
    optimistic(
      () =>
        setCards((now) =>
          now.map((card) =>
            card.id === id ? { ...card, dress: { ...card.dress, [kind]: next } } : card,
          ),
        ),
      () =>
        setCards((now) =>
          now.map((card) => (card.id === id ? { ...card, dress: beforeDress } : card)),
        ),
      () => dressCardAction(id, kind, next),
    );
  };

  const applyAll = () => {
    if (!open) return;
    const look = wornOnCard(open.dress, equips);
    const beforeCards = cards;
    const beforeEquips = equips;
    optimistic(
      () => {
        setEquips((now) => ({ ...now, ...look }));
        setCards((now) => now.map((card) => ({ ...card, dress: {} })));
      },
      () => {
        setEquips(beforeEquips);
        setCards(beforeCards);
      },
      () => dressAllCardsAction(look),
    );
  };

  const move = (step: -1 | 1) => {
    if (!open || index < 0) return;
    const to = index + step;
    if (to < 0 || to >= cards.length) return;
    const before = cards;
    const next = [...cards];
    [next[index], next[to]] = [next[to], next[index]];
    optimistic(
      () => setCards(next),
      () => setCards(before),
      () => moveCardAction(open.id, step),
    );
  };

  const remove = () => {
    if (!open) return;
    const before = cards;
    const id = open.id;
    setOpenId(null);
    optimistic(
      () => setCards((now) => now.filter((card) => card.id !== id)),
      () => setCards(before),
      () => removeCardAction(id),
    );
  };

  if (cards.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-[var(--radius-control)] border border-dashed border-border-strong px-4 py-8 text-center">
        <p className="text-base font-semibold text-text-primary">
          {SHOWCASE_WORDS.emptyOwnTitle}
        </p>
        <p className="max-w-xs text-sm text-text-secondary">
          {SHOWCASE_WORDS.emptyOwnBody}
        </p>
        {addButton}
      </div>
    );
  }

  return (
    <section className="flex w-full flex-col gap-2 text-left">
      <ShowcasePanel
        background={equips.background ?? null}
        backgroundArt={equips.background ? (allArt[equips.background] ?? null) : null}
      >
        <ul className={SHOWCASE_GRID} aria-label={SHOWCASE_WORDS.tab}>
          {cards.map((card) => (
            <li key={card.id} className="flex min-w-0 flex-col gap-1">
              <button
                type="button"
                onClick={() => {
                  setFailed(null);
                  setOpenId(card.id);
                }}
                aria-label={`${SHOWCASE_WORDS.dressTitle} ${card.name}`}
                className="w-full cursor-pointer rounded-[7px] transition-transform duration-[var(--duration-base)] focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none active:scale-95"
              >
                <ShowcaseFace
                  card={card}
                  worn={wornOnCard(card.dress, equips)}
                  art={allArt}
                  legacy={legacy}
                  imagesEnabled={imagesEnabled}
                />
              </button>
              <span className="truncate text-xs text-text-secondary">{card.name}</span>
            </li>
          ))}
          {cards.length < SHOWCASE_MAX && <li className="min-w-0">{addTile}</li>}
        </ul>
      </ShowcasePanel>

      <p className="text-xs text-text-muted">
        {cards.length >= SHOWCASE_MAX ? SHOWCASE_WORDS.full : SHOWCASE_WORDS.hint}
      </p>
      {failed && !open && (
        <p role="status" className="text-sm text-danger">
          {failed}
        </p>
      )}

      <Sheet
        open={open !== null}
        onClose={() => setOpenId(null)}
        title={
          open
            ? `${SHOWCASE_WORDS.dressTitle} · ${open.name}`
            : SHOWCASE_WORDS.dressTitle
        }
      >
        {open && (
          <DressView
            key={open.id}
            card={open}
            worn={wornOnCard(open.dress, equips)}
            background={equips.background ?? null}
            options={options}
            art={allArt}
            legacy={legacy}
            imagesEnabled={imagesEnabled}
            failed={failed}
            shopHref={shopHref}
            first={index === 0}
            last={index === cards.length - 1}
            onPick={pick}
            onApplyAll={applyAll}
            onMove={move}
            onRemove={remove}
          />
        )}
      </Sheet>
    </section>
  );
}

function DressView({
  card,
  worn,
  background,
  options,
  art,
  legacy,
  imagesEnabled,
  failed,
  shopHref,
  first,
  last,
  onPick,
  onApplyAll,
  onMove,
  onRemove,
}: {
  card: ShowcaseCard;
  worn: Record<CardDressKind, string | null>;
  background: string | null;
  options: Record<DressRow, DressOption[]>;
  art: ShelfArt;
  legacy: ShelfLegacy;
  imagesEnabled: boolean;
  failed: string | null;
  shopHref: string | null;
  first: boolean;
  last: boolean;
  onPick: (row: DressRow, slug: string | null) => void;
  onApplyAll: () => void;
  onMove: (step: -1 | 1) => void;
  onRemove: () => void;
}) {
  const current = (row: DressRow) => (row === "background" ? background : worn[row]);

  return (
    <div className="flex flex-col gap-4">
      {/* The card, big, wearing every tap as it lands. */}
      <div className="mx-auto w-44">
        <ShowcaseFace
          card={card}
          worn={worn}
          art={art}
          legacy={legacy}
          imagesEnabled={imagesEnabled}
        />
      </div>

      {failed && (
        <p role="status" className="text-center text-sm text-danger">
          {failed}
        </p>
      )}

      {DRESS_ROWS.map((row) => {
        const owned = options[row];
        const on = current(row);
        return (
          <div key={row} className="flex flex-col gap-2">
            <p className="text-sm font-semibold text-text-primary">
              {SHOWCASE_WORDS.rows[row]}
              {row === "background" && (
                <span className="ml-2 text-xs font-normal text-text-muted">
                  {SHOWCASE_WORDS.backgroundNote}
                </span>
              )}
            </p>
            <Rail ariaLabel={SHOWCASE_WORDS.rows[row]}>
              <Swatch
                label={SHOWCASE_WORDS.none}
                selected={on === null}
                onPress={() => onPick(row, null)}
              >
                {row === "background" ? (
                  <span className="flex aspect-[63/88] w-full items-center justify-center rounded-[6px] border border-border bg-elevated text-text-muted">
                    <Ban className="size-4" aria-hidden="true" />
                  </span>
                ) : (
                  <ShowcaseFace
                    card={card}
                    worn={{ ...worn, [row]: null }}
                    art={art}
                    legacy={legacy}
                    imagesEnabled={imagesEnabled}
                  />
                )}
              </Swatch>
              {owned.map((option) => (
                <Swatch
                  key={option.slug}
                  label={option.name}
                  selected={on === option.slug}
                  onPress={() => onPick(row, option.slug)}
                >
                  {row === "background" ? (
                    <CosmeticArt
                      kind="background"
                      slug={option.slug}
                      art={option.art}
                      className="aspect-[63/88] w-full overflow-hidden rounded-[6px]"
                    />
                  ) : (
                    <ShowcaseFace
                      card={card}
                      worn={{ ...worn, [row]: option.slug }}
                      art={art}
                      legacy={legacy}
                      imagesEnabled={imagesEnabled}
                    />
                  )}
                </Swatch>
              ))}
            </Rail>
            {owned.length === 0 && (
              <p className="text-xs text-text-muted">
                {shopHref ? (
                  <Link href={shopHref} className="underline underline-offset-2">
                    {SHOWCASE_WORDS.ownNone}
                  </Link>
                ) : (
                  SHOWCASE_WORDS.ownNone
                )}
              </p>
            )}
          </div>
        );
      })}

      <div className="flex flex-col gap-1 border-t border-border pt-3">
        <button
          type="button"
          onClick={onApplyAll}
          className="cursor-pointer rounded-[var(--radius-control)] border border-border bg-elevated px-4 py-2 text-sm font-semibold text-text-primary transition-colors hover:border-border-strong"
        >
          {SHOWCASE_WORDS.applyAll}
        </button>
        <p className="text-xs text-text-muted">{SHOWCASE_WORDS.applyAllNote}</p>
      </div>

      {/* Where it sits, and off the showcase. */}
      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
        <button
          type="button"
          disabled={first}
          onClick={() => onMove(-1)}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--radius-control)] border border-border px-3 py-1.5 text-sm text-text-secondary transition-colors hover:border-border-strong disabled:cursor-default disabled:opacity-40"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {SHOWCASE_WORDS.moveEarlier}
        </button>
        <button
          type="button"
          disabled={last}
          onClick={() => onMove(1)}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--radius-control)] border border-border px-3 py-1.5 text-sm text-text-secondary transition-colors hover:border-border-strong disabled:cursor-default disabled:opacity-40"
        >
          {SHOWCASE_WORDS.moveLater}
          <ArrowRight className="size-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onRemove}
          className="ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--radius-control)] px-3 py-1.5 text-sm text-danger hover:underline"
        >
          <Trash2 className="size-4" aria-hidden="true" />
          {SHOWCASE_WORDS.remove}
        </button>
      </div>

      <NoteForm entryId={card.id} note={card.note} />
    </div>
  );
}

function Swatch({
  label,
  selected,
  onPress,
  children,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <li className="w-16 shrink-0">
      <button
        type="button"
        onClick={onPress}
        aria-pressed={selected}
        className="flex w-full cursor-pointer flex-col gap-1 rounded-[7px] text-left focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none active:scale-95"
      >
        <span
          className={cn(
            "relative block w-full rounded-[7px] p-0.5",
            selected ? "ring-2 ring-accent" : "",
          )}
        >
          {children}
          {selected && (
            <span className="absolute right-0.5 bottom-0.5 z-10 rounded-full bg-accent p-0.5">
              <Check className="size-3 text-accent-contrast" aria-hidden="true" />
            </span>
          )}
        </span>
        <span
          className={cn(
            "w-full truncate text-[11px]",
            selected ? "font-semibold text-text-primary" : "text-text-secondary",
          )}
        >
          {label}
        </span>
      </button>
    </li>
  );
}

/** The note under the card: how they got it, why it matters. */
function NoteForm({ entryId, note }: { entryId: string; note: string | null }) {
  const [state, action] = useActionState<ShopState, FormData>(
    setShowcaseNoteAction,
    SHOP_IDLE,
  );

  return (
    <form action={action} className="flex flex-col gap-2 border-t border-border pt-3">
      <input type="hidden" name="entryId" value={entryId} />
      <label
        htmlFor={`note-${entryId}`}
        className="text-sm font-semibold text-text-primary"
      >
        {SHOWCASE_WORDS.note}
      </label>
      <textarea
        id={`note-${entryId}`}
        name="note"
        defaultValue={note ?? ""}
        maxLength={SHOWCASE_NOTE_MAX}
        rows={2}
        placeholder={SHOWCASE_WORDS.notePlaceholder}
        className="w-full resize-none rounded-[var(--radius-control)] border border-border bg-canvas px-3 py-2 text-sm text-text-primary placeholder:text-text-muted hover:border-border-strong focus:border-accent focus:outline-none"
      />
      <SaveNote saved={state.status === "equipped"} />
      {state.status === "error" && (
        <p role="status" className="text-sm text-danger">
          {state.message}
        </p>
      )}
    </form>
  );
}

function SaveNote({ saved }: { saved: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="cursor-pointer self-end rounded-[var(--radius-control)] border border-border bg-elevated px-3 py-1.5 text-sm font-semibold text-text-primary transition-colors hover:border-border-strong disabled:opacity-70"
    >
      {pending ? "Saving…" : saved ? SHOWCASE_WORDS.noteSaved : SHOWCASE_WORDS.saveNote}
    </button>
  );
}
