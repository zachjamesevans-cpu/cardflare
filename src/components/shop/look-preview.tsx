import { PlayerAvatar } from "@/components/players/player-avatar";
import {
  backgroundClass,
  WornBackdrop,
  WornCardShell,
  WornNameRow,
  WornSceneLayer,
  type WornArt,
} from "@/components/players/worn";
import { cn } from "@/lib/cn";
import { SHOP_KINDS, ZOOM_CARD } from "@/lib/shop/shop-rules";
import type { ArtMap, Look, ShopOwner } from "./types";

/** The files behind whatever the look wears, by kind. */
function wornArt(look: Look, art: ArtMap): WornArt {
  return Object.fromEntries(
    SHOP_KINDS.map((kind) => {
      const slug = look[kind];
      return [kind, slug ? (art[slug] ?? null) : null];
    }),
  );
}

/**
 * One of the viewer's cards wearing the look's border, pattern and
 * animation, filling the width it is given. What the preview shows on
 * its swatch and what the full-screen zoom (CosmeticZoom) draws.
 */
export function LookCard({
  owner,
  look,
  art,
}: {
  owner: ShopOwner;
  look: Look;
  art: ArtMap;
}) {
  return (
    <WornCardShell worn={look} rive={wornArt(look, art)} className="w-full">
      {owner.cardImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={owner.cardImage}
          alt=""
          className="relative block aspect-[63/88] w-full rounded-[5px] object-cover"
        />
      ) : (
        /* No card on show: a flat card face, never an empty outline
           (2026-12-25), so the worn border has something to frame. */
        <span className="relative block aspect-[63/88] w-full rounded-[5px] bg-elevated" />
      )}
    </WornCardShell>
  );
}

/**
 * The card as the full-screen zoom shows it: on its showcase
 * background when the look has one, so a background opens too.
 */
export function ZoomedLook({
  owner,
  look,
  art,
}: {
  owner: ShopOwner;
  look: Look;
  art: ArtMap;
}) {
  if (!look.background) return <LookCard owner={owner} look={look} art={art} />;
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-[var(--radius-card)] p-[9%]",
        backgroundClass(look),
      )}
    >
      <WornBackdrop rive={wornArt(look, art)} background={look.background} />
      <div className="relative">
        <LookCard owner={owner} look={look} art={art} />
      </div>
    </div>
  );
}

/**
 * The viewer wearing a look: their own picture with its ring and aura,
 * their name in its style with badge and title, one of their showcase
 * cards in its border, pattern and animation on its background, and
 * the scene playing behind it all.
 *
 * The same worn pieces the profile draws (players/worn.tsx and
 * PlayerAvatar), so a try-on is exactly what everyone will see. Used
 * by the item and bundle sheets and - compact - as the
 * art on a bundle's tile.
 *
 * `cardOnly` is a card border's try-on (previewsCardOnly): the card
 * alone, bigger, in the middle - no picture, no name. `onZoom` makes
 * the card a button that opens it full screen.
 */
export function LookPreview({
  owner,
  look,
  art,
  compact = false,
  cardOnly = false,
  onZoom,
  className,
}: {
  owner: ShopOwner;
  look: Look;
  art: ArtMap;
  compact?: boolean;
  cardOnly?: boolean;
  onZoom?: () => void;
  className?: string;
}) {
  const rive = wornArt(look, art);

  const card = (
    <div
      className={cn(
        "relative",
        cardOnly ? "w-40 sm:w-48" : compact ? "w-16" : "w-20 sm:w-24",
      )}
    >
      <LookCard owner={owner} look={look} art={art} />
    </div>
  );

  const swatch = (
    <div
      className={cn(
        "relative grid shrink-0 place-items-center overflow-hidden rounded-[var(--radius-control)]",
        compact ? "p-2" : cardOnly ? "p-0" : "p-3",
        backgroundClass(look),
      )}
    >
      <WornBackdrop rive={rive} background={look.background} />
      {onZoom ? (
        <button
          type="button"
          onClick={onZoom}
          aria-label={ZOOM_CARD}
          className="cursor-zoom-in rounded-[var(--radius-control)] transition-transform hover:scale-[1.02] focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none active:scale-[0.98]"
        >
          {card}
        </button>
      ) : (
        card
      )}
    </div>
  );

  return (
    <div
      className={cn(
        "relative isolate overflow-hidden rounded-[var(--radius-card)] border border-border bg-canvas",
        className,
      )}
    >
      <WornSceneLayer worn={look} rive={rive} />

      {cardOnly ? (
        <div className="relative flex items-center justify-center px-4 py-6">
          {swatch}
        </div>
      ) : (
        <div
          className={cn(
            "relative flex items-center justify-center",
            compact ? "h-full gap-3 p-3" : "gap-6 px-4 py-6 sm:gap-10",
          )}
        >
          <div className="flex min-w-0 flex-col items-center gap-2">
            <PlayerAvatar
              displayName={owner.displayName}
              seed={owner.playerId}
              avatarUrl={owner.avatarUrl}
              frame={owner.frame}
              ring={look.ring ?? null}
              aura={look.aura ?? null}
              ringArt={rive.ring ?? null}
              auraArt={rive.aura ?? null}
              className={compact ? "size-14 text-lg" : "size-20 text-2xl sm:size-24"}
            />
            <WornNameRow
              name={owner.displayName}
              worn={look}
              withTitle={!compact}
              className={cn(
                "max-w-full font-extrabold",
                compact ? "text-sm" : "text-lg",
              )}
            />
          </div>

          {swatch}
        </div>
      )}
    </div>
  );
}
