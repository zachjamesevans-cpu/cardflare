import { Image } from "expo-image";

import { getCardPage } from "./api";
import { variantTag, type CardMention } from "./card-mentions";

/**
 * "EB03-045 · Super Rare": a printing said once, the number and the
 * rarity, nothing a badge says or the number already holds (the set code,
 * "Alt Art", "Reprint", "Parallel"). Shared by the @ menu's rows and the
 * preview (2026-12-23).
 */
export function printingLine(number: string, label: string | null | undefined): string {
  const set = number.split("-")[0]?.toLowerCase() ?? "";
  const rarity = (label ?? "")
    .split(/\s*·\s*/)
    .map((part) => part.trim())
    .find((part) => {
      const low = part.toLowerCase();
      if (!low || low === set) return false;
      return variantTag(part) === null && !/alt|serial|parallel|foil|reprint|normal|promo/.test(low);
    });
  return [number, rarity].filter(Boolean).join(" · ");
}

/** The corner badge: the printing's variant, or SEC for a secret rare. */
export function printingBadge(label: string | null | undefined): string | null {
  return variantTag(label ?? null) ?? (/secret/i.test(label ?? "") ? "SEC" : null);
}

/**
 * What a mentioned card looks like, known before it is tapped
 * (2026-12-23, the founder: the preview showed "an empty card
 * placeholder ... and then the artwork eventually loads").
 *
 * Filled from everywhere the app already has a card's picture: the @
 * menu's rows, the post's own cards, and, for a mention somebody else
 * wrote, one quiet card-page read per card the first time the mention
 * is drawn on screen. The picture itself is warmed in expo-image's disk
 * cache, so the preview draws it on its first frame.
 */
export interface MentionArt {
  name: string;
  number: string;
  imageUrl: string | null;
  /** The printing's own label, as the catalogue says it. */
  label: string | null;
}

const art = new Map<string, MentionArt>();
/* Card pages asked for already, so a mention seen twice is asked once. */
const asked = new Map<string, Promise<void>>();

const keyOf = (cardId: string, printingId: string | null) => `${cardId}:${printingId ?? ""}`;

export function artFor(mention: Pick<CardMention, "cardId" | "printingId">): MentionArt | null {
  return art.get(keyOf(mention.cardId, mention.printingId)) ?? null;
}

/** Kept, and the picture warmed: from a menu row or a post's card. */
export function rememberArt(
  cardId: string,
  printingId: string | null,
  value: MentionArt,
): void {
  const key = keyOf(cardId, printingId);
  if (art.has(key) && !value.imageUrl) return;
  art.set(key, value);
  if (value.imageUrl) void Image.prefetch(value.imageUrl, "disk").catch(() => false);
}

/**
 * A mention's card read once, its picture warmed. Resolves when known
 * (or when the read failed, with nothing kept).
 */
export function prefetchMention(mention: CardMention): Promise<void> {
  if (artFor(mention)?.imageUrl) return Promise.resolve();
  const key = keyOf(mention.cardId, mention.printingId);
  const pending = asked.get(key);
  if (pending) return pending;
  const read = getCardPage(mention.cardId)
    .then(({ page }) => {
      const match = mention.printingId
        ? (page.card.arts ?? []).find((entry) =>
            (entry.printingIds ?? []).includes(mention.printingId as string),
          )
        : undefined;
      rememberArt(mention.cardId, mention.printingId, {
        name: page.card.name,
        number: page.card.number,
        imageUrl: match?.imageUrl ?? page.card.imageUrl ?? null,
        label: match?.label ?? null,
      });
    })
    .catch(() => {
      /* Asked again next time it is tapped. */
      asked.delete(key);
    });
  asked.set(key, read);
  return read;
}
