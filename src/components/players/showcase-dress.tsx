"use client";

import Link from "next/link";
import { useActionState, useState, useTransition, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { ArrowLeft, ArrowRight, Ban, Check, Flame, Lock, Trash2 } from "lucide-react";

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
import { CosmeticZoom } from "@/components/players/cosmetic-zoom";
import { ShowcaseViewer } from "@/components/players/showcase-viewer";
import { askForMotion } from "@/components/players/tilt-card";
import { BuyButtons } from "@/components/shop/buy-buttons";
import { ZOOM_CARD } from "@/lib/shop/shop-rules";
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
import {
  clearShowcaseFailed,
  forgetShowcaseCard,
  showcaseTileKey,
  useShowcasePending,
  withSettled,
} from "@/lib/players/showcase-pending";
import type { ShopBuyOutcome } from "@/lib/shop/shop";
import { buyShopItemAction } from "@/lib/shop/shop-actions";
import {
  boughtLine,
  NOT_ENOUGH,
  NOT_FOR_SALE,
  TRY_AGAIN,
  type PricePoint,
} from "@/lib/shop/shop-rules";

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
 * and says so. None first, then what the shop sells now that you do not
 * own yet (drawn the same, with a lock and its price), then what you own.
 * A tap on a locked one tries it on the big card - nothing saved - with
 * a buy bar under it (the shop's own BuyButtons); bought, it is worn.
 *
 * The same component is the Showcase tab of Edit profile. The app draws
 * the same thing (mobile/src/showcase-grid.tsx, showcase-dress-sheet.tsx)
 * with the same words (showcase-dress.ts).
 */

export interface DressOption {
  slug: string;
  name: string;
  art: CosmeticArtFileRef | null;
  owned: boolean;
  /** Its shop price while it is on the shelf, else null. */
  shop: { price: number; money: PricePoint | null } | null;
}

/** What a buy from the Dress view came back with, in the shop's words. */
function refusal(outcome: ShopBuyOutcome): string | null {
  switch (outcome) {
    case "bought":
    case "owned":
      return null;
    case "too-expensive":
      return NOT_ENOUGH;
    case "not-for-sale":
      return NOT_FOR_SALE;
    default:
      return TRY_AGAIN;
  }
}

type Equips = Partial<Record<DressRow, string | null>>;

export function OwnShowcase({
  cards: given,
  equips: givenEquips,
  options,
  balance,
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
  /** Per row: the shop's unowned, then what you own. None goes on top. */
  options: Record<DressRow, DressOption[]>;
  /** Embers to spend, for the buy bar. */
  balance: number;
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
  /* Writes still out. Each one's answer re-renders the page, and an
     answer to the first of two quick taps would put the second back the
     way it was for a moment; a fresh read is taken once they are all in. */
  const [writing, setWriting] = useState(0);
  const [seen, setSeen] = useState({ given, givenEquips });
  if (writing === 0 && (seen.given !== given || seen.givenEquips !== givenEquips)) {
    setSeen({ given, givenEquips });
    setCards(given);
    setEquips(givenEquips);
  }

  /* Cards put up from a card's view ahead of the server
     (showcase-pending.ts): drawn at once, after the rest. One whose
     write has landed is an ordinary card, dressed and moved like any;
     one still saving is drawn but not opened, since it has no id yet. */
  const pending = useShowcasePending();
  const merged = (now: readonly ShowcaseCard[]) => withSettled(now, pending.adds);
  const live = merged(cards);
  const saving = pending.adds.filter(
    (add) => add.saving && !live.some((card) => card.id === add.card.id),
  );
  const shown = [...live, ...saving.map((add) => add.card)];
  const savingKeys = new Set(saving.map((add) => add.key));

  /* Bought here, ahead of the refreshed page: the lock comes off now. */
  const [boughtHere, setBoughtHere] = useState<ReadonlySet<string>>(new Set());
  const [spent, setSpent] = useState(0);

  const [openId, setOpenId] = useState<string | null>(null);
  /* A tap opens the card as everyone sees it (showcase-viewer.tsx),
     tilting and all; its Edit opens the Dress view. The founder
     (2026-12-11): "the 'tap a card to dress it' can go. it's all quite
     self explanatory." */
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const open = live.find((card) => card.id === openId) ?? null;
  const index = open ? live.indexOf(open) : -1;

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
    clearShowcaseFailed();
    apply();
    setWriting((now) => now + 1);
    startTransition(async () => {
      let landed = false;
      try {
        landed = await write();
      } catch {
        landed = false;
      }
      setWriting((now) => now - 1);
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
    const worn = wornOnCard(open.dress);
    const next = tapped(worn[kind], slug);
    if (next === worn[kind]) return;
    const id = open.id;
    const beforeDress = open.dress;
    optimistic(
      () =>
        setCards((now) =>
          merged(now).map((card) =>
            card.id === id ? { ...card, dress: { ...card.dress, [kind]: next } } : card,
          ),
        ),
      () =>
        setCards((now) =>
          merged(now).map((card) =>
            card.id === id ? { ...card, dress: beforeDress } : card,
          ),
        ),
      () => dressCardAction(id, kind, next),
    );
  };

  /** Bought from the buy bar: the lock comes off and it is worn. */
  const bought = (row: DressRow, slug: string, price: number) => {
    setBoughtHere((now) => new Set(now).add(slug));
    setSpent((now) => now + price);
    pick(row, slug);
  };

  /* Writes this card's look into every card's own dress; the profile's
     equips are left alone. */
  const applyAll = () => {
    if (!open) return;
    const look = wornOnCard(open.dress);
    const beforeCards = live;
    optimistic(
      () =>
        setCards((now) => merged(now).map((card) => ({ ...card, dress: { ...look } }))),
      () => setCards(beforeCards),
      () => dressAllCardsAction(look),
    );
  };

  const move = (step: -1 | 1) => {
    if (!open || index < 0) return;
    const to = index + step;
    if (to < 0 || to >= live.length) return;
    const before = live;
    const next = [...live];
    [next[index], next[to]] = [next[to], next[index]];
    optimistic(
      () => setCards(next),
      () => setCards(before),
      () => moveCardAction(open.id, step),
    );
  };

  const remove = () => {
    if (!open) return;
    const before = live;
    const id = open.id;
    setOpenId(null);
    optimistic(
      () => {
        forgetShowcaseCard(id);
        setCards((now) => merged(now).filter((card) => card.id !== id));
      },
      () => setCards(before),
      () => removeCardAction(id),
    );
  };

  if (shown.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-[var(--radius-control)] border border-dashed border-border-strong px-4 py-8 text-center">
        <p className="text-base font-semibold text-text-primary">
          {SHOWCASE_WORDS.emptyOwnTitle}
        </p>
        <p className="max-w-xs text-sm text-text-secondary">
          {SHOWCASE_WORDS.emptyOwnBody}
        </p>
        {addButton}
        {pending.failed && (
          <p role="status" className="text-sm text-danger">
            {pending.failed}
          </p>
        )}
      </div>
    );
  }

  return (
    <section className="flex w-full flex-col gap-2 text-left">
      <ShowcasePanel
        background={equips.background ?? null}
        backgroundArt={equips.background ? (allArt[equips.background] ?? null) : null}
      >
        {/* The profile tour's last stop: "Tap a showcase card, then Edit to dress it." */}
        <ul
          className={SHOWCASE_GRID}
          aria-label={SHOWCASE_WORDS.tab}
          data-tour="profile:showcase"
        >
          {shown.map((card) => (
            <li key={showcaseTileKey(card.id)} className="flex min-w-0 flex-col gap-1">
              <button
                type="button"
                onClick={() => {
                  if (savingKeys.has(card.id)) return;
                  setFailed(null);
                  clearShowcaseFailed();
                  askForMotion();
                  setViewingId(card.id);
                }}
                aria-label={`View ${card.name}`}
                aria-busy={savingKeys.has(card.id) || undefined}
                className={cn(
                  "w-full cursor-pointer rounded-[7px] transition-[transform,opacity] duration-[var(--duration-base)] focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none active:scale-95",
                  /* Still saving: drawn, a touch faded, not opened yet. */
                  savingKeys.has(card.id) && "cursor-default opacity-70",
                )}
              >
                <ShowcaseFace
                  card={card}
                  worn={wornOnCard(card.dress)}
                  art={allArt}
                  legacy={legacy}
                  imagesEnabled={imagesEnabled}
                />
              </button>
              <span className="truncate text-xs text-text-secondary">{card.name}</span>
            </li>
          ))}
          {shown.length < SHOWCASE_MAX && <li className="min-w-0">{addTile}</li>}
        </ul>
      </ShowcasePanel>

      {shown.length >= SHOWCASE_MAX && (
        <p className="text-xs text-text-muted">{SHOWCASE_WORDS.full}</p>
      )}
      {(failed ?? pending.failed) && !open && (
        <p role="status" className="text-sm text-danger">
          {failed ?? pending.failed}
        </p>
      )}

      <ShowcaseViewer
        cards={live}
        openId={viewingId}
        onClose={() => setViewingId(null)}
        onEdit={(id) => {
          setViewingId(null);
          setOpenId(id);
        }}
        art={allArt}
        legacy={legacy}
        imagesEnabled={imagesEnabled}
      />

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
            worn={wornOnCard(open.dress)}
            background={equips.background ?? null}
            options={options}
            owned={(option) => option.owned || boughtHere.has(option.slug)}
            balance={Math.max(0, balance - spent)}
            art={allArt}
            legacy={legacy}
            imagesEnabled={imagesEnabled}
            failed={failed}
            shopHref={shopHref}
            first={index === 0}
            last={index === live.length - 1}
            onPick={pick}
            onBought={bought}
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
  owned: isOwned,
  balance,
  art,
  legacy,
  imagesEnabled,
  failed,
  shopHref,
  first,
  last,
  onPick,
  onBought,
  onApplyAll,
  onMove,
  onRemove,
}: {
  card: ShowcaseCard;
  worn: Record<CardDressKind, string | null>;
  background: string | null;
  options: Record<DressRow, DressOption[]>;
  owned: (option: DressOption) => boolean;
  balance: number;
  art: ShelfArt;
  legacy: ShelfLegacy;
  imagesEnabled: boolean;
  failed: string | null;
  shopHref: string | null;
  first: boolean;
  last: boolean;
  onPick: (row: DressRow, slug: string | null) => void;
  onBought: (row: DressRow, slug: string, price: number) => void;
  onApplyAll: () => void;
  onMove: (step: -1 | 1) => void;
  onRemove: () => void;
}) {
  /* A locked option being tried on: shown, never saved. */
  const [zoomed, setZoomed] = useState(false);
  const [preview, setPreview] = useState<{ row: DressRow; option: DressOption } | null>(
    null,
  );
  const [buying, startBuying] = useTransition();
  const [buyMessage, setBuyMessage] = useState<string | null>(null);
  const current = (row: DressRow) =>
    preview?.row === row
      ? preview.option.slug
      : row === "background"
        ? background
        : worn[row];
  const shown =
    preview && preview.row !== "background"
      ? { ...worn, [preview.row]: preview.option.slug }
      : worn;

  const choose = (row: DressRow, option: DressOption | null) => {
    setBuyMessage(null);
    if (option && !isOwned(option) && option.shop) {
      setPreview((now) => (now?.option.slug === option.slug ? null : { row, option }));
      return;
    }
    setPreview(null);
    onPick(row, option?.slug ?? null);
  };

  const buyWithEmbers = () => {
    if (!preview?.option.shop) return;
    const { row, option } = preview;
    const price = option.shop?.price ?? 0;
    startBuying(async () => {
      setBuyMessage(null);
      const outcome = await buyShopItemAction(option.slug).catch(
        () => "failed" as const,
      );
      const refused = refusal(outcome);
      if (refused) {
        setBuyMessage(refused);
        return;
      }
      setPreview(null);
      setBuyMessage(boughtLine(option.name));
      onBought(row, option.slug, outcome === "bought" ? price : 0);
    });
  };

  const face = (
    <ShowcaseFace
      card={card}
      worn={shown}
      art={art}
      legacy={legacy}
      imagesEnabled={imagesEnabled}
    />
  );
  /* Tapped, the card opens full screen, as the shop's does. */
  const bigCard = (
    <>
      <button
        type="button"
        onClick={() => setZoomed(true)}
        aria-label={ZOOM_CARD}
        className="mx-auto block w-44 cursor-zoom-in rounded-[var(--radius-control)] transition-transform hover:scale-[1.02] focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none active:scale-[0.98]"
      >
        {face}
      </button>
      <CosmeticZoom open={zoomed} onClose={() => setZoomed(false)} label={card.name}>
        {face}
      </CosmeticZoom>
    </>
  );

  return (
    <div className="flex flex-col gap-4">
      {/* The card, big, wearing every tap as it lands - and a locked
          background, tried on, behind it. */}
      {preview?.row === "background" ? (
        <ShowcasePanel
          background={preview.option.slug}
          backgroundArt={preview.option.art}
        >
          {bigCard}
        </ShowcasePanel>
      ) : (
        bigCard
      )}

      {preview?.option.shop && (
        <div className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-border bg-elevated p-3">
          <div className="flex items-baseline justify-between gap-2">
            <p className="truncate text-base font-semibold text-text-primary">
              {preview.option.name}
            </p>
            <button
              type="button"
              onClick={() => {
                setPreview(null);
                setBuyMessage(null);
              }}
              className="cursor-pointer text-sm text-text-secondary hover:underline"
            >
              {SHOWCASE_WORDS.cancelPreview}
            </button>
          </div>
          <p className="text-xs text-text-muted">{SHOWCASE_WORDS.previewNote}</p>
          <BuyButtons
            target={{ slug: preview.option.slug }}
            money={preview.option.shop.money}
            price={preview.option.shop.price}
            balance={balance}
            pending={buying}
            onEmbers={buyWithEmbers}
          />
        </div>
      )}

      {buyMessage && (
        <p role="status" className="text-center text-sm text-text-secondary">
          {buyMessage}
        </p>
      )}

      {failed && (
        <p role="status" className="text-center text-sm text-danger">
          {failed}
        </p>
      )}

      {DRESS_ROWS.map((row) => {
        const offered = options[row];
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
                onPress={() => choose(row, null)}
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
              {offered.map((option) => (
                <Swatch
                  key={option.slug}
                  label={option.name}
                  selected={on === option.slug}
                  price={isOwned(option) ? null : (option.shop?.price ?? null)}
                  onPress={() => choose(row, option)}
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
            {offered.length === 0 && (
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
  price = null,
  onPress,
  children,
}: {
  label: string;
  selected: boolean;
  /** Set on one you do not own yet: a lock and its price, on the art. */
  price?: number | null;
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
          {price !== null && (
            <span
              className="absolute top-0.5 right-0.5 z-10 inline-flex items-center gap-0.5 rounded-full bg-canvas/85 px-1 py-px text-[9px] font-bold text-text-primary tabular-nums"
              aria-label={`${SHOWCASE_WORDS.locked}, ${price} Embers`}
            >
              <Lock className="size-2.5" aria-hidden="true" />
              <Flame className="size-2.5 text-ember" aria-hidden="true" />
              {price.toLocaleString("en-US")}
            </span>
          )}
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
