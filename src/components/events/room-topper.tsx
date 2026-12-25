import Link from "next/link";
import { Timer } from "lucide-react";

import { CardImageZoom } from "@/components/cards/card-image-zoom";
import { RoomHelpButton } from "@/components/events/room-help";
import { RemoveEntry } from "@/components/lists/remove-entry";
import {
  MarkTraded,
  OfferList,
  PledgeSummary,
} from "@/components/matching/offer-controls";
import { PlayerAvatar } from "@/components/players/player-avatar";
import { VerifiedMark } from "@/components/stores/verified-mark";
import { QuantityBadge } from "@/components/ui/quantity-badge";
import { cn } from "@/lib/cn";
import { OFFERING, roomPresenceLine } from "@/lib/events/trade-room-copy";
import type { ListEntry } from "@/lib/lists/repository";
import { acceptsLabel } from "@/lib/lists/schema";
import type { Offer } from "@/lib/matching/schema";

/**
 * The live trade room's server-drawn pieces (2026-12-24, the redesign):
 * the header, and your own Flares as rows inside Manage. The app's
 * twins are RoomTopper in mobile/src/room-parts.tsx and the FlareRow
 * list in its PresenceBar; the words come from trade-room-copy.ts.
 */

/** A small steady dot that says "live": no pulse to reduce. */
export function LiveDot() {
  return (
    <span
      aria-hidden="true"
      className="size-2 shrink-0 rounded-full bg-accent shadow-[0_0_4px_var(--color-accent)]"
    />
  );
}

/** Faces, overlapping, the first few. */
export function FaceStack({
  faces,
  max = 6,
}: {
  faces: { id: string; name: string; avatarUrl: string | null }[];
  max?: number;
}) {
  return (
    <span className="flex shrink-0" aria-hidden="true">
      {faces.slice(0, max).map((face, index) => (
        <span
          key={face.id}
          className={cn("rounded-full border-2 border-canvas", index > 0 && "-ml-2")}
        >
          <PlayerAvatar
            displayName={face.name}
            seed={face.id}
            avatarUrl={face.avatarUrl}
            size="sm"
            className="size-[26px]! text-[10px]"
          />
        </span>
      ))}
    </span>
  );
}

/**
 * The room's header: the store, large, with its Verified mark and its
 * page behind it; a live dot and the room's name; the faces of who is
 * here and one line counting them and the Flares. The timer remote (for
 * this store's organizers) and the ? stay small, at the store's right.
 */
export function RoomTopper({
  storeId,
  storeName,
  verified,
  roomName,
  players,
  flareCount,
  faces,
  remoteHref,
}: {
  storeId: string;
  storeName: string;
  verified: boolean;
  roomName: string;
  players: number;
  flareCount: number;
  faces: { id: string; name: string; avatarUrl: string | null }[];
  remoteHref: string | null;
}) {
  const line = roomPresenceLine(players, flareCount);
  return (
    <header className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <Link
          href={`/s/${storeId}`}
          className="flex min-w-0 flex-1 items-center gap-2 underline-offset-4 hover:underline"
        >
          <h1 className="min-w-0 truncate text-2xl font-extrabold tracking-tight text-text-primary">
            {storeName}
          </h1>
          {verified && <VerifiedMark className="size-[18px]" />}
        </Link>
        <div className="flex shrink-0 items-center gap-2">
          {remoteHref && (
            <Link
              href={remoteHref}
              aria-label="Timer remote"
              title="Timer remote"
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-accent/40 bg-surface text-accent transition-colors hover:border-accent hover:bg-accent/10"
            >
              <Timer className="size-4" aria-hidden="true" />
            </Link>
          )}
          <RoomHelpButton />
        </div>
      </div>
      <p className="flex items-center gap-2">
        <LiveDot />
        <span className="text-[15px] font-semibold text-text-secondary">
          {roomName}
        </span>
      </p>
      {(line || faces.length > 0) && (
        <div className="mt-1 flex items-center gap-2.5">
          {faces.length > 0 && <FaceStack faces={faces} />}
          {line && (
            <span className="min-w-0 text-sm text-text-muted tabular-nums">{line}</span>
          )}
        </div>
      )}
    </header>
  );
}

/**
 * Your own Flares, as rows, inside Manage: the card, how many, its
 * printing, who has offered with their "We traded", "Traded it? Mark it
 * done", and the two exits (Found it, Take down). The same controls the
 * board's stacked rows have always carried.
 */
export function OwnFlareRows({
  entries,
  code,
  offers,
  imagesEnabled,
  early,
}: {
  entries: ListEntry[];
  code: string;
  offers: Map<string, Offer[]>;
  imagesEnabled: boolean;
  early: boolean;
}) {
  return (
    <ul className="flex flex-col">
      {entries.map((entry) => {
        const found = entry.foundQuantity >= entry.quantity;
        const entryOffers = offers.get(entry.id) ?? [];
        return (
          <li
            key={entry.id}
            className={cn(
              "relative flex flex-col border-t border-border py-3 first:border-t-0 first:pt-0",
              found && "opacity-60 grayscale",
            )}
          >
            <div className="flex items-start gap-3">
              <CardImageZoom
                imageUrl={entry.imageUrl}
                exactName={entry.cardName}
                cardNumber={entry.cardNumber}
                enabled={imagesEnabled}
                anyPrinting={!entry.printingId}
                caption={entry.printingLabel ?? "Any printing"}
                note={entry.note}
                lookingFor={entry.quantity}
                direction={entry.intent}
                terms={acceptsLabel(entry)}
                pledges={entryOffers.map((offer) => ({
                  name: offer.displayName ?? "A player",
                  quantity: offer.quantity,
                }))}
              />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex items-baseline gap-x-2">
                  <p className="min-w-0 font-semibold text-text-primary">
                    {entry.cardName}
                  </p>
                  <QuantityBadge
                    quantity={entry.quantity}
                    size="md"
                    className="shrink-0 self-center"
                  />
                  {found && (
                    <span className="shrink-0 text-xs font-bold tracking-wider text-accent uppercase">
                      Found
                    </span>
                  )}
                  {!found && (
                    <RemoveEntry
                      code={code}
                      kind="flare"
                      entryId={entry.id}
                      variant="row"
                      className="ml-auto shrink-0"
                    />
                  )}
                </div>
                <p className="flex flex-wrap items-center gap-x-2 font-mono text-xs text-text-muted">
                  <span>{entry.cardNumber}</span>
                  <span className="font-sans">
                    {entry.intent === "showcase" ? `${OFFERING} · ` : ""}
                    {entry.printingLabel ?? "Any printing"}
                  </span>
                </p>
              </div>
            </div>
            <div className="flex flex-col">
              <PledgeSummary offers={entryOffers} asked={entry.quantity} />
              {entryOffers.length > 0 && (
                <OfferList
                  offers={entryOffers}
                  code={code}
                  flareId={entry.id}
                  early={early}
                />
              )}
              {!found && <MarkTraded code={code} flareId={entry.id} />}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
