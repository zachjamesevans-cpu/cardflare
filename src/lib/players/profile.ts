import "server-only";

import { huntsFor, type Hunt } from "@/lib/players/hunts";
import { organizerStoresFor, type OrganizerStore } from "@/lib/stores/staff";

import { cardArt, type CardPrinting } from "@/lib/cards/schema";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import { everyRow } from "@/lib/supabase/every-row";
import {
  freeSlugFor,
  ownedCosmetics,
  ownsCosmetic,
  tierMayWear,
  wearingNeedsPro,
  type Equipped,
} from "./cosmetics";
import { avatarWearFor } from "./equips";
import { SHOWCASE_NOTE_MAX } from "./showcase-note";
import {
  CARD_DRESS_KINDS,
  cleanCardDress,
  type CardDress,
  type CardDressKind,
} from "./showcase-dress";
import { listBinders, type BinderSummary } from "@/lib/binder/binder";
import { heldFirst } from "@/lib/matching/held-first";
import {
  heldByCard,
  matchFor,
  type HeldByCard,
  type MatchKind,
} from "@/lib/matching/schema";
import { sessionsForPlayers } from "./accounts";
import { listOfferings, openWants } from "./wants";
import { tierAllows } from "@/lib/tiers";
import { wornFrame } from "./worn-frame";
import type { CosmeticArtFile } from "./art-files";
import {
  AVATAR_MAX_BYTES,
  AVATAR_MIME_TYPES,
  AVATAR_SIZE,
  animatedAvatarObjectPath,
  ANIMATED_AVATAR_MAX_BYTES,
  ANIMATED_AVATAR_MAX_FRAMES,
  ANIMATED_AVATAR_MAX_STORED_BYTES,
  ANIMATED_AVATAR_MIME_TYPES,
  avatarObjectPath,
  avatarPathFor,
  avatarSrc,
  looksLikeGif,
  coverObjectPath,
  COVER_HEIGHT,
  COVER_WIDTH,
  objectPathFrom,
} from "./profile-image";
import { isObjectionable } from "@/lib/moderation/objectionable";

/**
 * A player's profile: who they are, what they have earned, what they are
 * proud of.
 *
 * Two shapes deliberately, and the split is the founder's rule about the
 * two numbers made structural. `PublicProfile` is what anybody may see —
 * name, picture, lifetime Embers, showcase. `OwnProfile` adds the
 * spendable balance and nothing else is private. Because the balance
 * lives on a type that is only ever built for the signed-in player, a
 * future page cannot leak it by accident; it would have to ask for the
 * wrong function first.
 */

export interface ShowcaseCard {
  id: string;
  cardId: string;
  printingId: string | null;
  name: string;
  number: string;
  imageUrl: string | null;
  position: number;
  /** This card's own dressing, or null to wear the profile's default. */
  frame: string | null;
  holo: string | null;
  /**
   * The owner's caption: how they got it, why it matters. Null for
   * none. Shown under the card in the large view, on both platforms.
   */
  note: string | null;
  /**
   * This card's own catalogue border, holo and animation, from the
   * Dress view (showcase-dress.ts). A kind that is absent follows the
   * profile's equip; null is a deliberate None.
   */
  dress: CardDress;
}

/** A note's ceiling. A caption on a card, not a post. */
export { SHOWCASE_NOTE_MAX } from "./showcase-note";

export interface PublicProfile {
  playerId: string;
  displayName: string;
  /** The unique one, written `@handle` wherever a person reads it. */
  handle: string;
  /** Ready to put in an `<img>`. Null means the generated initials. */
  avatarUrl: string | null;
  /** The banner behind the picture, ready for an `<img>`. */
  coverUrl: string | null;
  /** The short line under the name, or null. Up to four lines. */
  bio: string | null;
  /** "he/him", or null. Shown beside the handle. */
  pronouns: string | null;
  /** Lifetime. The badge. */
  embersEarned: number;
  /**
   * free, pro, ultra or max. Public because what it unlocks is public:
   * an animated picture is visible to everybody in the room, so the
   * tier behind it is not a secret.
   */
  tier: string;
  equipped: Equipped;
  showcase: ShowcaseCard[];
  /**
   * The named sets of cards they are looking for, newest first.
   *
   * The founder: "I can go to someone's proifle and they can have a
   * section for their flaregroups with cards they already found, and
   * cards they're still looking for." Read here rather than from a
   * second request, because it is drawn on the same screen as
   * everything else in this object and a profile that arrives in two
   * pieces arrives twice.
   */
  hunts: Hunt[];
  /**
   * The stores that named them an organizer: the "TO" chip under the
   * name, one per store, linking to the store's page. Empty for nearly
   * everybody. Public because the badge is the point of it.
   */
  organizerAt: OrganizerStore[];
  /**
   * Every binder the viewer may open, in the owner's order: the
   * highlights row under the header. A visitor sees only public ones.
   */
  binders: BinderSummary[];
  /**
   * Their Flares, newest first, the wants in the viewer's binder ahead
   * of the rest: what the profile shows below the binders, and what the
   * Flares number counts.
   */
  flares: ProfileFlare[];
  joinedAt: string;
}

/** One of a player's Flares, as the profile draws it: a card and which way it points. */
export interface ProfileFlare {
  id: string;
  cardId: string;
  cardName: string;
  cardNumber: string;
  printingLabel: string | null;
  imageUrl: string | null;
  quantity: number;
  direction: "want" | "offering";
  deckLabel: string | null;
  /**
   * Whether the viewer's binder answers this want: the green ring. Null
   * on an offer, on your own profile, and for a viewer with no binder.
   */
  match: MatchKind | null;
}

export interface OwnProfile extends PublicProfile {
  /** Unspent, and never on anybody else's screen. */
  embersBalance: number;
}

/** How many cards a profile shelf holds. Three across, three deep. */
export const SHOWCASE_LIMIT = 9;

