"use server";

import { revalidatePath } from "next/cache";

import { getViewer } from "@/lib/auth/session";
import { playerForUser } from "@/lib/players/accounts";
import { setEquip } from "@/lib/players/equips";
import {
  addToShowcase,
  dressShowcaseKind,
  dressWholeShowcase,
  moveShowcaseCard,
  removeFromShowcase,
} from "@/lib/players/profile";
import { CARD_DRESS_KINDS, type CardDressKind } from "@/lib/players/showcase-dress";

/**
 * The Dress view's writes (components/players/showcase-dress.tsx).
 *
 * Called straight from the view with arguments rather than a form,
 * because every tap saves on its own: the card on screen changes at
 * once, the write goes behind it, and a false answer puts the card
 * back. A Server Action is a public endpoint, so every argument is
 * checked here and the player always comes from the session.
 */

async function viewerPlayerId(): Promise<string | null> {
  const viewer = await getViewer();
  return viewer.kind === "player"
    ? viewer.playerId
    : viewer.kind === "anonymous"
      ? null
      : ((await playerForUser(viewer.user.id))?.id ?? null);
}

const ENTRY = /^[0-9a-f-]{36}$/i;
const SLUG = /^[a-z0-9-]{1,40}$/;

const cleanSlug = (value: unknown): string | null | undefined =>
  value === null
    ? null
    : typeof value === "string" && SLUG.test(value)
      ? value
      : undefined;

const isCardKind = (value: unknown): value is CardDressKind =>
  typeof value === "string" && (CARD_DRESS_KINDS as readonly string[]).includes(value);

function repaint(): void {
  revalidatePath("/profile");
  revalidatePath("/profile/edit");
}

/** One row on one card: wear it, or null for none. */
export async function dressCardAction(
  entryId: string,
  kind: string,
  slug: string | null,
): Promise<boolean> {
  const playerId = await viewerPlayerId();
  const clean = cleanSlug(slug);
  if (!playerId || typeof entryId !== "string" || !ENTRY.test(entryId)) return false;
  if (!isCardKind(kind) || clean === undefined) return false;

  const done = await dressShowcaseKind(playerId, entryId, kind, clean);
  if (done) repaint();
  return done;
}

/** The background behind the whole showcase: a profile equip. */
export async function dressBackgroundAction(slug: string | null): Promise<boolean> {
  const playerId = await viewerPlayerId();
  const clean = cleanSlug(slug);
  if (!playerId || clean === undefined) return false;

  const outcome = await setEquip(playerId, "background", clean);
  const done = outcome === "equipped" || outcome === "cleared";
  if (done) repaint();
  return done;
}

/** Apply to all cards: this card's look, on every card. */
export async function dressAllCardsAction(look: {
  border: string | null;
  pattern: string | null;
  animation: string | null;
}): Promise<boolean> {
  const playerId = await viewerPlayerId();
  if (!playerId || !look || typeof look !== "object") return false;

  const clean = {
    border: cleanSlug(look.border),
    pattern: cleanSlug(look.pattern),
    animation: cleanSlug(look.animation),
  };
  if (Object.values(clean).some((value) => value === undefined)) return false;

  const done = await dressWholeShowcase(
    playerId,
    clean as Record<CardDressKind, string | null>,
  );
  if (done) repaint();
  return done;
}

/**
 * Add a card's art on show to the showcase, from the card's own view
 * opened by Add a card's search (add-to-showcase-button.tsx): the
 * printing the player swiped to, alt arts included.
 *
 * The card is already on the grid by the time this runs - the button
 * draws it ahead of the write (showcase-pending.ts) - so this answers
 * with the new row's id and nothing else. No revalidatePath: that made
 * the action re-render the whole page it was called from (the card
 * view over the profile) inside its own response, and then the button
 * pushed and refreshed the profile twice more, about three seconds
 * before the card appeared. The profile is dynamic, so the next visit
 * reads it fresh anyway.
 */
export async function addShowcaseCardAction(
  cardId: string,
  printingId: string | null,
): Promise<
  { ok: true; id: string } | { ok: false; reason: "full" | "duplicate" | "failed" }
> {
  const playerId = await viewerPlayerId();
  const refused = { ok: false, reason: "failed" } as const;
  if (!playerId || typeof cardId !== "string" || !ENTRY.test(cardId)) return refused;
  if (
    printingId !== null &&
    (typeof printingId !== "string" || !ENTRY.test(printingId))
  ) {
    return refused;
  }

  const outcome = await addToShowcase(playerId, cardId, printingId);
  if (outcome.ok) return { ok: true, id: outcome.id };
  return outcome.reason === "full" || outcome.reason === "duplicate"
    ? { ok: false, reason: outcome.reason }
    : refused;
}

/** One place earlier (-1) or later (+1). */
export async function moveCardAction(entryId: string, step: number): Promise<boolean> {
  const playerId = await viewerPlayerId();
  if (!playerId || typeof entryId !== "string" || !ENTRY.test(entryId)) return false;
  if (step !== -1 && step !== 1) return false;

  const done = await moveShowcaseCard(playerId, entryId, step);
  if (done) repaint();
  return done;
}

/** Off the showcase. */
export async function removeCardAction(entryId: string): Promise<boolean> {
  const playerId = await viewerPlayerId();
  if (!playerId || typeof entryId !== "string" || !ENTRY.test(entryId)) return false;

  const done = await removeFromShowcase(playerId, entryId);
  if (done) repaint();
  return done;
}
