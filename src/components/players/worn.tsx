import type { ReactNode } from "react";

import { cn } from "@/lib/cn";
import { CosmeticFilm } from "@/components/players/cosmetic-film";
import type { CosmeticArtFileRef } from "@/components/players/cosmetic-art";
import type { EquipKind } from "@/lib/players/equips";
import { hasShippedArt, isShippedFile, shippedArt } from "@/lib/players/shipped-art";
import { BADGE_MARK_FALLBACK, BADGE_MARKS, titleWords } from "@/lib/players/worn-words";

export { titleWords };

/**
 * The equipped catalogue, worn on a real profile.
 *
 * Same art classes the customize tiles preview - that is the whole
 * contract: what you tapped is what everyone sees. Every piece here
 * degrades to plain children when nothing is worn, so profiles without
 * equips render byte-for-byte as before.
 */

export type Worn = Partial<Record<EquipKind, string | null>>;

/** The dropped-in files behind whatever is worn, by category. */
export type WornArt = Partial<Record<EquipKind, CosmeticArtFileRef | null>>;

/*
 * No ring component here: the worn ring is drawn by PlayerAvatar itself
 * (its `ring` prop), because the ring must follow a player everywhere
 * their face shows - rosters, popups, boards - and every one of those
 * already renders PlayerAvatar.
 */

/** The name row: nameplate style, badge beside, title under. */
export function WornNameRow({
  name,
  worn,
  className,
  withTitle = true,
}: {
  name: string;
  worn: Worn;
  className?: string;
  /** False when the surface places the title chip itself. */
  withTitle?: boolean;
}) {
  return (
    <span className={cn("flex flex-col items-center gap-1", className)}>
      <span className="flex items-center gap-2">
        <span
          className={cn(
            "cfx-name",
            worn.nameplate ? `cfa-${worn.nameplate}` : "text-text-primary",
          )}
        >
          {name}
        </span>
        {worn.badge && (
          <span className={cn("cfx-badge", `cfa-${worn.badge}`)}>
            {BADGE_MARKS[worn.badge] ?? BADGE_MARK_FALLBACK}
          </span>
        )}
      </span>
      {withTitle && <WornTitleChip worn={worn} />}
    </span>
  );
}

/** The worn title as a chip, or nothing. */
export function WornTitleChip({ worn }: { worn: Worn }) {
  if (!worn.title) return null;
  return (
    <span className={cn("cfx-title-chip", `cfa-${worn.title}`)}>
      {titleWords(worn.title)}
    </span>
  );
}

/** A showcase card wearing its border, pattern and animation. */
export function WornCardShell({
  worn,
  rive,
  children,
  className,
}: {
  worn: Worn;
  rive?: WornArt;
  children: ReactNode;
  className?: string;
}) {
  const dressed = worn.border || worn.pattern || worn.animation;
  if (!dressed) return <>{children}</>;

  /* A Rive border, pattern or animation plays over the card face. Each
     is its own layer, so a Rive foil and a CSS border still mix. */
  const films = (["border", "pattern", "animation"] as const).flatMap((kind) => {
    /* A shipped drawing (the Ice border, a drawn holo or animation) is
       drawn by slug when the catalogue sent no file. */
    const film = rive?.[kind] ?? shippedArt(worn[kind]);
    return film ? [{ kind, film }] : [];
  });
  /* A border's drawing sits ON its CSS edge (the edge keeps the card's
     padding and glow). A drawn pattern or animation is the whole look,
     as a drawn scene is: its CSS never draws under it, the way the app
     never lets the Skia version stand in. */
  const pattern = hasShippedArt(worn.pattern) ? null : worn.pattern;
  const animation = hasShippedArt(worn.animation) ? null : worn.animation;

  /*
   * The padded, coloured edge exists ONLY when a border is worn. The
   * first cut drew the scaffold's default dark edge whenever anything
   * was worn, and a pattern with no border shipped every card inside
   * "this blueish frame" - the founder's words - that nobody chose.
   */
  return (
    <span
      className={cn(
        worn.border ? "cfx-card block" : "cfx-card-bare block",
        worn.border && `cfa-${worn.border}`,
        animation && `cfa-${animation}`,
        /* On the card, not the fx layer: the art's rules read
           `.cfa-pattern-x .cfx-card-fx`, a layer INSIDE the class, so a
           class on the layer itself drew nothing on real profiles. */
        pattern && `cfa-${pattern}`,
        className,
      )}
    >
      {children}
      <span className="cfx-card-fx" aria-hidden="true" />
      {films.map(({ kind, film }) => (
        <span
          key={kind}
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
          aria-hidden="true"
        >
          <CosmeticFilm art={film} fit={isShippedFile(film) ? "fill" : "cover"} />
        </span>
      ))}
    </span>
  );
}

/** Background and scene, over and behind a profile block. */
export function WornSceneLayer({ worn, rive }: { worn: Worn; rive?: WornArt }) {
  /* Snow and Falling Embers are drawings that ship in the repo: the
     slug is enough, with or without the catalogue's file. */
  const film = rive?.scene ?? shippedArt(worn.scene);

  if (film) {
    return (
      <span
        className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
        aria-hidden="true"
      >
        {isShippedFile(film) ? (
          /* The top of the block only, never taller than 4:3
             (SCENE_MAX_ASPECT): a tall block would scale it by height. */
          <span className="absolute top-0 left-0 block aspect-[3/4] max-h-full w-full">
            <CosmeticFilm art={film} fit="fill" />
          </span>
        ) : (
          <CosmeticFilm art={film} fit="cover" />
        )}
      </span>
    );
  }

  if (!worn.scene) return null;
  return (
    <span
      className={cn(
        "pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]",
        `cfa-${worn.scene}`,
      )}
      aria-hidden="true"
    >
      <span className="cfx-panel-fx" />
    </span>
  );
}

/**
 * The showcase shelf's backdrop, when the worn background is a file:
 * the catalogue's, or a shipped drawing by slug (shipped-art.ts). CSS
 * backgrounds stay a class on the panel (backgroundClass); a file
 * needs a layer of its own to play in.
 */
export function WornBackdrop({
  rive,
  background = null,
}: {
  rive?: WornArt;
  /** The worn background's slug, so a shipped drawing draws without a file. */
  background?: string | null;
}) {
  const film = rive?.background ?? shippedArt(background);
  if (!film) return null;

  return (
    <span
      className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
      aria-hidden="true"
    >
      {/* A shipped drawing places itself (its own preserveAspectRatio),
          exactly as the app's film draws it; any other file covers. */}
      <CosmeticFilm art={film} fit={isShippedFile(film) ? "fill" : "cover"} />
    </span>
  );
}

/** The panel's CSS background, or none when a drawing covers it. */
export function backgroundClass(worn: Worn): string | undefined {
  return worn.background && !hasShippedArt(worn.background)
    ? `cfa-${worn.background}`
    : undefined;
}