async function loadProfile(
  playerId: string,
  /* Who is looking: the owner sees their private hunts, nobody else does. */
  viewerId: string | null,
): Promise<OwnProfile | null> {
  if (!isSupabaseConfigured()) return null;

  const admin = getSupabaseAdmin();

  const { data: player, error } = await admin
    .from("players")
    .select("*")
    .eq("id", playerId)
    .maybeSingle();

  if (error || !player) {
    if (error) console.error("Could not read the profile", error);
    return null;
  }

  /*
   * Four reads that need only the id, asked for together. One after
   * another they were four round trips to the database for every
   * profile opened, which is most of why a profile felt slow to open.
   */
  const [
    hunts,
    avatarUrl,
    showcase,
    organizerAt,
    binders,
    wants,
    offerings,
    viewerHeld,
  ] = await Promise.all([
    huntsFor(playerId, viewerId),
    /*
     * Resolved to a src here rather than at every render point, and
     * VERIFIED against storage — see `verifiedAvatar`. This is the page
     * where a row pointing at a missing object turns into "your picture
     * saved but could not be loaded", which is the worst state the
     * profile has: a message with nothing anybody can do about it.
     */
    /*
     * Verified for the owner only, as the note on verifiedAvatar always
     * said. It ran for every visitor too: a Storage listing on each
     * profile view, to repair a row only its owner can do anything
     * about. A visitor is handed the src, and a picture that fails to
     * load falls back to initials in the browser, as it does in a room.
     */
    viewerId === playerId
      ? verifiedAvatar(playerId, avatarPathFor(player))
      : avatarSrc(avatarPathFor(player)),
    listShowcase(playerId),
    organizerStoresFor(playerId),
    listBinders(playerId, viewerId),
    /* Still looking for, found ones out: the same list a room is
       handed on join (openWants), so the two cannot disagree. */
    openWants(playerId),
    listOfferings(playerId),
    heldByViewer(viewerId, playerId),
  ]);

  /* Whether the viewer's binder answers one of their wants. */
  const matchOf = (row: { cardId: string; printingId: string | null }) =>
    viewerHeld ? matchFor(row, viewerHeld) : null;

  /*
   * What the player is still looking for, not what they already found -
   * ticked off in a hunt or on a Flare. See `doneWantKeys`. The ones in
   * the viewer's binder first (the founder, 2026-10-09: "those cards
   * should show all the way to the left if that user has the card"),
   * then what they are offering. Only the wants move, and only past each
   * other: an offer is not a card anybody holds for them.
   */
  const open = heldFirst(wants, (row) => matchOf(row) !== null);

  const flares: ProfileFlare[] = [...open, ...offerings].map((row) => ({
    id: row.id,
    cardId: row.cardId,
    cardName: row.cardName,
    cardNumber: row.cardNumber,
    printingLabel: row.printingLabel,
    imageUrl: row.imageUrl,
    quantity: row.quantity,
    direction: row.direction ?? "want",
    deckLabel: row.deckLabel,
    match: (row.direction ?? "want") === "want" ? matchOf(row) : null,
  }));

  const dresses = tierAllows(player.tier, "cosmetics");

  return {
    playerId: player.id,
    displayName: player.display_name,
    handle: player.handle,
    /* Read here so both the owner's profile and the public one carry
       them, rather than each caller remembering to ask. */
    hunts,
    avatarUrl,
    coverUrl: avatarSrc(player.cover_image),
    bio: player.bio ?? null,
    pronouns: player.pronouns ?? null,
    /* The badge: lifetime minus anything a dispute took back. The old
       column stands in until the migration lands. */
    embersEarned: player.embers_badge ?? player.embers_earned,
    embersBalance: player.embers_balance,
    tier: player.tier,
    /*
     * Worn only while the tier wears. Wearing is Pro (see setEquip and
     * wearingNeedsPro), and a free or lapsed player's old picks stay in
     * the columns underneath - so the read is where they come off, the
     * same way getEquips takes a lapsed Pro's ring off. A null slot is
     * the free item, which every tier may show.
     */
    equipped: dresses
      ? {
          avatarFrame: player.equipped_avatar_frame,
          frame: player.equipped_frame,
          holo: player.equipped_holo,
          effect: player.equipped_effect,
        }
      : { avatarFrame: null, frame: null, holo: null, effect: null },
    showcase: dresses
      ? showcase
      : showcase.map((entry) => ({ ...entry, frame: null, holo: null })),
    organizerAt,
    binders,
    flares,
    joinedAt: player.created_at,
  };
}

/**
 * The viewer's binder, shaped for matching, when they are looking at
 * somebody else. The binder the Feed and a post match against: the
 * account's room session's cards, read as the two columns matching
 * needs and nothing else.
 */
async function heldByViewer(
  viewerId: string | null,
  playerId: string,
): Promise<HeldByCard | null> {
  if (!viewerId || viewerId === playerId) return null;

  const sessionIds = [...(await sessionsForPlayers([viewerId])).keys()];
  if (sessionIds.length === 0) return null;

  /* Paged: a Have list can pass the thousand rows one read answers. */
  const { data, error } = await everyRow(() =>
    getSupabaseAdmin()
      .from("player_cards")
      .select("card_id, printing_id")
      .in("player_session_id", sessionIds),
  );

  if (error) {
    console.error("Could not read the viewer's binder for a profile", error);
    return null;
  }

  return heldByCard(
    data.map((row) => ({ cardId: row.card_id, printingId: row.printing_id })),
  );
}

/** The signed-in player's own profile, balance included. */
export async function ownProfile(playerId: string): Promise<OwnProfile | null> {
  return loadProfile(playerId, playerId);
}

/**
 * The avatar src, only if the object actually exists.
 *
 * A row can point at nothing: earlier rounds of this feature deleted
 * objects on some failure paths while the row kept its value, and a
 * stale row is a picture that "tries to load for a second" and then
 * falls back — the founder's exact report, twice. Rather than trusting
 * the column, this asks storage whether the object is there, and when it
 * is not it CLEARS the row: the profile then honestly shows initials
 * and a fresh upload starts clean, instead of a warning nobody can act
 * on rendering forever.
 *
 * One `list` call scoped to the player's own folder, on the own-profile
 * read only. Room rosters skip it — dozens of rows per render, and a
 * broken image there already falls back to initials silently.
 */
async function verifiedAvatar(
  playerId: string,
  stored: string | null,
): Promise<string | null> {
  if (!stored) return null;

  const path = objectPathFrom(stored);
  if (!path) return null;

  const slash = path.lastIndexOf("/");
  const folder = slash === -1 ? "" : path.slice(0, slash);
  const filename = slash === -1 ? path : path.slice(slash + 1);

  const { data, error } = await getSupabaseAdmin()
    .storage.from("avatars")
    .list(folder, { search: filename });

  if (error) {
    /*
     * Cannot tell, so do not judge: return the src and let the client's
     * own fallback handle a failure. Clearing a good row over a storage
     * blip would delete somebody's picture for nothing.
     */
    console.error("Could not verify the profile picture exists", error);
    return avatarSrc(stored);
  }

  const exists = (data ?? []).some((object) => object.name === filename);
  if (exists) return avatarSrc(stored);

  console.error(
    `Avatar row for player ${playerId} points at a missing object (${path}); clearing it.`,
  );

  await getSupabaseAdmin()
    .from("players")
    .update({ avatar_url: null })
    .eq("id", playerId);

  return null;
}

/**
 * A player's name and nothing else: what a page's title needs.
 *
 * The public profile page read the whole profile twice, once for the
 * browser tab's title and once for the page, about a dozen reads to
 * learn a name the second pass was about to read anyway.
 */
export async function profileName(playerId: string): Promise<string | null> {
  if (!isSupabaseConfigured()) return null;

  const { data, error } = await getSupabaseAdmin()
    .from("players")
    .select("display_name")
    .eq("id", playerId)
    .maybeSingle();

  if (error) console.error("Could not read the player's name", error);
  return data?.display_name ?? null;
}

/**
 * Somebody else's profile.
 *
 * The balance is stripped here rather than left off the query, so
 * forgetting to strip it is impossible: the return type has no field to
 * put it in.
 */
export async function publicProfile(
  playerId: string,
  /* Who is looking, for the binder: whether it opens, and "N on your hunts". */
  viewerId: string | null = null,
): Promise<PublicProfile | null> {
  const full = await loadProfile(playerId, viewerId);
  if (!full) return null;

  /*
   * Destructured out by name rather than deleted or omitted from the
   * query, so the balance's absence is a property of the object that
   * leaves this function rather than something a caller has to remember.
   */
  const { embersBalance, ...rest } = full;
  void embersBalance;
  return rest;
}

