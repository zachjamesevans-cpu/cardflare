import type { ReactNode } from "react";
import { Sparkles } from "lucide-react";

import { StoreDescription } from "@/components/stores/store-description";
import { StoreMoreMenu } from "@/components/stores/store-more-menu";
import { StoreShareButton } from "@/components/stores/store-share-button";
import { UltraInfo } from "@/components/stores/ultra-info";
import { VerifiedMark } from "@/components/stores/verified-mark";
import { cn } from "@/lib/cn";
import { storeHandleLabel, storePath } from "@/lib/stores/store-handle";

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
 * The store's picture, Instagram's profile circle (the minimal pass,
 * 2026-12-24): the logo, or two letters on charcoal when there is none.
 * The app's StoreAvatar. Eager: it is what the page opens on.
 */
export function StoreAvatar({
  name,
  logoUrl,
}: {
  name: string;
  logoUrl: string | null;
}) {
  return (
    <span className="flex size-[86px] shrink-0 items-center justify-center overflow-hidden rounded-full bg-elevated">
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={logoUrl}
          alt=""
          width={86}
          height={86}
          className="size-full object-cover"
        />
      ) : (
        <span
          aria-hidden="true"
          className="text-[29px] font-bold tracking-[0.5px] text-text-primary"
        >
          {monogram(name)}
        </span>
      )}
    </span>
  );
}

/**
 * The slim row at the top of a store's page, standing in for the app's
 * bar (the minimal pass, 2026-12-24): the @handle with the Verified mark
 * on the left (Instagram's pattern, 2026-12-25; the bio below keeps the
 * name in bold), Share and the three dots on the right. Nothing else up
 * here. The dots hold only what the viewer can do, and are not drawn
 * when that is nothing.
 *
 * The heading's accessible name is still the store's name: a screen
 * reader hears "Dragon's Lair, @dragonslair", so the page announces the
 * shop first and the handle as what it is. A store with no handle yet
 * (before the migration) shows its name here, as it always did.
 */
export function StoreTopRow({
  storeId,
  handle = null,
  name,
  verified,
  headingLevel,
  homeable,
  home,
}: {
  storeId: string;
  /** The @handle without the "@"; share links use it. */
  handle?: string | null;
  name: string;
  verified: boolean;
  /** The public page owns its h1; inside the player shell it is an h2. */
  headingLevel: "h1" | "h2";
  /** Signed in, on a claimed store: home store is behind the dots. */
  homeable: boolean;
  /** Whether this is already the viewer's home store. */
  home: boolean;
}) {
  const Heading = headingLevel;
  const label = storeHandleLabel(handle);
  return (
    <div className="flex min-h-11 items-center gap-2">
      <Heading className="flex min-w-0 flex-1 items-center gap-1.5 text-[17px] font-bold text-text-primary">
        {label ? (
          <>
            <span className="sr-only">{name}, </span>
            <span className="truncate">{label}</span>
          </>
        ) : (
          <span className="truncate">{name}</span>
        )}
        {verified && <VerifiedMark className="size-[15px] shrink-0" />}
      </Heading>
      <div className="-mr-2.5 flex shrink-0 items-center">
        <StoreShareButton name={name} path={storePath({ storeId, handle })} />
        {homeable && (
          <StoreMoreMenu
            key={`${storeId}:${home}`}
            storeId={storeId}
            homeable={homeable}
            initialHome={home}
          />
        )}
      </div>
    </div>
  );
}

/**
 * The top of a store's page (the minimal pass, 2026-12-24): Instagram's
 * profile. The picture beside the numbers, then the bio: the name in
 * bold with Ultra as one small word beside it, the store's own words to
 * three lines, and where it is with whether it is open. The app draws
 * the same pieces (StoreAvatar, StatRow and StoreBio in
 * mobile/src/store-parts.tsx) with the same words.
 *
 * No cover: the cover photo, its upload and StoreBanner all stay, and
 * none of them is drawn here. No logo is two letters on charcoal, never
 * a stand-in picture.
 *
 * One component because two surfaces draw it - the public page and
 * the wizard's preview - and "what you see in the console is what a
 * player sees" is only true while they share the code.
 *
 * Verified sits with the name in the top row; what it means is said
 * once, small, in About. Ultra is the plan the store pays for, and the
 * word opens what it means for a player.
 *
 * A Founding Store, one of the ten that got cardflare off the ground,
 * wears one more mark beside the name in the wizard's preview.
 */
export function StorePageHeader({
  name,
  ultra,
  founding = false,
  unclaimed,
  description = null,
  city,
  region,
  placeHref = null,
  status = null,
  logoUrl,
  stats = null,
  frame = false,
  children,
}: {
  name: string;
  ultra: boolean;
  /** One of the ten Founding Stores. */
  founding?: boolean;
  unclaimed: boolean;
  /** The store's own words, clamped to three lines. */
  description?: string | null;
  city: string | null;
  region: string | null;
  /** Directions, when there is an address: the place is the link. */
  placeHref?: string | null;
  /** openStatus(): the one answer to "is it open", bio and About alike. */
  status?: { open: boolean; line: string } | null;
  logoUrl: string | null;
  /** The numbers beside the picture (StatRow). */
  stats?: ReactNode;
  /** The wizard's preview: a framed block. */
  frame?: boolean;
  /** Locals and the actions: the rest of the header, under the bio. */
  children?: ReactNode;
}) {
  const place = [city, region].filter(Boolean).join(", ") || null;
  /* An unclaimed listing says so where the bio would be. */
  const words = unclaimed ? "Unclaimed listing" : description;

  return (
    <div
      className={cn(
        "flex flex-col gap-3",
        frame && "rounded-[var(--radius-card)] border border-border bg-canvas p-4",
      )}
    >
      <div className="flex items-center gap-4">
        <StoreAvatar name={name} logoUrl={logoUrl} />
        {stats}
      </div>

      <div className="flex flex-col gap-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[15px] font-bold text-text-primary">{name}</p>
          {ultra && <UltraInfo />}
          {founding && (
            <span className="inline-flex items-center gap-1 rounded-full border border-accent/60 px-2 py-0.5 text-xs font-semibold text-accent">
              <Sparkles className="size-3.5" aria-hidden="true" />
              Founding Store
            </span>
          )}
        </div>
        {words && <StoreDescription text={words} />}
        {(place || status) && (
          <p className="text-sm leading-[19px] text-text-secondary">
            {place &&
              (placeHref ? (
                <a
                  href={placeHref}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-sm hover:text-text-primary focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
                >
                  {place}
                </a>
              ) : (
                place
              ))}
            {place && status ? " · " : null}
            {status && (
              <span className={status.open ? "text-success" : undefined}>
                {status.line}
              </span>
            )}
          </p>
        )}
      </div>

      {children}
    </div>
  );
}
