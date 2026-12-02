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
import { SHOP_KINDS } from "@/lib/shop/shop-rules";
import type { ArtMap, Look, ShopOwner } from "./types";

/**
 * The viewer wearing a look: their own picture with its ring and aura,
 * their name in its style with badge and title, one of their showcase
 * cards in its border, pattern and animation on its background, and
 * the scene playing behind it all.
 *
 * The same worn pieces the profile draws (players/worn.tsx and
 * PlayerAvatar), so a try-on is exactly what everyone will see. Used
 * by the item and bundle sheets, the Locker, and - compact - as the
 * art on a bundle's tile.
 */
export function LookPreview({
  owner,
  look,
  art,
  compact = false,
  className,
}: {
  owner: ShopOwner;
  look: Look;
  art: ArtMap;
  compact?: boolean;
  className?: string;
}) {
  const rive: WornArt = Object.fromEntries(
    SHOP_KINDS.map((kind) => {
      const slug = look[kind];
      return [kind, slug ? (art[slug] ?? null) : null];
    }),
  );

  return (
    <div
      className={cn(
        "relative isolate overflow-hidden rounded-[var(--radius-card)] border border-border bg-canvas",
        className,
      )}
    >
      <WornSceneLayer worn={look} rive={rive} />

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
            className={cn("max-w-full font-extrabold", compact ? "text-sm" : "text-lg")}
          />
        </div>

        <div
          className={cn(
            "relative grid shrink-0 place-items-center overflow-hidden rounded-[var(--radius-control)]",
            compact ? "p-2" : "p-3",
            backgroundClass(look),
          )}
        >
          <WornBackdrop rive={rive} />
          <div className={cn("relative", compact ? "w-16" : "w-20 sm:w-24")}>
            <WornCardShell worn={look} rive={rive} className="w-full">
              {owner.cardImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={owner.cardImage}
                  alt=""
                  className="relative block aspect-[63/88] w-full rounded-[5px] object-cover"
                />
              ) : (
                <span className="relative block aspect-[63/88] w-full rounded-[5px] border border-border bg-elevated" />
              )}
            </WornCardShell>
          </div>
        </div>
      </div>
    </div>
  );
}