/**
 * What a room needs to know about a player, beside their name.
 *
 * One map for both facts because they come from the same row and are
 * shown in the same place — a picture and a badge next to a name. Two
 * separate lookups would be two chances for a roster to show one and not
 * the other.
 *
 * Lifetime Embers only. There is deliberately no balance here: this
 * feeds the most public surface in the product, and the type it returns
 * has nowhere to put one.
 */
export interface RoomIdentity {
  embersEarned: number;
  avatarUrl: string | null;
  /**
   * The frame slug they are wearing, already resolved through the
   * catalogue so a null column reads as the free default rather than
   * making every renderer know the free-is-implicit rule.
   */
  frame: string | null;
  /**
   * The catalogue ring, when one is worn. Rides beside the frame so a
   * room shows the same picture the profile does - PlayerAvatar wears
   * the ring over the frame when both are set.
   */
  ring: string | null;
  /** The avatar effect floating around the picture, mixable with any ring. */
  aura: string | null;
  /** The dropped-in files behind those two, when they are Rive ones. */
  ringArt: CosmeticArtFile | null;
  auraArt: CosmeticArtFile | null;
}

export async function roomIdentitiesFor(
  playerIds: string[],
): Promise<Map<string, RoomIdentity>> {
  const identities = new Map<string, RoomIdentity>();
  if (!isSupabaseConfigured() || playerIds.length === 0) return identities;

  const [{ data, error }, wear] = await Promise.all([
    getSupabaseAdmin()
      .from("players")
      .select(
        "id, embers_earned, embers_badge, avatar_url, avatar_animated, tier, equipped_avatar_frame",
      )
      .in("id", [...new Set(playerIds)]),
    avatarWearFor(playerIds),
  ]);

  if (error) {
    console.error("Could not read player identities for a room", error);
    return identities;
  }

  /*
   * The free frame, looked up once for the whole room rather than per
   * person. A null slot means "the free one", and resolving it here
   * keeps that rule in the same file as the rest of it. This is the
   * AVATAR frame slot: rooms only ever draw the ring around a person,
   * and the founder split that choice from the card borders.
   */
  const freeFrame = await freeSlugFor("frame");

  for (const row of data ?? []) {
    identities.set(row.id, {
      embersEarned: row.embers_badge ?? row.embers_earned,
      avatarUrl: avatarSrc(avatarPathFor(row)),
      frame: wornFrame(row) ?? freeFrame,
      ring: wear.get(row.id)?.ring ?? null,
      aura: wear.get(row.id)?.aura ?? null,
      ringArt: wear.get(row.id)?.ringArt ?? null,
      auraArt: wear.get(row.id)?.auraArt ?? null,
    });
  }

  return identities;
}

/* -------------------------------------------------------------------- */
/* The showcase                                                          */
/* -------------------------------------------------------------------- */

/**
 * The cards on a player's shelf.
 *
 * Card names and art resolved in a second query, the same reason as
 * everywhere else in this codebase: the hand-written schema mirror
 * carries no relationship metadata, so PostgREST embeds are unavailable.
 */
export async function listShowcase(playerId: string): Promise<ShowcaseCard[]> {
  if (!isSupabaseConfigured()) return [];

  const admin = getSupabaseAdmin();

  const read = (columns: string) =>
    admin
      .from("player_showcase")
      .select(columns)
      .eq("player_id", playerId)
      .order("position")
      .limit(SHOWCASE_LIMIT);

  type ShelfRow = {
    id: string;
    card_id: string;
    printing_id: string | null;
    position: number;
    frame_slug: string | null;
    holo_slug: string | null;
    note: string | null;
    dress?: unknown;
  };

  let { data, error } = await read(
    "id, card_id, printing_id, position, frame_slug, holo_slug, note, dress",
  );
  /*
   * The `dress` column arrives with 20261204090000_showcase_dress.sql.
   * Until that has run, a read naming it fails: ask again without it,
   * so the shelf still draws (every card on the profile's own dressing)
   * rather than going blank.
   */
  if (error) {
    ({ data, error } = await read(
      "id, card_id, printing_id, position, frame_slug, holo_slug, note",
    ));
  }

  if (error) {
    console.error("Could not read the showcase", error);
    return [];
  }

  const rows = (data ?? []) as unknown as ShelfRow[];
  if (rows.length === 0) return [];

  /* Every printing of each card, not only the named ones: a shelf card on
     a printing with no scan borrows a sibling's art instead of drawing as
     a black tile (the founder found two on one profile). See `cardArt`. */
  const cardIds = [...new Set(rows.map((row) => row.card_id))];
  const [cards, printings] = await Promise.all([
    admin
      .from("cards")
      .select("id, exact_name, canonical_card_number")
      .in("id", cardIds),
    admin
      .from("card_printings")
      .select(
        "id, card_id, set_code, set_name, printing_label, variant_type, rarity, printing_name, is_promo, image_url",
      )
      .in("card_id", cardIds),
  ]);

  if (cards.error || printings.error) {
    console.error("Could not resolve the showcase", cards.error ?? printings.error);
    return [];
  }

  const cardsById = new Map((cards.data ?? []).map((row) => [row.id, row]));
  const artById = new Map<string, string | null>();
  const byCard = new Map<string, CardPrinting[]>();
  for (const row of printings.data ?? []) {
    artById.set(row.id, row.image_url);
    const list = byCard.get(row.card_id) ?? [];
    list.push({
      id: row.id,
      setCode: row.set_code,
      setName: row.set_name,
      printingLabel: row.printing_label,
      variantType: row.variant_type,
      rarity: row.rarity,
      printingName: row.printing_name,
      isPromo: row.is_promo,
      imageUrl: row.image_url,
    });
    byCard.set(row.card_id, list);
  }

  return rows.map((row) => {
    const card = cardsById.get(row.card_id);
    return {
      id: row.id,
      cardId: row.card_id,
      printingId: row.printing_id,
      name: card?.exact_name ?? "Unknown card",
      number: card?.canonical_card_number ?? "",
      /* Raw as stored; `isRenderableImageUrl` is the gate, at render. */
      imageUrl: cardArt(
        row.printing_id ? artById.get(row.printing_id) : null,
        byCard.get(row.card_id) ?? [],
        card?.exact_name ?? "",
      ),
      position: row.position,
      frame: row.frame_slug,
      holo: row.holo_slug,
      note: row.note ?? null,
      dress: cleanCardDress(row.dress),
    };
  });
}

/**
 * The note on one showcase card.
 *
 * Trimmed, capped at SHOWCASE_NOTE_MAX, and stored as null when there is
 * nothing left, so "no note" is one value however it was typed. Scoped
 * to the owner in the WHERE clause like every other showcase write.
 */
export async function setShowcaseNote(
  playerId: string,
  entryId: string,
  note: string | null,
): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;

  const trimmed = (note ?? "").trim().slice(0, SHOWCASE_NOTE_MAX);

  const { error } = await getSupabaseAdmin()
    .from("player_showcase")
    .update({ note: trimmed.length > 0 ? trimmed : null })
    .eq("id", entryId)
    .eq("player_id", playerId);

  if (error) {
    console.error("Could not save the showcase note", error);
    return false;
  }

  return true;
}

