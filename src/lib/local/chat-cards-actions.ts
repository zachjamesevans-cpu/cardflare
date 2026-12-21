"use server";

import { z } from "zod";

import { getViewer } from "@/lib/auth/session";
import { listBinders, readBinder } from "@/lib/binder/binder";
import { accountIdentity } from "@/lib/players/account-identity";
import { blockedBetween } from "@/lib/players/safety";
import { listOfferings } from "@/lib/players/wants";

/**
 * What the message box's "+" picks from, on the website (2026-12-03):
 * your binders, theirs, and what they are offering on their Flares. The
 * app reads the same through /api/v1/binders, /api/players/[id]/binders
 * and the profile. Reads only: what is picked is checked again when it
 * is sent (shareCardsInThread, createThreadOffer).
 */

export interface PickBinder {
  id: string;
  name: string;
  count: number;
}

export interface PickCard {
  entryId: string | null;
  cardId: string;
  printingId: string | null;
  name: string;
  number: string;
  imageUrl: string | null;
  printingLabel: string | null;
  /** Copies there: in the binder, or offered on the Flare. */
  quantity: number;
}

async function viewer(): Promise<string | null> {
  return (await accountIdentity(await getViewer()))?.playerId ?? null;
}

/** Your binders (every one), or theirs that you may open. */
export async function pickBindersAction(ownerId: string | null): Promise<PickBinder[]> {
  const me = await viewer();
  if (!me) return [];
  const owner = ownerId ? z.guid().safeParse(ownerId) : null;
  if (owner && !owner.success) return [];
  const binders = await listBinders(owner?.data ?? me, me);
  return binders.map((binder) => ({
    id: binder.id,
    name: binder.name,
    count: binder.count,
  }));
}

/** One binder's cards, yours or one of theirs you may open. */
export async function pickBinderCardsAction(
  ownerId: string | null,
  binderId: string,
): Promise<PickCard[]> {
  const me = await viewer();
  const id = z.guid().safeParse(binderId);
  if (!me || !id.success) return [];
  const owner = ownerId ? z.guid().safeParse(ownerId) : null;
  if (owner && !owner.success) return [];
  const binder = await readBinder(owner?.data ?? me, me, id.data);
  if (!binder) return [];
  return binder.cards.map((card) => ({
    entryId: card.entryId,
    cardId: card.cardId,
    printingId: card.printingId,
    name: card.name,
    number: card.number,
    imageUrl: card.imageUrl,
    printingLabel: card.printingLabel,
    quantity: card.quantity,
  }));
}

/** What they are offering on their open Flares: asked for as catalogue cards. */
export async function pickFlaresAction(ownerId: string): Promise<PickCard[]> {
  const me = await viewer();
  const owner = z.guid().safeParse(ownerId);
  if (!me || !owner.success || owner.data === me) return [];
  /* The binders above check this inside the read; Flares do not. */
  if (await blockedBetween(me, owner.data)) return [];
  const offered = await listOfferings(owner.data);
  return offered.map((row) => ({
    entryId: null,
    cardId: row.cardId,
    printingId: row.printingId,
    name: row.cardName,
    number: row.cardNumber,
    imageUrl: row.imageUrl,
    printingLabel: row.printingLabel,
    quantity: row.quantity,
  }));
}
