"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getViewer } from "@/lib/auth/session";
import { listBinders } from "@/lib/binder/binder";
import { REFUSED_WORD } from "@/lib/local/message-refusal";
import { accountIdentity } from "@/lib/players/account-identity";
import { GIVE_NOT_YOURS } from "@/lib/trades/trade-offer-copy";
import { offerLineInput } from "@/lib/trades/offer-lines";
import {
  answerOffer,
  createOffer,
  createThreadOffer,
  withdrawOffer,
  type OfferFailure,
  type OfferView,
} from "@/lib/trades/trade-offers";

/**
 * The website's doors to two-way trade offers (2026-12-02), over the same
 * src/lib/trades/trade-offers.ts the app's API uses. Every input is
 * re-checked here: a Server Action is a public POST.
 */

/* An entry, or (on either side's "get") a catalogue card asked for. */
const line = offerLineInput;

const MESSAGES: Record<OfferFailure, string> = {
  unavailable: "Could not send that. Try again in a moment.",
  "not-found": "That binder or offer isn't there any more.",
  yours: "That's your own binder.",
  blocked: "You can't trade with this player.",
  empty: "Pick a card first.",
  "not-your-turn": "It's their move.",
  closed: "This offer is finished.",
  "not-yours": GIVE_NOT_YOURS,
  refused: REFUSED_WORD,
};

/** Your binders, to attach to an offer: every one, private included. */
export async function myBindersForOfferAction(): Promise<
  { id: string; name: string; forTrade: boolean; count: number }[]
> {
  const account = await accountIdentity(await getViewer());
  if (!account) return [];
  const binders = await listBinders(account.playerId, account.playerId);
  return binders.map((binder) => ({
    id: binder.id,
    name: binder.name,
    forTrade: binder.forTrade,
    count: binder.count,
  }));
}

export async function createTradeOfferAction(
  binderId: string,
  input: unknown,
  nightId: string | null = null,
): Promise<
  { ok: true; threadId: string; message: string } | { ok: false; message: string }
> {
  const account = await accountIdentity(await getViewer());
  if (!account) return { ok: false, message: "Sign in to make an offer." };
  const parsed = z
    .object({
      items: z.array(line).min(1).max(30),
      note: z.string().max(500).nullable().optional(),
      attachBinderIds: z.array(z.guid()).max(10).optional(),
      give: z.array(line).max(30).optional(),
    })
    .safeParse(input);
  const id = z.guid().safeParse(binderId);
  if (!parsed.success || !id.success) return { ok: false, message: MESSAGES.empty };
  const night = nightId ? z.guid().safeParse(nightId) : null;

  /* No choice made: your binders up for trade, as the app starts with. */
  const attach =
    parsed.data.attachBinderIds ??
    (await listBinders(account.playerId, account.playerId))
      .filter((binder) => binder.forTrade)
      .map((binder) => binder.id);

  const result = await createOffer({
    viewerId: account.playerId,
    binderId: id.data,
    items: parsed.data.items,
    attachBinderIds: attach,
    note: parsed.data.note ?? null,
    nightId: night?.success ? night.data : null,
    give: parsed.data.give ?? [],
  });
  if (!result.ok) return { ok: false, message: MESSAGES[result.reason] };
  revalidatePath("/local");
  return {
    ok: true,
    threadId: result.threadId,
    message: `Sent to ${result.ownerName}`,
  };
}

export async function answerTradeOfferAction(
  offerId: string,
  input: unknown,
): Promise<{ ok: true; offer: OfferView } | { ok: false; message: string }> {
  const account = await accountIdentity(await getViewer());
  if (!account) return { ok: false, message: "Sign in first." };
  const id = z.guid().safeParse(offerId);
  const parsed = z
    .discriminatedUnion("action", [
      z.object({
        action: z.literal("change"),
        get: z.array(line).max(30),
        give: z.array(line).max(30),
      }),
      z.object({ action: z.literal("accept") }),
      z.object({ action: z.literal("decline") }),
    ])
    .safeParse(input);
  if (!id.success || !parsed.success)
    return { ok: false, message: MESSAGES["not-found"] };
  const result = await answerOffer(id.data, account.playerId, parsed.data);
  if (!result.ok) return { ok: false, message: MESSAGES[result.reason] };
  revalidatePath("/local");
  revalidatePath(`/offers/${id.data}`);
  return { ok: true, offer: result.offer };
}

/** "Withdraw offer": the last mover takes it back. */
export async function withdrawTradeOfferAction(
  offerId: string,
): Promise<{ ok: true; offer: OfferView } | { ok: false; message: string }> {
  const account = await accountIdentity(await getViewer());
  if (!account) return { ok: false, message: "Sign in first." };
  const id = z.guid().safeParse(offerId);
  if (!id.success) return { ok: false, message: MESSAGES["not-found"] };
  const result = await withdrawOffer(id.data, account.playerId);
  if (!result.ok) return { ok: false, message: MESSAGES[result.reason] };
  revalidatePath("/local");
  revalidatePath(`/offers/${id.data}`);
  return { ok: true, offer: result.offer };
}

/**
 * A two-sided offer from the conversation (2026-12-03): "You give" from
 * your binders only, "You get" from theirs or the catalogue. The server
 * checks both again (`checkSides` in trade-offers.ts).
 */
export async function createThreadOfferAction(
  threadId: string,
  input: unknown,
): Promise<
  { ok: true; threadId: string; message: string } | { ok: false; message: string }
> {
  const account = await accountIdentity(await getViewer());
  if (!account) return { ok: false, message: "Sign in to make an offer." };
  const id = z.guid().safeParse(threadId);
  const parsed = z
    .object({
      give: z.array(line).max(30),
      get: z.array(line).max(30),
      note: z.string().max(500).nullable().optional(),
    })
    .safeParse(input);
  if (!id.success || !parsed.success) return { ok: false, message: MESSAGES.empty };
  const result = await createThreadOffer({
    viewerId: account.playerId,
    threadId: id.data,
    give: parsed.data.give,
    get: parsed.data.get,
    note: parsed.data.note ?? null,
  });
  if (!result.ok) return { ok: false, message: MESSAGES[result.reason] };
  revalidatePath("/local");
  return {
    ok: true,
    threadId: result.threadId,
    message: `Sent to ${result.otherName}`,
  };
}