export type ShowcaseOutcome =
  /* The new row's id, so a card already drawn ahead of the write
     (showcase-pending.ts) can take it without reading the page again. */
  | { ok: true; id: string }
  | { ok: false; reason: "full" | "duplicate" | "unavailable" };

/**
 * Puts a card on the shelf.
 *
 * The shelf is capped at nine, and the cap is checked here rather than
 * in the database because "you have room for nine" is a sentence and a
 * check constraint is not. A tenth is refused rather than silently
 * pushing the first one off: nothing a player put there should vanish
 * because of something they did somewhere else.
 */
/**
 * A slug this player may actually wear: in the catalogue, the right
 * kind, and owned (bought, free, or granted). Anything else resolves to
 * null — the card falls back to the profile default rather than the
 * write failing, and a crafted POST cannot dress a card in something
 * unbought.
 */
async function wearableOrNull(
  playerId: string,
  slug: string | null,
  kind: "frame" | "holo",
): Promise<string | null> {
  if (!slug) return null;

  const { data: item } = await getSupabaseAdmin()
    .from("cosmetics")
    .select("slug, kind, cost_embers, status")
    .eq("slug", slug)
    .maybeSingle();

  if (!item || item.kind !== kind) return null;
  if (!ownsCosmetic(item, await ownedCosmetics(playerId))) return null;
  /* Dressing a showcase card is wearing, and wearing is Pro. */
  if (wearingNeedsPro(item) && !(await tierMayWear(playerId))) return null;
  return slug;
}

export async function addToShowcase(
  playerId: string,
  cardId: string,
  printingId: string | null,
  /** The dressing chosen at add time, before the card ever shows. */
  dressing?: { frame: string | null; holo: string | null },
): Promise<ShowcaseOutcome> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };

  const admin = getSupabaseAdmin();

  const { count, error: countError } = await admin
    .from("player_showcase")
    .select("id", { count: "exact", head: true })
    .eq("player_id", playerId);

  if (countError) {
    console.error("Could not count the showcase", countError);
    return { ok: false, reason: "unavailable" };
  }

  if ((count ?? 0) >= SHOWCASE_LIMIT) return { ok: false, reason: "full" };

  const [frame, holo] = await Promise.all([
    wearableOrNull(playerId, dressing?.frame ?? null, "frame"),
    wearableOrNull(playerId, dressing?.holo ?? null, "holo"),
  ]);

  const { data: row, error } = await admin
    .from("player_showcase")
    .insert({
      player_id: playerId,
      card_id: cardId,
      printing_id: printingId,
      position: count ?? 0,
      frame_slug: frame,
      holo_slug: holo,
    })
    .select("id")
    .single();

  if (error || !row) {
    // The unique index means it is already up there, which is not a failure.
    if (error?.code === "23505") return { ok: false, reason: "duplicate" };
    console.error("Could not add to the showcase", error);
    return { ok: false, reason: "unavailable" };
  }

  return { ok: true, id: row.id };
}

/**
 * Dresses one showcase card: its own frame and holo, explicitly.
 *
 * Scoped to the owner in the WHERE clause, so an entry id fished out of
 * someone else's page updates nothing. Both slots are written every
 * time — the editor always knows the full pair it is showing, and a
 * partial write is how two surfaces end up disagreeing about one card.
 */
export async function dressShowcaseCard(
  playerId: string,
  entryId: string,
  frame: string | null,
  holo: string | null,
): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;

  const [wearableFrame, wearableHolo] = await Promise.all([
    wearableOrNull(playerId, frame, "frame"),
    wearableOrNull(playerId, holo, "holo"),
  ]);

  const { error } = await getSupabaseAdmin()
    .from("player_showcase")
    .update({ frame_slug: wearableFrame, holo_slug: wearableHolo })
    .eq("id", entryId)
    .eq("player_id", playerId);

  if (error) {
    console.error("Could not dress the showcase card", error);
    return false;
  }

  return true;
}

/**
 * The "Apply to all" button: this dressing becomes the profile default,
 * and every card's own override is cleared so all of them inherit it.
 *
 * Clearing the overrides rather than stamping the slugs onto every row
 * is the difference between "make them all match now" and "freeze them
 * all forever": after this, changing the default in the store changes
 * the whole shelf again, which is what a default is for.
 */
export async function dressAllShowcase(
  playerId: string,
  frame: string | null,
  holo: string | null,
): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;

  const admin = getSupabaseAdmin();

  const [wearableFrame, wearableHolo] = await Promise.all([
    wearableOrNull(playerId, frame, "frame"),
    wearableOrNull(playerId, holo, "holo"),
  ]);

  const [defaults, overrides] = await Promise.all([
    admin
      .from("players")
      .update({ equipped_frame: wearableFrame, equipped_holo: wearableHolo })
      .eq("id", playerId),
    admin
      .from("player_showcase")
      .update({ frame_slug: null, holo_slug: null })
      .eq("player_id", playerId),
  ]);

  if (defaults.error || overrides.error) {
    console.error(
      "Could not apply the dressing to all cards",
      defaults.error ?? overrides.error,
    );
    return false;
  }

  return true;
}

/** Takes a card off the shelf. Scoped to the owner, so it cannot clear another's. */
export async function removeFromShowcase(
  playerId: string,
  entryId: string,
): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;

  const { error } = await getSupabaseAdmin()
    .from("player_showcase")
    .delete()
    .eq("id", entryId)
    .eq("player_id", playerId);

  if (error) {
    console.error("Could not remove from the showcase", error);
    return false;
  }

  return true;
}

/**
 * One row of the Dress view, on one card: wear this border, holo or
 * animation, or (slug null) none at all.
 *
 * A slug must be in the catalogue, of that kind, owned, and wearable on
 * this tier - the same test `setEquip` puts a profile equip through - or
 * the write is refused rather than quietly dressing the card in
 * something unbought. Taking a thing off is always allowed.
 */
export async function dressShowcaseKind(
  playerId: string,
  entryId: string,
  kind: CardDressKind,
  slug: string | null,
): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  if (!(CARD_DRESS_KINDS as readonly string[]).includes(kind)) return false;

  const admin = getSupabaseAdmin();

  if (slug !== null) {
    const { data: item } = await admin
      .from("cosmetics")
      .select("slug, kind, cost_embers, status")
      .eq("slug", slug)
      .eq("kind", kind)
      .maybeSingle();
    if (!item) return false;
    if (!ownsCosmetic(item, await ownedCosmetics(playerId))) return false;
    if (wearingNeedsPro(item) && !(await tierMayWear(playerId))) return false;
  }

  const { data: row, error: readError } = await admin
    .from("player_showcase")
    .select("dress")
    .eq("id", entryId)
    .eq("player_id", playerId)
    .maybeSingle();
  if (readError || !row) {
    if (readError) console.error("Could not read the card's dress", readError);
    return false;
  }

  const dress = { ...cleanCardDress(row.dress), [kind]: slug };
  const { error } = await admin
    .from("player_showcase")
    .update({ dress })
    .eq("id", entryId)
    .eq("player_id", playerId);

  if (error) {
    console.error("Could not dress the showcase card", error);
    return false;
  }
  return true;
}

