/**
 * CARD MENTIONS (experiment, 2026-12-22): "@Roronoa Zoro" in a comment
 * or a message, tied to the exact card and printing picked.
 *
 * Pure and import-free, twinned byte for byte at
 * mobile/src/card-mentions.ts (tests/unit/card-mentions.test.ts).
 *
 * HOW A MENTION IS KEPT. The message text stays ordinary, readable text
 * ("Would you trade your @Yamato for my @Portgas.D.Ace?"), so an older
 * app, the website and a notification all read it as words. Beside it
 * rides a list of mentions, in the order they appear: each the label
 * written after the "@", and the card's catalogue id and printing id.
 * No character offsets are stored: the server tidies whitespace, and an
 * edit moves everything after it, so a mention is found again by
 * reading the text left to right for "@" + label. A mention whose words
 * were edited is simply not found, and the text reads as plain words:
 * a wrong card is never shown.
 */

export interface CardMention {
  /** What follows the "@" in the text: "Roronoa Zoro", "Shanks (AA)". */
  label: string;
  /** The catalogue card. */
  cardId: string;
  /** The exact printing (its art), or null for the card in general. */
  printingId: string | null;
}

/** At most this many mentions ride on one comment or message. */
export const MENTION_MAX = 10;
/** A label is a card's name and a short variant; never longer than this. */
export const LABEL_MAX = 80;
/** How far back from the cursor an "@" may open a query. */
const QUERY_MAX = 40;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The short variant to put after a name, from the printing's label as
 * the catalogue writes it ("OP-01 · SEC · Alt art"). Only what the
 * label actually says: alt art, special (SP), manga, promo. Anything
 * else is the plain name.
 */
export function variantTag(printingLabel: string | null | undefined): string | null {
  if (!printingLabel) return null;
  const parts = printingLabel.split(/\s*·\s*/).map((part) => part.trim().toLowerCase());
  if (parts.some((part) => part === "manga" || part.includes("manga"))) return "Manga";
  if (
    parts.some((part) => part === "sp" || part.startsWith("sp ") || part === "special")
  )
    return "SP";
  if (
    parts.some(
      (part) =>
        part.includes("alt art") || part === "aa" || part.includes("alternate art"),
    )
  ) {
    return "AA";
  }
  if (parts.some((part) => part === "promo" || part === "p")) return "Promo";
  return null;
}

/** "Roronoa Zoro", or "Roronoa Zoro (AA)" for an alt art printing. */
export function mentionLabel(name: string, printingLabel?: string | null): string {
  const clean = name
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, LABEL_MAX - 8);
  const tag = variantTag(printingLabel ?? null);
  return tag ? `${clean} (${tag})` : clean;
}

/**
 * The "@" query the cursor sits in, or null. An "@" opens one at the
 * start, after a space, a line break or an opening bracket or quote;
 * after a letter or digit it is an email address and does not. The
 * query runs from after the "@" to the cursor, may hold spaces (multi
 * word names) but no line break, and closes past QUERY_MAX characters.
 */
