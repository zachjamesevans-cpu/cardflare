/**
 * Dressing a showcase card: the rules and the words, shared.
 *
 * The founder (2026-12-02): "making 'showcase' the first tab ... people
 * being able to post the cards they're most proud of will create a lot
 * of flare to their profiles", then "with an easy way to apply the card
 * borders and holos and stuff. should be very intuitive."
 *
 * So a card on your Showcase opens a Dress view: the card big at the
 * top, and under it one row per thing a card can wear - Border, Holo,
 * Animation - plus the Background the whole showcase sits on. A tap
 * wears it there and then; a tap on the one already worn takes it off.
 *
 * Each card keeps its own choice per row in `player_showcase.dress`, and
 * wears nothing else: a row the card has never been given is None, never
 * the profile's own equip. The founder (2026-12-02): "it still is
 * defaulting to showing the hearts on my cards automatically. please
 * fix." So a card starts plain, and "Apply to all cards" writes the
 * picks into every card's own dress, leaving the profile's equips alone.
 *
 * Pure, no imports: twinned byte for byte at mobile/src/showcase-dress.ts,
 * and tests/unit/showcase-dress.test.ts holds the two equal.
 */

/** What one card can wear, in the Dress view's order. */
export const CARD_DRESS_KINDS = ["border", "pattern", "animation"] as const;
export type CardDressKind = (typeof CARD_DRESS_KINDS)[number];

/** The Dress view's rows: the card's three, then the showcase's background. */
export const DRESS_ROWS = ["border", "pattern", "animation", "background"] as const;
export type DressRow = (typeof DRESS_ROWS)[number];

/** A card's own picks. Absent and null are both None. */
export type CardDress = Partial<Record<CardDressKind, string | null>>;

/** The most cards a showcase holds: the server's SHOWCASE_LIMIT. */
export const SHOWCASE_MAX = 9;

/** Reads a stored or sent dress, keeping only what a card can wear. */
export function cleanCardDress(value: unknown): CardDress {
  const out: CardDress = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  const source = value as Record<string, unknown>;
  for (const kind of CARD_DRESS_KINDS) {
    if (!(kind in source)) continue;
    const slug = source[kind];
    if (slug === null) out[kind] = null;
    else if (typeof slug === "string" && /^[a-z0-9-]{1,40}$/.test(slug)) {
      out[kind] = slug;
    }
  }
  return out;
}

/** What a card wears, row by row: its own pick, else nothing. */
export function wornOnCard(
  dress: CardDress | null | undefined,
): Record<CardDressKind, string | null> {
  const own = dress ?? {};
  return {
    border: own.border ?? null,
    pattern: own.pattern ?? null,
    animation: own.animation ?? null,
  };
}

/** A tap on an option: wear it, or take it off when it is already worn. */
export function tapped(current: string | null, slug: string | null): string | null {
  return slug !== null && current === slug ? null : slug;
}

/**
 * One Dress row's options, in the order they are drawn after None: what
 * the shop sells now that you do not own yet, first, each with a lock
 * and its price; then what you own. The founder (2026-12-04), looking
 * for Ice and Lava Cracks: "still cant find either of them. select them
 * in this screen." An unowned option is only offered while it is on
 * the shelf (`shop` set); anything else you do not own stays out.
 */
export function dressRowOptions<T extends { owned: boolean; shop: object | null }>(
  items: readonly T[],
): T[] {
  return [
    ...items.filter((item) => !item.owned && item.shop !== null),
    ...items.filter((item) => item.owned),
  ];
}

/** The words, both platforms. */
export const SHOWCASE_WORDS = {
  tab: "Showcase",
  emptyOwnTitle: "Show off your best cards",
  emptyOwnBody:
    "Pick up to nine cards you are proud of. Everyone who visits sees them.",
  emptyOwnButton: "Add a card",
  emptyTheirs: "Nothing in the showcase yet.",
  /* A card opens as everyone sees it; this small button dresses it. */
  edit: "Edit",
  addCard: "Add a card",
  /* On a card's own view, opened from Add a card's search: the art on
     show goes up, alt arts included. */
  addThis: "Add to showcase",
  already: "That card is already on your showcase.",
  full: "Your showcase is full. Remove one to make room.",
  dressTitle: "Dress",
  rows: {
    border: "Border",
    pattern: "Holo",
    animation: "Animation",
    background: "Background",
  } satisfies Record<DressRow, string>,
  backgroundNote: "Behind your whole showcase.",
  none: "None",
  ownNone: "Nothing here yet. Find more in the shop.",
  applyAll: "Apply to all cards",
  applyAllNote: "Every card wears this border, holo and animation.",
  appliedAll: "Every card updated.",
  failed: "Did not save. Try again.",
  moveEarlier: "Move earlier",
  moveLater: "Move later",
  remove: "Remove from showcase",
  note: "Note",
  notePlaceholder: "How you got it, or why it matters (optional)",
  saveNote: "Save note",
  noteSaved: "Saved!",
  close: "Close",
  previewNote: "Trying it on. Buy it to wear it.",
  cancelPreview: "Cancel",
  locked: "Not yours yet",
} as const;