/**
 * Apply to all cards: these border, holo and animation picks are
 * written into every showcase card's own `dress`. The profile's own
 * equips are not touched - a showcase card wears only what it was
 * given (showcase-dress.ts wornOnCard), so a card added later starts
 * plain. The founder (2026-12-02): "it still is defaulting to showing
 * the hearts on my cards automatically."
 *
 * Every slug goes through the same test as one row on one card: in the
 * catalogue, of that kind, owned, and wearable on this tier.
 */
export async function dressWholeShowcase(
  playerId: string,
  look: Record<CardDressKind, string | null>,
): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;

  const admin = getSupabaseAdmin();
  const owned = await ownedCosmetics(playerId);
  const dress: Record<CardDressKind, string | null> = {
    border: null,
    pattern: null,
    animation: null,
  };
  for (const kind of CARD_DRESS_KINDS) {
    const slug = look[kind] ?? null;
    if (slug !== null) {
      const { data: item } = await admin
        .from("cosmetics")
        .select("slug, kind, cost_embers, status")
        .eq("slug", slug)
        .eq("kind", kind)
        .maybeSingle();
      if (!item) return false;
      if (!ownsCosmetic(item, owned)) return false;
      if (wearingNeedsPro(item) && !(await tierMayWear(playerId))) return false;
    }
    dress[kind] = slug;
  }

  const { error } = await admin
    .from("player_showcase")
    .update({ dress })
    .eq("player_id", playerId);

  if (error) {
    console.error("Could not dress every showcase card", error);
    return false;
  }
  return true;
}

/**
 * Moves a card one place earlier (-1) or later (+1) on the showcase.
 *
 * The whole shelf is renumbered 0..n-1 in its new order, so positions
 * that were ever equal or gapped settle too. Nine rows at most.
 */
export async function moveShowcaseCard(
  playerId: string,
  entryId: string,
  step: -1 | 1,
): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;

  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from("player_showcase")
    .select("id, position, created_at")
    .eq("player_id", playerId)
    .order("position")
    .order("created_at");
  if (error || !data) {
    if (error) console.error("Could not read the showcase order", error);
    return false;
  }

  const order = data.map((row) => row.id);
  const from = order.indexOf(entryId);
  const to = from + step;
  if (from < 0) return false;
  if (to < 0 || to >= order.length) return true;
  [order[from], order[to]] = [order[to], order[from]];

  const writes = await Promise.all(
    order.map((id, position) =>
      admin
        .from("player_showcase")
        .update({ position })
        .eq("id", id)
        .eq("player_id", playerId),
    ),
  );
  const failed = writes.find((write) => write.error);
  if (failed?.error) {
    console.error("Could not move the showcase card", failed.error);
    return false;
  }
  return true;
}

/* -------------------------------------------------------------------- */
/* The picture                                                           */
/* -------------------------------------------------------------------- */

export type AvatarOutcome =
  | { ok: true; path: string }
  | { ok: false; reason: "too-big" | "wrong-type" | "unreadable" | "unavailable" };

/**
 * Stores a profile picture.
 *
 * Re-encoded rather than stored as sent, and that is the whole security
 * position of this function. The bucket is public by design — an avatar
 * is shown to a room full of strangers — so anything that lands in it is
 * served to anyone with the URL. Decoding to raw pixels and writing a
 * fresh WebP means the bytes served are ones this server produced:
 * whatever was hiding in the original file's metadata, trailing data or
 * mislabelled container does not survive the round trip.
 *
 * `avatar.ts` next door still generates the initials-and-colour mark,
 * and still does when there is no picture. Its doc comment used to say
 * uploads were deliberately out of scope; the founder has since asked
 * for them, so that note has been corrected rather than left to mislead.
 */
/**
 * sharp, fetched at the moment something actually needs to encode.
 *
 * NOT a top-level import, and that is the whole point. This module is
 * `ownProfile`, `publicProfile` and everything that reads a player, so
 * every player page, every store page and the sign-in flow import it.
 * A top-level `import sharp from "sharp"` made all of those depend on a
 * NATIVE BINARY at module-evaluation time - and when that binary was
 * missing on the host, the failure was not "you cannot upload a
 * picture", it was every one of those pages answering "This page
 * couldn't load". A whole site down because reading a name needed an
 * image encoder to be present.
 *
 * The three functions below are the only ones that encode, they are all
 * uploads, and they are the only places that should ever be able to
 * fail for want of libvips.
 *
 * Not memoised: the runtime caches a dynamic import already, and
 * caching the PROMISE would cache a rejection too - one bad load at
 * boot and encoding would stay broken until the instance recycled.
 */
type SharpFactory = (typeof import("sharp"))["default"];

export async function loadSharp(): Promise<SharpFactory> {
  try {
    return (await import("sharp")).default;
  } catch (cause) {
    throw new Error(
      "Image encoding is unavailable: the sharp native module failed to load.",
      { cause },
    );
  }
}