export function activeQuery(
  text: string,
  cursor: number,
): { start: number; query: string } | null {
  if (cursor < 0 || cursor > text.length) return null;
  const from = Math.max(0, cursor - QUERY_MAX - 1);
  for (let at = cursor - 1; at >= from; at -= 1) {
    const char = text[at];
    if (char === "\n") return null;
    if (char === "@") {
      const before = at === 0 ? "" : text[at - 1];
      if (before && !/[\s([{"'“‘]/.test(before)) return null;
      const query = text.slice(at + 1, cursor);
      /* One space after the "@" is a slip of the thumb ("@ Perona",
         2026-12-23): still the query. Two is not one any more. */
      if (/^\s\s/.test(query)) return null;
      return { start: at, query };
    }
  }
  return null;
}

/**
 * Put a picked card into the text: the "@query" becomes "@Label " (a
 * space after, so typing carries on), and the new cursor sits after it.
 */
export function insertMention(
  text: string,
  start: number,
  cursor: number,
  label: string,
): { text: string; cursor: number } {
  const after = text.slice(cursor);
  const glue = after.startsWith(" ") ? "" : " ";
  const inserted = `@${label}${glue}`;
  return {
    text: text.slice(0, start) + inserted + after,
    cursor: start + inserted.length + (glue ? 0 : 1),
  };
}

export type MentionSegment = { text: string; mention?: CardMention };

/**
 * Where "@label" sits in the text from `from` on, as a whole token: the
 * next character is not a letter or digit, so "@Yamatoo" is not a
 * mention of Yamato. -1 when it is not there.
 */
function findToken(text: string, token: string, from: number): number {
  let at = text.indexOf(token, from);
  while (at >= 0) {
    const next = text[at + token.length];
    if (next === undefined || !/[\p{L}\p{N}]/u.test(next)) return at;
    at = text.indexOf(token, at + 1);
  }
  return -1;
}

/**
 * The text cut into plain runs and mentions, for drawing. Mentions are
 * found in order, each after the last, as "@" + label; one that is not
 * found (its words were edited) is dropped, never guessed at.
 */
export function mentionSegments(
  text: string,
  mentions: readonly CardMention[],
): MentionSegment[] {
  const out: MentionSegment[] = [];
  let at = 0;
  for (const mention of mentions) {
    const token = `@${mention.label}`;
    const found = findToken(text, token, at);
    if (found < 0) continue;
    if (found > at) out.push({ text: text.slice(at, found) });
    out.push({ text: token, mention });
    at = found + token.length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

/** Only the mentions still in the text, in order (the rest were edited away). */
export function liveMentions(
  text: string,
  mentions: readonly CardMention[],
): CardMention[] {
  return mentionSegments(text, mentions).flatMap((segment) =>
    segment.mention ? [segment.mention] : [],
  );
}

/**
 * An edit to text that holds mentions. A single character deleted at
 * the end of, or inside, a mention takes the whole mention with it (the
 * way a tagged name goes in one backspace); any other edit keeps the
 * text as typed and drops the mentions whose words no longer match.
 */
export function editWithMentions(
  before: string,
  after: string,
  mentions: readonly CardMention[],
): { text: string; mentions: CardMention[] } {
  if (after.length === before.length - 1) {
    let at = 0;
    while (at < after.length && before[at] === after[at]) at += 1;
    /* `at` is where the one character went. */
    let cursor = 0;
    for (const mention of mentions) {
      const token = `@${mention.label}`;
      const found = findToken(before, token, cursor);
      if (found < 0) continue;
      cursor = found + token.length;
      if (at >= found && at < found + token.length) {
        const text = before.slice(0, found) + before.slice(found + token.length);
        return {
          text,
          mentions: liveMentions(
            text,
            mentions.filter((m) => m !== mention),
          ),
        };
      }
    }
  }
  return { text: after, mentions: liveMentions(after, mentions) };
}

/**
 * What a server keeps: at most MENTION_MAX well-formed mentions that the
 * text actually contains, in order, each label short and each id a
 * uuid. Anything else from a client is dropped, never stored.
 */
export function cleanMentions(text: string, raw: unknown): CardMention[] {
  if (!Array.isArray(raw)) return [];
  const shaped: CardMention[] = [];
  for (const entry of raw.slice(0, MENTION_MAX)) {
    if (!entry || typeof entry !== "object") continue;
    const { label, cardId, printingId } = entry as Record<string, unknown>;
    if (typeof label !== "string" || typeof cardId !== "string") continue;
    const tidy = label.replace(/\s+/g, " ").trim();
    if (!tidy || tidy.length > LABEL_MAX || !UUID.test(cardId)) continue;
    if (
      printingId !== null &&
      printingId !== undefined &&
      (typeof printingId !== "string" || !UUID.test(printingId))
    ) {
      continue;
    }
    shaped.push({
      label: tidy,
      cardId,
      printingId: typeof printingId === "string" ? printingId : null,
    });
  }
  return liveMentions(text, shaped);
}

/**
 * Two mentions of different cards that would read the same ("@Shanks"
 * twice) get the card number to tell them apart: "Shanks OP01-120".
 */
export function distinctLabel(
  label: string,
  cardNumber: string,
  existing: readonly CardMention[],
  cardId: string,
  printingId: string | null,
): string {
  const clash = existing.some(
    (mention) =>
      mention.label === label &&
      (mention.cardId !== cardId || mention.printingId !== printingId),
  );
  return clash && cardNumber ? `${label} ${cardNumber}`.slice(0, LABEL_MAX) : label;
}

/**
 * Mentions in the order the text holds them, for a card put in between
 * two others: each next one is whichever token sits earliest after the
 * last. A mention the text no longer holds is left out.
 */
export function orderMentions(
  text: string,
  mentions: readonly CardMention[],
): CardMention[] {
  const left = [...mentions];
  const ordered: CardMention[] = [];
  let at = 0;
  while (left.length > 0) {
    let best = -1;
    let bestAt = Infinity;
    left.forEach((mention, index) => {
      const found = findToken(text, `@${mention.label}`, at);
      if (found >= 0 && found < bestAt) {
        bestAt = found;
        best = index;
      }
    });
    if (best < 0) break;
    const [next] = left.splice(best, 1);
    ordered.push(next);
    at = bestAt + next.label.length + 1;
  }
  return ordered;
}

/**
 * A printing's label as a person reads it: the catalogue's
 * "OP01 · Secret Rare · Alt Art · Secret Rare · altArt" without the
 * parts it says twice (in any case or spacing), three parts at most.
 */
export function shortPrinting(label: string | null | undefined): string | null {
  if (!label) return null;
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const part of label.split(/\s*·\s*/)) {
    const key = part.replace(/\s+/g, "").toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    parts.push(part.trim());
  }
  return parts.slice(0, 3).join(" · ") || null;
}
