import type { ReactNode } from "react";
import { Sparkles } from "lucide-react";

import { UltraInfo } from "@/components/stores/ultra-info";
import { UltraMark } from "@/components/stores/ultra-mark";
import { VerifiedMark } from "@/components/stores/verified-mark";
import { cn } from "@/lib/cn";

/** Two letters for a store with no logo: "Dragon's Lair" is "DL". The
    app's monogram() in mobile/src/store-parts.tsx. */
export function monogram(name: string): string {
  const words = name
    .replace(/[^A-Za-z0-9 ]/g, "")
    .split(/\s+/)
    .filter(Boolean);
  return (
    words.length > 1 ? `${words[0][0]}${words[1][0]}` : (words[0] ?? "?").slice(0, 2)
  ).toUpperCase();
}

/**
 * How far the page's own padding reaches, so the cover can run past it
 * to the screen's edges on a phone and the logo lands on the text's
 * left edge. "card" is the wizard's preview: a framed block.
 */
const EDGES = {
  card: {
    frame:
      "overflow-hidden rounded-[var(--radius-card)] border border-border bg-canvas pb-6",
    cover: "",
    logo: "left-6",
    text: "px-6",
  },
  /* The signed-out page: px-4. */
  page: {
    frame: "",
    cover: "-mx-4 sm:mx-0 sm:overflow-hidden sm:rounded-t-[var(--radius-panel)]",
    logo: "left-4 sm:left-0",
    text: "",
  },
  /* Inside the player shell: px-2, sm:px-6. */
  shell: {
    frame: "",
    cover: "-mx-2 sm:mx-0 sm:overflow-hidden sm:rounded-t-[var(--radius-panel)]",
    logo: "left-2 sm:left-0",
    text: "",
  },
} as const;

/**
 * The top of a store's page (2026-12-24, the store and trade room
 * redesign): "Why should I visit this store?" The cover runs edge to
 * edge and fades into the page, the logo is a circle over its foot,
 * then the name, the marks, where it is and whether it is open. The
 * app draws the same pieces (StoreHero and StoreName in
 * mobile/src/store-parts.tsx) with the same words.
 *
 * A store with no cover gets the brand's own wash rather than an empty
 * box: no stock picture, nothing invented. No logo is two letters in
 * the accent, never a stand-in picture.
 *
 * One component because two surfaces draw it - the public page and
 * the wizard's preview - and "what you see in the console is what a
 * player sees" is only true while they share the code.
 *
 * Verified and Ultra are two separate marks because they mean two
 * different things: Verified is trust an admin granted, Ultra is the
 * plan the store pays for. What Verified means is said once, small,
 * in About.
 *
 * A Founding Store, one of the ten that got cardflare off the ground,
 * wears one more mark beside Ultra, for as long as it is one.
 */
export function StorePageHeader({
  name,
  verified,
  ultra,
  founding = false,
  unclaimed,
  city,
  region,
  distance = null,
  status = null,
  logoUrl,
  coverUrl,
  headingLevel = "h1",
  edges = "card",
  children,
}: {
  name: string;
  verified: boolean;
  ultra: boolean;
  /** One of the ten Founding Stores. */
  founding?: boolean;
  unclaimed: boolean;
  city: string | null;
  region: string | null;
  /** "2.4 mi away", only ever from a position already in hand. */
  distance?: string | null;
  /** openStatus(): the one answer to "is it open", header and About alike. */
  status?: { open: boolean; line: string } | null;
  logoUrl: string | null;
  coverUrl: string | null;
  /** The public page owns its h1; the wizard's preview sits under one. */
  headingLevel?: "h1" | "h2";
  /** Which padding the cover runs past (see EDGES). */
  edges?: keyof typeof EDGES;
  /** Stats, actions, locals: the rest of the header, under the name. */
  children?: ReactNode;
}) {
  const Heading = headingLevel;
  const edge = EDGES[edges];
  const place = [[city, region].filter(Boolean).join(", "), distance]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className={cn("flex flex-col gap-4", edge.frame)}>
      {/* The cover, then half the logo's height below it: the 88px
          circle straddles the cover's foot. */}
      <div className={cn("relative pb-11", edge.cover)}>
        <div
          aria-hidden="true"
          className="relative aspect-[50/21] min-h-[150px] w-full overflow-hidden bg-surface"
        >
          {coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={coverUrl} alt="" className="size-full object-cover" />
          ) : (
            <div className="size-full bg-gradient-to-br from-accent/20 via-accent/6 to-canvas" />
          )}
          {/* The foot of the cover dissolves into the page. */}
          <div className="absolute inset-x-0 bottom-0 h-[45%] bg-gradient-to-b from-transparent to-canvas" />
        </div>
        <span
          className={cn(
            "absolute bottom-0 flex size-22 items-center justify-center overflow-hidden rounded-full border-3 border-canvas bg-elevated",
            edge.logo,
          )}
        >
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logoUrl}
              alt=""
              width={88}
              height={88}
              className="size-full object-cover"
            />
          ) : (
            <span
              aria-hidden="true"
              className="text-[30px] font-extrabold tracking-[1px] text-accent"
            >
              {monogram(name)}
            </span>
          )}
        </span>
      </div>

      <div className={cn("flex flex-col gap-1", edge.text)}>
        <Heading className="flex flex-wrap items-center gap-2 text-[26px] leading-tight font-extrabold tracking-[-0.3px] text-text-primary">
          {name}
          {verified && <VerifiedMark className="size-5" />}
        </Heading>

        {(ultra || founding) && (
          <div className="flex flex-wrap items-center gap-2">
            {ultra && (
              <>
                <p className="text-xs font-semibold tracking-[0.14em] text-text-secondary uppercase">
                  cardflare <UltraMark /> store
                </p>
                {/* What Ultra means, quickly (2026-12-01). */}
                <UltraInfo />
              </>
            )}
            {founding && (
              <span className="inline-flex items-center gap-1 rounded-full border border-accent/60 px-2 py-0.5 text-xs font-semibold text-accent">
                <Sparkles className="size-3.5" aria-hidden="true" />
                Founding Store
              </span>
            )}
          </div>
        )}

        {place && <p className="text-[15px] text-text-secondary">{place}</p>}
        {status && (
          <p
            className={cn(
              "text-[15px] font-semibold",
              status.open ? "text-success" : "text-text-secondary",
            )}
          >
            {status.line}
          </p>
        )}
        {unclaimed && <p className="text-sm text-text-muted">Unclaimed listing</p>}
      </div>

      {children && (
        <div className={cn("flex flex-col gap-4", edge.text)}>{children}</div>
      )}
    </div>
  );
}