export async function setAvatar(
  playerId: string,
  file: { arrayBuffer(): Promise<ArrayBuffer>; size: number; type: string },
): Promise<AvatarOutcome> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };

  if (file.size > AVATAR_MAX_BYTES) return { ok: false, reason: "too-big" };
  if (!(AVATAR_MIME_TYPES as readonly string[]).includes(file.type)) {
    return { ok: false, reason: "wrong-type" };
  }

  const sharp = await loadSharp();

  let encoded: Buffer;
  try {
    /*
     * `failOn: "error"` rather than sharp's default, so a truncated or
     * malformed image is refused instead of half-decoded. The centre
     * crop is what makes every avatar the same shape regardless of what
     * came out of a camera roll.
     */
    encoded = await sharp(Buffer.from(await file.arrayBuffer()), { failOn: "error" })
      .rotate()
      .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: "cover", position: "centre" })
      /*
       * JPEG, not WebP, and it is load-bearing: WebP was the one
       * constant across every failed render of this feature. See the
       * note on AVATAR_FORMAT.
       */
      .jpeg({ quality: 82 })
      .toBuffer();
  } catch (error) {
    console.error("Could not decode the uploaded picture", error);
    return { ok: false, reason: "unreadable" };
  }

  const admin = getSupabaseAdmin();
  const path = avatarObjectPath(playerId);

  /*
   * Uploaded as a Blob, never as a bare Buffer, and this line is the
   * whole bug that took six rounds to corner. The system check finally
   * decoded what the bucket actually held: bytes beginning
   * efbfbd-efbfbd-efbfbd — the UTF-8 replacement character, repeated.
   * That is the fingerprint of binary data coerced through a text
   * string: somewhere in the deployed runtime's fetch, a Buffer body
   * was read as UTF-8 and every non-text byte became "\\uFFFD", leaving
   * a plausibly-sized, correctly-labelled object that no browser could
   * ever decode. A Blob carries its binary nature in its type; nothing
   * in any fetch implementation coerces one through text.
   *
   * The readback below stays even so. If any runtime ever mangles a
   * Blob too, the write refuses instead of recording garbage.
   */
  const { error: uploadError } = await admin.storage
    .from("avatars")
    .upload(path, new Blob([new Uint8Array(encoded)], { type: "image/jpeg" }), {
      contentType: "image/jpeg",
      upsert: true,
    });

  if (uploadError) {
    console.error("Could not store the profile picture", uploadError);
    return { ok: false, reason: "unavailable" };
  }

  /*
   * Read back and byte-compare before recording anything.
   *
   * This write went five rounds looking healthy while the founder's
   * phone showed initials, because every check compared labels and
   * sizes and nothing ever proved the bucket holds the bytes sharp
   * produced. Now the write proves itself: download what just landed
   * and compare it to what was sent. A mismatch deletes the object and
   * refuses loudly, instead of recording a row that renders as a broken
   * circle on somebody's phone.
   */
  const { data: readBack, error: verifyError } = await admin.storage
    .from("avatars")
    .download(path);

  const landed = readBack ? Buffer.from(await readBack.arrayBuffer()) : null;

  if (verifyError || !landed || !landed.equals(encoded)) {
    console.error(
      `Avatar readback mismatch for ${path}: sent ${encoded.length} bytes, ` +
        `read ${landed?.length ?? "none"} back${verifyError ? ` (${verifyError.message})` : ""}.`,
    );
    await admin.storage.from("avatars").remove([path]);
    return { ok: false, reason: "unavailable" };
  }

  /*
   * The object PATH is what gets stored, not a public URL.
   *
   * The previous cut stored `getPublicUrl(path)` and pointed an `<img>`
   * at the storage host. That is what the founder saw fail: the server
   * could fetch the URL and their phone could not. Storing a path and
   * serving through `/api/avatars/...` means the browser only ever talks
   * to cardflare, and it takes "is the bucket public" out of the
   * equation entirely — this row is now correct either way.
   */
  const { data: previous, error: readError } = await admin
    .from("players")
    .select("avatar_url")
    .eq("id", playerId)
    .maybeSingle();

  if (readError) console.error("Could not read the previous picture", readError);

  const { error } = await admin
    .from("players")
    .update({ avatar_url: path })
    .eq("id", playerId);

  if (error) {
    console.error("Could not record the profile picture", error);
    return { ok: false, reason: "unavailable" };
  }

  /*
   * The old object is deleted after the new one is recorded, never
   * before. Losing the delete leaves an orphan nobody can reach; losing
   * the upload after a delete leaves a player with no picture at all.
   */
  await deleteAvatarObject(previous?.avatar_url ?? null);

  return { ok: true, path };
}

export type AnimatedAvatarOutcome =
  | { ok: true; path: string; frames: number }
  | {
      ok: false;
      reason: "too-big" | "wrong-type" | "unreadable" | "not-pro" | "unavailable";
    };

/**
 * Stores an animated profile picture: the Pro feature.
 *
 * The founder: "make your avatar a GIF file, that will be viewable in
 * the room and the profile. this will be a pro and up only feature."
 *
 * Re-encoded rather than stored as sent, the same position `setAvatar`
 * takes and for the same reason: the bucket is public, so nothing a
 * player uploads may be served back byte for byte. Decoding and
 * re-encoding through sharp is what turns "somebody's file" into "our
 * file", and it is also what enforces the shape - squared to the same
 * 512, capped at 60 frames by only decoding that many pages, so a long
 * loop is politely shortened instead of refused.
 *
 * TWO objects are written every time. The GIF is the animation; a
 * still JPEG poster goes to the ordinary avatar path beside it. That
 * still is not a nicety: it is what a player sees the moment their
 * tier drops below Pro, what any client that will not animate falls
 * back to, and the reason a picture never simply vanishes when a
 * subscription lapses.
 *
 * The tier is checked HERE and not only at the action, because this is
 * the function that can write the column.
 */
export async function setAnimatedAvatar(
  playerId: string,
  file: { arrayBuffer(): Promise<ArrayBuffer>; size: number; type: string },
): Promise<AnimatedAvatarOutcome> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };

  if (file.size > ANIMATED_AVATAR_MAX_BYTES) return { ok: false, reason: "too-big" };
  if (!(ANIMATED_AVATAR_MIME_TYPES as readonly string[]).includes(file.type)) {
    return { ok: false, reason: "wrong-type" };
  }

  const admin = getSupabaseAdmin();

  const { data: player } = await admin
    .from("players")
    .select("tier, avatar_url, avatar_animated")
    .eq("id", playerId)
    .maybeSingle();

  if (!player) return { ok: false, reason: "unavailable" };
  if (!tierAllows(player.tier, "animatedAvatar")) {
    return { ok: false, reason: "not-pro" };
  }

  const sent = new Uint8Array(await file.arrayBuffer());

  /* The bytes decide, not the browser's guess at an extension. */
  if (!looksLikeGif(sent)) return { ok: false, reason: "wrong-type" };

  const sharp = await loadSharp();

  let animation: Buffer;
  let still: Buffer;
  let frames: number;

  try {
    const source = Buffer.from(sent);

    /*
     * How many frames there actually ARE, before asking for any.
     *
     * This line is the whole bug the founder hit. `pages` was set to
     * the cap outright, and libvips does not treat that as "at most":
     * asking a four-frame GIF for sixty throws "bad page number",
     * which this function reported as "that file could not be read as
     * a GIF". Every GIF shorter than the cap - which is very nearly
     * every GIF - was refused for being the wrong length, with a
     * message blaming the file.
     */
    const probe = await sharp(source, {
      animated: true,
      failOn: "truncated",
    }).metadata();

    /*
     * Squeezed until it fits, rather than refused for being big.
     *
     * A 500px GIF off the internet becomes a much heavier file once
     * every frame is scaled to 512 square, and "that GIF is too heavy"
     * is a useless thing to tell somebody holding a GIF that plays
     * perfectly well everywhere else. So each rung gives up a little
     * of something - size, then frames, then palette - and the first
     * one under target is what gets stored.
     *
     * Ordered so the cheapest sacrifice comes first: nobody looking at
     * a 40px roster avatar can tell 512 from 384, and dropping frames
     * changes the animation itself, so that comes later.
     */
    const rungs: { size: number; frames: number; colours: number }[] = [
      { size: AVATAR_SIZE, frames: ANIMATED_AVATAR_MAX_FRAMES, colours: 256 },
      { size: 384, frames: ANIMATED_AVATAR_MAX_FRAMES, colours: 256 },
      { size: 320, frames: 40, colours: 192 },
      { size: 256, frames: 30, colours: 128 },
      { size: 192, frames: 24, colours: 96 },
    ];

    let encoded: Buffer | null = null;

    for (const rung of rungs) {
      const attempt = await sharp(source, {
        animated: true,
        pages: Math.min(probe.pages ?? 1, rung.frames),
        failOn: "truncated",
      })
        .resize(rung.size, rung.size, { fit: "cover", position: "centre" })
        .gif({ colours: rung.colours })
        .toBuffer();

      if (attempt.length <= ANIMATED_AVATAR_MAX_STORED_BYTES) {
        encoded = attempt;
        break;
      }
    }

    if (!encoded) return { ok: false, reason: "too-big" };
    animation = encoded;

    frames = (await sharp(animation, { animated: true }).metadata()).pages ?? 1;

    /* The poster: frame one, on the same forgiving terms. */
    still = await sharp(source, { failOn: "truncated" })
      .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: "cover", position: "centre" })
      .jpeg({ quality: 82 })
      .toBuffer();
  } catch (error) {
    console.error("Could not decode the uploaded animation", error);
    return { ok: false, reason: "unreadable" };
  }

  const gifPath = animatedAvatarObjectPath(playerId);
  const stillPath = avatarObjectPath(playerId);

  const wroteGif = await putAvatarObject(gifPath, animation, "image/gif");
  if (!wroteGif) return { ok: false, reason: "unavailable" };

  const wroteStill = await putAvatarObject(stillPath, still, "image/jpeg");
  if (!wroteStill) {
    await admin.storage.from("avatars").remove([gifPath]);
    return { ok: false, reason: "unavailable" };
  }

  const { error } = await admin
    .from("players")
    .update({ avatar_url: stillPath, avatar_animated: gifPath })
    .eq("id", playerId);

  if (error) {
    console.error("Could not record the animated picture", error);
    await admin.storage.from("avatars").remove([gifPath, stillPath]);
    return { ok: false, reason: "unavailable" };
  }

  /* Old objects go only once the new pair is recorded. */
  await deleteAvatarObject(player.avatar_url ?? null);
  await deleteAvatarObject(player.avatar_animated ?? null);

  return { ok: true, path: gifPath, frames };
}

/**
 * Writes one avatar object and proves the bytes landed.
 *
 * The Blob, the readback and the byte compare are all here rather than
 * repeated: that trio is the hard-won shape of `setAvatar`'s upload -
 * a Buffer body once got coerced through UTF-8 in the deployed runtime
 * and left a correctly-sized object no browser could decode - and an
 * animation written any other way would reproduce the same bug.
 */
export async function putAvatarObject(
  path: string,
  bytes: Buffer,
  contentType: string,
): Promise<boolean> {
  const admin = getSupabaseAdmin();

  const { error: uploadError } = await admin.storage
    .from("avatars")
    .upload(path, new Blob([new Uint8Array(bytes)], { type: contentType }), {
      contentType,
      upsert: true,
    });

  if (uploadError) {
    console.error(`Could not store ${path}`, uploadError);
    return false;
  }

  const { data: readBack, error: verifyError } = await admin.storage
    .from("avatars")
    .download(path);

  const landed = readBack ? Buffer.from(await readBack.arrayBuffer()) : null;

  if (verifyError || !landed || !landed.equals(bytes)) {
    console.error(
      `Avatar readback mismatch for ${path}: sent ${bytes.length} bytes, ` +
        `read ${landed?.length ?? "none"} back.`,
    );
    await admin.storage.from("avatars").remove([path]);
    return false;
  }

  return true;
}

/**
 * Stores a cover banner: the avatar pipeline, wide.
 *
 * Same decode discipline (failOn error), same JPEG-only rule, same
 * Blob-not-Buffer upload, same store-the-path decision. The crop to
 * 1200x900 is what makes "rounded edges, cropped automatically" true:
 * whatever shape arrives, the stored object is exactly the banner box.
 */
export async function setCover(
  playerId: string,
  file: { arrayBuffer(): Promise<ArrayBuffer>; size: number; type: string },
): Promise<AvatarOutcome> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };

  if (file.size > AVATAR_MAX_BYTES) return { ok: false, reason: "too-big" };
  if (!(AVATAR_MIME_TYPES as readonly string[]).includes(file.type)) {
    return { ok: false, reason: "wrong-type" };
  }

  const sharp = await loadSharp();

  let encoded: Buffer;
  try {
    encoded = await sharp(Buffer.from(await file.arrayBuffer()), { failOn: "error" })
      .rotate()
      /*
       * TOP, not centre, and it matters most to the app.
       *
       * iOS ignores the aspect an image picker asks for — "on iOS the
       * crop rectangle is always a square" — so a cover arriving from a
       * phone is a square somebody composed, and this is the step that
       * decides which quarter of it to throw away. Taking the middle
       * pushed the top of their composition off the banner. Both display
       * layers already anchor to the top for exactly this reason
       * (`object-top`, `contentPosition="top"`), so the stored file now
       * agrees with them: a face or a logo in the upper half survives.
       *
       * A cover from the website arrives already at this ratio, cropped
       * by hand, so the resize is a no-op there and the position is
       * moot — which is what makes changing it safe.
       */
      .resize(COVER_WIDTH, COVER_HEIGHT, { fit: "cover", position: "top" })
      .jpeg({ quality: 80 })
      .toBuffer();
  } catch (error) {
    console.error("Could not decode the uploaded cover", error);
    return { ok: false, reason: "unreadable" };
  }

  const admin = getSupabaseAdmin();
  const path = coverObjectPath(playerId);

  /* The same write-and-read-back the avatar uses, so a cover that did
     not really land is a refusal here rather than a blank banner. */
  if (!(await putAvatarObject(path, encoded, "image/jpeg"))) {
    return { ok: false, reason: "unavailable" };
  }

  const { data: previous } = await admin
    .from("players")
    .select("cover_image")
    .eq("id", playerId)
    .maybeSingle();

  /*
   * The row is read back in the same statement. An update that matches
   * no row is not an error to PostgREST, and "saved" with nothing saved
   * is the founder's report: "nothing actually saves when you update".
   * Whatever the cause, it now comes back as a refusal with a log line
   * naming the player, instead of a success message over an old banner.
   */
  const { data: recorded, error } = await admin
    .from("players")
    .update({ cover_image: path })
    .eq("id", playerId)
    .select("cover_image")
    .maybeSingle();

  if (error || recorded?.cover_image !== path) {
    console.error(
      `Could not record the cover for player ${playerId}: ` +
        (error
          ? error.message
          : `row reads ${recorded?.cover_image ?? "nothing"} back`),
    );
    await admin.storage
      .from("avatars")
      .remove([path])
      .catch(() => {});
    return { ok: false, reason: "unavailable" };
  }

  const old = objectPathFrom(previous?.cover_image ?? null);
  if (old)
    await admin.storage
      .from("avatars")
      .remove([old])
      .catch(() => {});

  return { ok: true, path };
}

/** Removes the picture and goes back to the generated initials. */
export async function clearAvatar(playerId: string): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;

  const admin = getSupabaseAdmin();

  const { data: previous } = await admin
    .from("players")
    .select("avatar_url")
    .eq("id", playerId)
    .maybeSingle();

  const { error } = await admin
    .from("players")
    .update({ avatar_url: null })
    .eq("id", playerId);

  if (error) {
    console.error("Could not clear the profile picture", error);
    return false;
  }

  await deleteAvatarObject(previous?.avatar_url ?? null);
  return true;
}

/**
 * Deletes the stored object behind an avatar row.
 *
 * Both column shapes are handled by `objectPathFrom` — a bare path for
 * rows written since the proxy landed, a full public URL for older ones.
 * Shared with `avatarSrc` deliberately: two functions parsing the same
 * column two ways is how they end up disagreeing about which object a
 * row points at.
 */
async function deleteAvatarObject(stored: string | null): Promise<void> {
  const path = objectPathFrom(stored);
  if (!path) return;

  const { error } = await getSupabaseAdmin().storage.from("avatars").remove([path]);
  if (error) console.error("Could not delete the old profile picture", error);
}

/**
 * Records that a player has finished setting themselves up.
 *
 * Idempotent by `is null`: running it twice must not rewrite the date,
 * because "when did they sign up" is a question the column answers and a
 * second write would lose the answer.
 */
export async function markOnboarded(playerId: string): Promise<void> {
  if (!isSupabaseConfigured()) return;

  const { error } = await getSupabaseAdmin()
    .from("players")
    .update({ onboarded_at: new Date().toISOString() })
    .eq("id", playerId)
    .is("onboarded_at", null);

  if (error) console.error("Could not mark the player as set up", error);

  /* The welcome gift: one sealed Origin pack, exactly once. Granted at
     the end of setup so the first thing a finished profile owns is
     something to open. */
  const { grantSignupPackOnce } = await import("@/lib/packs/repository");
  await grantSignupPackOnce(playerId);
}

/** Has this player chosen a username yet? */
export async function needsSetup(playerId: string): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;

  const { data, error } = await getSupabaseAdmin()
    .from("players")
    .select("onboarded_at")
    .eq("id", playerId)
    .maybeSingle();

  if (error) {
    console.error("Could not check whether setup is owed", error);
    /* Say no. Trapping somebody in a wizard because of a failed read is
       far worse than letting them use an account they already set up. */
    return false;
  }

  return data ? data.onboarded_at === null : false;
}

export type RenameOutcome = "renamed" | "taken" | "failed";

/** Postgres unique violation: somebody already has that name. */
const UNIQUE_VIOLATION = "23505";

/**
 * Renames the account, if the name is free.
 *
 * Availability is decided by the unique index, not by a SELECT before
 * the UPDATE. Two people can type the same name into two phones at the
 * same counter, and a check-then-write loses that race every time — the
 * index is the only thing that cannot.
 *
 * The name is also written through to every session the account owns.
 * Rooms render `player_sessions.display_name`, and a copy that is never
 * refreshed is a copy that drifts: rename yourself mid-event and the
 * board would keep showing whatever you were called when you walked in.
 * Write-through rather than a join in every name lookup because there
 * are five of those and one of these.
 */
export async function setDisplayName(
  playerId: string,
  displayName: string,
): Promise<RenameOutcome> {
  if (!isSupabaseConfigured()) return "failed";

  const admin = getSupabaseAdmin();
  const name = displayName.trim();
  /* Every rename passes here, whichever form sent it. */
  if (isObjectionable(name)) return "failed";

  const { error } = await admin
    .from("players")
    .update({ display_name: name })
    .eq("id", playerId);

  if (error) {
    if (error.code === UNIQUE_VIOLATION) return "taken";
    console.error("Could not rename the player", error);
    return "failed";
  }

  await syncSessionNames(playerId, name);
  return "renamed";
}

/**
 * Points every room identity this account owns at the account's name.
 *
 * Failure is logged and swallowed: the rename itself already succeeded,
 * and a stale name in one room is not worth telling somebody their
 * rename did not work when it did.
 */
export async function syncSessionNames(
  playerId: string,
  displayName: string,
): Promise<void> {
  if (!isSupabaseConfigured()) return;

  const { error } = await getSupabaseAdmin()
    .from("player_sessions")
    .update({ display_name: displayName })
    .eq("player_id", playerId);

  if (error) console.error("Could not sync the name onto the player's sessions", error);
}

/**
 * Sets both halves of who somebody is, in one write.
 *
 * One statement rather than two calls because they are chosen together
 * at setup: a handle that landed while the name it was derived from was
 * refused would leave an account describing somebody who does not exist.
 */
export async function setIdentity(
  playerId: string,
  displayName: string,
  handle: string,
): Promise<RenameOutcome> {
  if (!isSupabaseConfigured()) return "failed";

  const name = displayName.trim();

  const { error } = await getSupabaseAdmin()
    .from("players")
    .update({ display_name: name, handle })
    .eq("id", playerId);

  if (error) {
    if (error.code === UNIQUE_VIOLATION) return "taken";
    console.error("Could not set the player's identity", error);
    return "failed";
  }

  await syncSessionNames(playerId, name);
  return "renamed";
}

/**
 * Sets the bio and pronouns, the two lines under the username on Edit
 * profile. Null clears. The values arrive already checked by
 * `aboutSchema`; the columns' own constraints are the last word.
 */
export async function setAbout(
  playerId: string,
  about: { bio: string | null; pronouns: string | null },
): Promise<"saved" | "failed"> {
  if (!isSupabaseConfigured()) return "failed";

  const { error } = await getSupabaseAdmin()
    .from("players")
    .update({ bio: about.bio, pronouns: about.pronouns })
    .eq("id", playerId);

  if (error) {
    console.error("Could not save the player's bio", error);
    return "failed";
  }

  return "saved";
}

/**
 * Changes the handle a player is found by.
 *
 * The one field that still has to be unique, so this is the one that can
 * still come back "taken". `setDisplayName` no longer can: two people
 * called Zach is a fact about names, not a collision.
 */
export async function setHandle(
  playerId: string,
  handle: string,
): Promise<RenameOutcome> {
  if (!isSupabaseConfigured()) return "failed";
  if (isObjectionable(handle)) return "failed";

  const { error } = await getSupabaseAdmin()
    .from("players")
    .update({ handle })
    .eq("id", playerId);

  if (error) {
    if (error.code === UNIQUE_VIOLATION) return "taken";
    console.error("Could not change the handle", error);
    return "failed";
  }

  return "renamed";
}

/**
 * Is this handle free?
 *
 * A courtesy for the UI, never the gate — the unique index decides, and
 * `setHandle` reports what it decided. A plain `eq`: handles are stored
 * lowercase, so there is no case to fold and no pattern to escape.
 *
 * ONE POOL with stores (2026-12-25, the founder: "shared username pool"):
 * a store's handle is as taken as another player's, so both tables are
 * asked. The shared-pool trigger in 20261225100000_store_handles.sql is
 * the gate on that side, raising the same 23505 the index does.
 */
export async function isHandleFree(
  handle: string,
  exceptPlayerId?: string,
): Promise<boolean> {
  if (!isSupabaseConfigured()) return true;

  const wanted = handle.trim().toLowerCase();
  const admin = getSupabaseAdmin();
  let query = admin.from("players").select("id").eq("handle", wanted);
  if (exceptPlayerId) query = query.neq("id", exceptPlayerId);

  const [{ data, error }, stores] = await Promise.all([
    query.limit(1),
    admin.from("stores").select("id").eq("handle", wanted).limit(1),
  ]);

  if (error) {
    console.error("Could not check whether a handle is free", error);
    // Say yes and let the index decide; a false "taken" blocks a valid one.
    return true;
  }
  /* 42703: before the store migration there are no store handles. */
  if (stores.error && stores.error.code !== "42703") {
    console.error("Could not check store handles", stores.error);
  }

  return (data ?? []).length === 0 && (stores.data ?? []).length === 0;
}
