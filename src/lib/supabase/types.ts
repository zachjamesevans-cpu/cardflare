/**
 * Hand-maintained mirror of the SQL in supabase/migrations.
 *
 * Regenerate with the Supabase CLI once convenient:
 *   npx supabase gen types typescript --project-id <id> > src/lib/supabase/types.ts
 *
 * These must be `type` aliases rather than `interface`s: supabase-js constrains
 * the schema to `Record<string, ...>`, and only type aliases receive an implicit
 * index signature. Using an interface makes the schema silently resolve to
 * `never` and every query lose its types.
 */
import type { UserType } from "@/lib/waitlist/schema";
import type { OfferLine } from "@/lib/trades/offer-lines";

export type WaitlistStatus = "active" | "unsubscribed" | "bounced";
export type StoreStatus = "invited" | "active" | "paused";
/** lgs runs rooms and events; vendor brings inventory to card-show booths. */
export type StoreKind = "lgs" | "vendor";
export type StoreRole = "owner" | "staff";

export type WaitlistSignupRow = {
  id: string;
  created_at: string;
  first_name: string;
  email: string;
  user_type: UserType;
  primary_game: string | null;
  city: string | null;
  region: string | null;
  store_name: string | null;
  comment: string | null;
  marketing_consent: boolean;
  source: string | null;
  referral_code: string | null;
  status: WaitlistStatus;
};

export type WaitlistSignupInsert = Omit<
  WaitlistSignupRow,
  "id" | "created_at" | "status"
> & {
  id?: string;
  created_at?: string;
  status?: WaitlistStatus;
};

export type StoreRow = {
  id: string;
  created_at: string;
  name: string;
  /**
   * The @handle a store is found by and addressed at (/s/<handle>), in
   * the one pool player handles share: no handle is ever both. Same
   * shape as `players.handle`. See 20261225100000_store_handles.sql.
   */
  handle: string;
  /** Null for an unclaimed listing: nobody has told us one. */
  contact_email: string | null;
  city: string | null;
  region: string | null;
  status: StoreStatus;
  is_pilot: boolean;
  /** The permanent code on the counter. Seven characters, never rotated. */
  join_code: string;
  walk_in_enabled: boolean;
  /** IANA name. Turns a typed event time into an instant, and back. */
  timezone: string;
  kind: StoreKind;
  /** Hours before start that a scheduled board accepts Flares. 0 = off. */
  early_board_hours: number;
  /* Where it is. Null on every row that predates the directory, and on
     any customer never asked. Precise coordinates never leave the
     server - distance is computed and rounded server-side. */
  address_line: string | null;
  postal_code: string | null;
  country: string | null;
  latitude: number | null;
  longitude: number | null;
  phone: string | null;
  website: string | null;
  /** Where it sits in the funnel. An existing customer is `claimed`. */
  claim_status: StoreClaimStatus;
  /** The commercial tier, kept apart from verification on purpose. */
  tier: StoreTier;
  /** Draft keeps an imported candidate away from players until approved. */
  listing_state: StoreListingState;
  /** Trust. Admin-only, never for sale, never inferred from `tier`. */
  verified_at: string | null;
  verified_by: string | null;
  /** What the store says about itself on its public page. 280 max. */
  description: string | null;
  /** Object paths in the avatars bucket; see src/lib/stores/store-image.ts. */
  logo_image: string | null;
  cover_image: string | null;
  /** Seven entries, Sunday first; see src/lib/stores/hours.ts. */
  hours: StoreHoursJson | null;
  /** When the owner finished or skipped the setup wizard. */
  onboarding_completed_at: string | null;
  /* Ultra given in the beta; see src/lib/stores/gifts.ts. */
  gift_kind: StoreGiftKind | null;
  gift_started_at: string | null;
  gift_until: string | null;
  gift_days: number | null;
  gift_week_notice_at: string | null;
  gift_day_notice_at: string | null;
  gift_ended_at: string | null;
};

export type StoreGiftKind = "timed" | "founding";

/** One day's opening, or null for closed. Times are "HH:MM", 24-hour. */
export type StoreHoursJson = ({ open: string; close: string } | null)[];

export type StoreGameRow = { store_id: string; game: string };

export type StorePostRow = {
  id: string;
  created_at: string;
  store_id: string;
  author_user_id: string | null;
  title: string;
  body: string | null;
  image: string | null;
  event_id: string | null;
  published_at: string;
  archived_at: string | null;
};

export type StorePostInsert = Omit<
  StorePostRow,
  "id" | "created_at" | "published_at" | "archived_at" | "body" | "image" | "event_id"
> & {
  id?: string;
  body?: string | null;
  image?: string | null;
  event_id?: string | null;
  published_at?: string;
};

/** What a store may change about a post after it exists: taking it down. */
export type StorePostUpdate = Partial<
  Pick<StorePostRow, "title" | "body" | "image" | "event_id" | "archived_at">
>;

export type StoreCasePickRow = { store_id: string; position: number; card_id: string };

/** Columns with database defaults are optional on insert. */
export type StoreInsert = Omit<
  StoreRow,
  | "id"
  | "created_at"
  | "description"
  | "logo_image"
  | "cover_image"
  | "hours"
  | "onboarding_completed_at"
  | "status"
  | "is_pilot"
  | "walk_in_enabled"
  | "timezone"
  | "kind"
  | "early_board_hours"
  /* Everything the directory added. All defaulted in the migration, so
     an insert that predates the directory stays valid. */
  | "address_line"
  | "postal_code"
  | "country"
  | "latitude"
  | "longitude"
  | "phone"
  | "website"
  | "claim_status"
  | "tier"
  | "listing_state"
  | "verified_at"
  | "verified_by"
  | "gift_kind"
  | "gift_started_at"
  | "gift_until"
  | "gift_days"
  | "gift_week_notice_at"
  | "gift_day_notice_at"
  | "gift_ended_at"
  | "handle"
> & {
  /** Made from the name by a trigger when left out, unique across both pools. */
  handle?: string;
  address_line?: string | null;
  postal_code?: string | null;
  country?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  phone?: string | null;
  website?: string | null;
  /** The store's own line about itself, written from its console. */
  description?: string | null;
  claim_status?: StoreClaimStatus;
  tier?: StoreTier;
  listing_state?: StoreListingState;
  /* Deliberately absent from the insert shape as writable-by-anything:
     verification is set by an admin action, never by a create. */
  verified_at?: never;
  verified_by?: never;
  walk_in_enabled?: boolean;
  timezone?: string;
  kind?: StoreKind;
  early_board_hours?: number;
  id?: string;
  created_at?: string;
  status?: StoreStatus;
  is_pilot?: boolean;
};

/**
 * What an admin may change about a store after it exists.
 *
 * Everything an insert may set, plus the three an insert may NOT:
 * `listing_state` publishes a discovered draft, `verified_at` records
 * that cardflare confirmed who controls the profile, and `tier` is the
 * commercial product. All three are set by a person, behind
 * `requireAdmin`, and never accepted from a client payload.
 */
export type StoreUpdate = Partial<Omit<StoreInsert, "verified_at" | "verified_by">> & {
  listing_state?: StoreListingState;
  verified_at?: string | null;
  verified_by?: string | null;
  tier?: StoreTier;
  /* The page's own columns, defaulted on insert and so left out of
     StoreInsert; an update may set any of them. */
  description?: string | null;
  logo_image?: string | null;
  cover_image?: string | null;
  hours?: StoreHoursJson | null;
  onboarding_completed_at?: string | null;
  /* The gift: written only by src/lib/stores/gifts.ts, behind an admin. */
  gift_kind?: StoreGiftKind | null;
  gift_started_at?: string | null;
  gift_until?: string | null;
  gift_days?: number | null;
  gift_week_notice_at?: string | null;
  gift_day_notice_at?: string | null;
  gift_ended_at?: string | null;
};

export type StoreMemberRow = {
  store_id: string;
  user_id: string;
  role: StoreRole;
  created_at: string;
};

export type StoreMemberInsert = Omit<StoreMemberRow, "created_at" | "role"> & {
  role?: StoreRole;
  created_at?: string;
};

export type StoreInviteRow = {
  id: string;
  store_id: string;
  email: string;
  created_at: string;
  invited_by: string | null;
  accepted_at: string | null;
  accepted_by: string | null;
};

export type StoreInviteInsert = Omit<
  StoreInviteRow,
  "id" | "created_at" | "accepted_at" | "accepted_by"
> & {
  id?: string;
  created_at?: string;
  accepted_at?: string | null;
  accepted_by?: string | null;
};

export type CardRow = {
  id: string;
  created_at: string;
  updated_at: string;
  game: Game;
  canonical_card_number: string;
  compact_card_number: string;
  /** The provider's display name, verbatim. Never rewritten. */
  exact_name: string;
  normalized_name: string;
  card_type: string | null;
  colors: string[];
  traits: string[];
  cost: number | null;
  power: number | null;
  counter: number | null;
  life: number | null;
  rarity: string | null;
  /** One Piece attribute — Slash, Strike, Special, Wisdom, Ranged. */
  attribute: string | null;
  effect_text: string | null;
  trigger_text: string | null;
  provider_key: string;
  provider_external_id: string | null;
  raw_metadata: unknown;
  provider_updated_at: string | null;
};

export type CardInsert = Omit<CardRow, "id" | "created_at" | "game"> & {
  id?: string;
  created_at?: string;
  game?: Game;
};

export type CardPrintingRow = {
  id: string;
  created_at: string;
  updated_at: string;
  card_id: string;
  provider_key: string;
  provider_external_id: string;
  set_code: string | null;
  set_name: string | null;
  printing_label: string | null;
  variant_type: string | null;
  /** Rarity of this printing. A base art and an alternate art differ here. */
  rarity: string | null;
  /** The provider's name for this printing, e.g. "Kouzuki Oden (SPR)". */
  printing_name: string | null;
  /** The provider's own image identifier, when it has one. */
  image_id: string | null;
  /** Which endpoint group produced the record: set, starter-deck, promo, don. */
  provider_source: string | null;
  /** Three-valued: null means the provider did not classify the printing. */
  is_alternate_art: boolean | null;
  is_promo: boolean | null;
  is_parallel: boolean | null;
  is_reprint: boolean | null;
  language: string;
  /** Provider-supplied only. Never inferred, never rewritten. */
  image_url: string | null;
  raw_metadata: unknown;
  provider_updated_at: string | null;
};

export type CardPrintingInsert = Omit<
  CardPrintingRow,
  "id" | "created_at" | "language"
> & { id?: string; created_at?: string; language?: string };

export type CardAliasRow = {
  id: string;
  card_id: string;
  alias: string;
  source: string;
};
export type CardAliasInsert = Omit<CardAliasRow, "id" | "source"> & {
  id?: string;
  source?: string;
};

export type SyncStatus = "running" | "succeeded" | "failed";
export type SyncMode = "sample" | "full";

export type CardSyncRunRow = {
  id: string;
  provider_key: string;
  mode: SyncMode;
  status: SyncStatus;
  started_at: string;
  finished_at: string | null;
  records_seen: number;
  cards_upserted: number;
  printings_upserted: number;
  records_failed: number;
  notes: string | null;
};

export type CardSyncRunInsert = Omit<
  CardSyncRunRow,
  | "id"
  | "status"
  | "started_at"
  | "finished_at"
  | "records_seen"
  | "cards_upserted"
  | "printings_upserted"
  | "records_failed"
  | "notes"
> &
  Partial<CardSyncRunRow>;

export type CardSyncFailureRow = {
  id: string;
  run_id: string;
  provider_external_id: string | null;
  reason: string;
  raw_record: unknown;
  created_at: string;
};

export type CardSyncFailureInsert = Omit<CardSyncFailureRow, "id" | "created_at"> & {
  id?: string;
  created_at?: string;
};

/** One row of `search_cards`: a card plus its relevance score. */
export type CardSearchRow = Pick<
  CardRow,
  | "id"
  | "canonical_card_number"
  | "exact_name"
  | "card_type"
  | "colors"
  | "traits"
  | "cost"
  | "power"
  | "counter"
  | "life"
  | "rarity"
  | "attribute"
  | "effect_text"
  | "trigger_text"
> & { score: number };

export type ShowRow = {
  id: string;
  created_at: string;
  created_by: string | null;
  name: string;
  city: string | null;
  region: string | null;
  timezone: string;
  starts_at: string;
  ends_at: string;
  join_code: string;
};

export type ShowInsert = Omit<ShowRow, "id" | "created_at"> & {
  id?: string;
  created_at?: string;
};

export type ShowVendorRow = {
  show_id: string;
  store_id: string;
  booth: string;
  created_at: string;
};

export type ShowVendorInsert = Omit<ShowVendorRow, "created_at"> & {
  created_at?: string;
};

export type InventoryForm = "raw" | "slab";

/** A vendor's stock: raw singles and graded slabs. No prices, per PRODUCT.md. */
export type VendorInventoryRow = {
  id: string;
  created_at: string;
  updated_at: string;
  store_id: string;
  card_id: string;
  printing_id: string | null;
  form: InventoryForm;
  grader: string | null;
  /** Null on a slab means the case says "Authentic" rather than a number. */
  grade: number | null;
  quantity: number;
};

export type VendorInventoryInsert = Omit<
  VendorInventoryRow,
  "id" | "created_at" | "updated_at" | "quantity"
> & {
  id?: string;
  created_at?: string;
  updated_at?: string;
  quantity?: number;
};

export type StoreSingleRow = {
  id: string;
  created_at: string;
  store_id: string;
  card_id: string;
  quantity: number;
};

export type StoreSingleInsert = Omit<StoreSingleRow, "id" | "created_at"> & {
  id?: string;
  created_at?: string;
};

export type StoreSinglesSyncRow = {
  store_id: string;
  synced_at: string;
  lines_seen: number;
  cards_matched: number;
  lines_unmatched: number;
};

export type StoreSinglesSyncInsert = Omit<StoreSinglesSyncRow, "synced_at"> & {
  synced_at?: string;
};

export type EventStatus = "draft" | "open" | "closed";
/**
 * The games a card or an event belongs to: `cards.game` and
 * `events.game`, text with a check since 20261001140000 (an enum
 * before that, and the one value it had was spelt `one_piece`). The
 * same slugs as `player_games` and the Event Hub, on purpose — the
 * room's QR carries one of these and the card search compares it to
 * this column, so the two had to be one vocabulary.
 */
export type Game =
  | "one-piece"
  | "riftbound"
  | "lorcana"
  | "mtg"
  | "pokemon"
  | "flesh-and-blood"
  | "gundam";

/**
 * `walk_in` rooms are opened by the application when somebody scans a store's
 * permanent code, so they have no planned end and no code of their own — both
 * columns are null for them, and the database enforces that.
 *
 * `day` rooms are a store's room for one day, opened by players saying
 * they are going (src/lib/events/store-days.ts): a code, a start and an
 * end like a scheduled event, and `plan_day`, the store-local date.
 */
export type EventKind = "scheduled" | "walk_in" | "day";

export type EventRow = {
  id: string;
  created_at: string;
  store_id: string;
  created_by: string | null;
  name: string;
  game: Game;
  kind: EventKind;
  starts_at: string;
  ends_at: string | null;
  status: EventStatus;
  join_code: string | null;
  /** When true, closing this occurrence creates the next one, +7 days. */
  repeat_weekly: boolean;
  /** Set alongside status "closed" when the store cancelled the night. */
  cancelled_at: string | null;
  /** When the store last moved, renamed or cancelled it (20261129140000). */
  changed_at?: string | null;
  /** A day room's store-local date ("2026-10-16"); null for every other kind. */
  plan_day: string | null;
};

export type EventInsert = Omit<
  EventRow,
  | "id"
  | "created_at"
  | "status"
  | "game"
  | "kind"
  | "repeat_weekly"
  | "cancelled_at"
  | "plan_day"
> & {
  plan_day?: string | null;
  id?: string;
  created_at?: string;
  status?: EventStatus;
  cancelled_at?: string | null;
  repeat_weekly?: boolean;
  game?: Game;
  kind?: EventKind;
};

export type EventParticipantRow = {
  id: string;
  event_id: string;
  player_session_id: string;
  joined_at: string;
  last_seen_at: string;
  /** Not after anything specific. Public to the room. */
  open_to_trades: boolean;
};

export type EventParticipantInsert = Omit<
  EventParticipantRow,
  "id" | "joined_at" | "last_seen_at" | "open_to_trades"
> & {
  id?: string;
  joined_at?: string;
  last_seen_at?: string;
  open_to_trades?: boolean;
};

export type FlareStatus = "open" | "cancelled" | "traded";

/** A live request for a card, in one Event Room. Public to that room. */
export type FlareIntent = "want" | "showcase";

export type FlareRow = {
  id: string;
  created_at: string;
  updated_at: string;
  /**
   * The board it was posted to, or null for an area Flare.
   *
   * A Flare has exactly two shapes and the database check enforces the
   * pair: `event_id` + `player_session_id` for one posted at a store, or
   * `player_id` + `posted_postal_code` for one posted to whoever is
   * nearby. Never a mixture, never neither.
   */
  event_id: string | null;
  player_session_id: string | null;
  /** The account behind an area Flare. Null for one posted to a board. */
  player_id: string | null;
  /** The poster's own five digits, for an area Flare. Coarse on purpose. */
  posted_postal_code: string | null;
  status: FlareStatus;
  card_id: string;
  /** Null means any printing will do. */
  printing_id: string | null;
  quantity: number;
  /** The post's caption, on its first card only. */
  note: string | null;
  /** Why this card, in the poster's words (80 at most). See the migration. */
  card_note: string | null;
  /** A slab's grading company (PSA, BGS...), null for a raw card. Showcase only. */
  grader: string | null;
  /** The slab's grade, 1-10 in half steps; null with a grader is Authentic. */
  grade: number | null;
  /** Groups a player's Flares under a named hunt ("RG Luffy"). Null = loose. */
  deck_label: string | null;
  /**
   * Ticked by hand in a hunt: the owner has this card now. Null is the
   * unticked box. Distinct from `status: "traded"`, which means a trade
   * completed here and wrote a trades row - a card is found when either
   * is true, and neither is derived from the other.
   */
  found_at: string | null;
  /** When the poster took it down. Set alongside status "cancelled". */
  withdrawn_at: string | null;
  /**
   * The hunt request this posted card answers, or null for a card
   * posted outside any hunt. When set, the request holds the
   * copies-found count and `found_quantity` here is ignored.
   */
  hunt_request_id: string | null;
  /** Copies found of a card posted outside any hunt. */
  found_quantity: number;
  /**
   * The posting action that created this Flare. Shared by every Flare
   * posted in one go, so a deck notifies once and reads as one Feed
   * item. Null for a lone post and for anything posted before batches.
   */
  posted_batch: string | null;
  /** Which way the card points: wanted, or offered up. */
  intent: FlareIntent;
  /** The poster will trade cards. On a showcase, will trade it away. */
  accepts_trade: boolean;
  /** The poster will use money. Never a price. */
  accepts_cash: boolean;
};

export type FlareInsert = Omit<
  FlareRow,
  | "id"
  | "created_at"
  | "updated_at"
  | "found_at"
  | "withdrawn_at"
  | "player_id"
  | "posted_postal_code"
  | "status"
  | "quantity"
  | "deck_label"
  | "intent"
  | "accepts_trade"
  | "accepts_cash"
  | "hunt_request_id"
  | "found_quantity"
  | "card_note"
  | "grader"
  | "grade"
> & {
  id?: string;
  card_note?: string | null;
  grader?: string | null;
  grade?: number | null;
  created_at?: string;
  updated_at?: string;
  player_id?: string | null;
  posted_postal_code?: string | null;
  status?: FlareStatus;
  quantity?: number;
  deck_label?: string | null;
  intent?: FlareIntent;
  accepts_trade?: boolean;
  accepts_cash?: boolean;
  hunt_request_id?: string | null;
  found_quantity?: number;
  /* A new Flare is never already ticked off, and an existing one is
     ticked and unticked by `markHuntCard` - so optional here rather
     than omitted, or an update could not clear it back to null. */
  found_at?: string | null;
  withdrawn_at?: string | null;
};

/**
 * A holder's offer to answer a Flare — the moment they choose to be found.
 *
 * Carries nothing from the responder's binder: not the printing, not the
 * quantity. An offer is a hand raised, not an inventory disclosure.
 */
export type FlareResponseRow = {
  id: string;
  created_at: string;
  flare_id: string;
  responder_session_id: string;
  /** "Table 12". Optional, short, and the only thing the responder says. */
  message: string | null;
  /** How many copies they say they can bring. Defaults to one. */
  quantity: number;
  /** Shared by every line of one offer made together. Null for a lone one. */
  offer_batch: string | null;
};

export type FlareResponseInsert = Omit<
  FlareResponseRow,
  "id" | "created_at" | "quantity" | "offer_batch"
> & {
  id?: string;
  created_at?: string;
  quantity?: number;
  offer_batch?: string | null;
};

/**
 * A hunt: a persistent, named list of cards somebody is after.
 *
 * Its cards are `hunt_requests`, one per card per printing preference,
 * each with the copies needed and the copies found. A posted Flare can
 * point at a request, and then the request is the one record of
 * progress for that card wherever it is drawn.
 */
export type HuntRow = {
  id: string;
  created_at: string;
  updated_at: string;
  player_id: string;
  name: string;
  description: string | null;
  visibility: "public" | "private";
};

export type HuntInsert = Omit<
  HuntRow,
  "id" | "created_at" | "updated_at" | "description" | "visibility"
> & {
  id?: string;
  created_at?: string;
  updated_at?: string;
  description?: string | null;
  visibility?: "public" | "private";
};

export type HuntRequestRow = {
  id: string;
  created_at: string;
  updated_at: string;
  hunt_id: string;
  card_id: string;
  printing_id: string | null;
  quantity_needed: number;
  quantity_found: number;
  position: number;
  /** Set when the owner took the card off the hunt; the row stays for its history. */
  removed_at: string | null;
};

export type HuntRequestInsert = Omit<
  HuntRequestRow,
  | "id"
  | "created_at"
  | "updated_at"
  | "printing_id"
  | "quantity_found"
  | "position"
  | "removed_at"
> & {
  id?: string;
  created_at?: string;
  updated_at?: string;
  printing_id?: string | null;
  quantity_found?: number;
  position?: number;
  removed_at?: string | null;
};

/**
 * The post behind a batch of flares: who, which way, what they wrote,
 * where it went up, and the hunt it belongs to. Keyed by the batch id
 * every flare in it carries, so grouping is unchanged.
 */
export type FlarePostRow = {
  id: string;
  created_at: string;
  player_id: string | null;
  player_session_id: string | null;
  intent: FlareIntent;
  caption: string | null;
  event_id: string | null;
  posted_postal_code: string | null;
  hunt_id: string | null;
  published_at: string;
};

export type FlarePostInsert = Omit<
  FlarePostRow,
  | "created_at"
  | "player_id"
  | "player_session_id"
  | "intent"
  | "caption"
  | "event_id"
  | "posted_postal_code"
  | "hunt_id"
  | "published_at"
> & {
  created_at?: string;
  player_id?: string | null;
  player_session_id?: string | null;
  intent?: FlareIntent;
  caption?: string | null;
  event_id?: string | null;
  posted_postal_code?: string | null;
  hunt_id?: string | null;
  published_at?: string;
};

/**
 * A like on a Flare post. The post is the posting action (`posted_batch`),
 * so a deck of thirty cards has one heart, not thirty.
 */
export type FlarePostLikeRow = {
  post_id: string;
  player_id: string;
  created_at: string;
};

export type FlarePostLikeInsert = Omit<FlarePostLikeRow, "created_at"> & {
  created_at?: string;
};

/**
 * One line under a Flare post: a comment, or an offer made from the
 * Feed ("I have this"), which names the card it answers.
 */
export type FlarePostCommentRow = {
  id: string;
  created_at: string;
  post_id: string;
  player_id: string;
  flare_id: string | null;
  kind: "comment" | "offer";
  body: string;
  /** Cards mentioned in body (migration 20261222090000); null when none. */
  mentions?: { label: string; cardId: string; printingId: string | null }[] | null;
};

export type FlarePostCommentInsert = Omit<
  FlarePostCommentRow,
  "id" | "created_at" | "flare_id" | "kind"
> & {
  id?: string;
  created_at?: string;
  flare_id?: string | null;
  kind?: "comment" | "offer";
};

/**
 * A confirmed in-person trade. A tally mark with names on it.
 *
 * The session, flare and printing references are nullable because history
 * outlives its pointers: sessions expire in 30 days by design, and a store's
 * event numbers must not quietly shrink as they do.
 */
export type TradeRow = {
  id: string;
  /** The room, or null for a trade confirmed in a conversation. */
  event_id: string | null;
  /** The conversation, or null for a room trade. One of the two is set. */
  thread_id: string | null;
  flare_id: string | null;
  requester_session_id: string | null;
  holder_session_id: string | null;
  /**
   * The two accounts of a conversation trade. A room trade names
   * sessions instead; the account behind one is looked up when it pays.
   */
  requester_player_id: string | null;
  holder_player_id: string | null;
  /** Whose word it is. The other account is asked to confirm. */
  proposed_by: string | null;
  card_id: string;
  printing_id: string | null;
  quantity: number;
  confirmed_at: string;
  /** When the named partner said yes. Null until they do. */
  acknowledged_at: string | null;
  /** When the partner scanned the handshake code, face to face. */
  in_person_at?: string | null;
  /** When the confirmed trade moved the binders (trade_binder_moves). */
  binder_settled_at?: string | null;
  /** When it took the received cards off both sides' Flares (trade_closures). */
  wants_settled_at?: string | null;
  /** When the payout was decided, whatever the amount. */
  paid_at: string | null;
  disputed_at: string | null;
  disputed_by: string | null;
  dispute_note: string | null;
  /** When this trade counted its copies as found. Null = it never did. */
  found_applied_at: string | null;
  /** The copies it added to the found count, which a reversal takes off. */
  found_copies: number;
};

export type TradeInsert = Omit<
  TradeRow,
  | "id"
  | "found_applied_at"
  | "found_copies"
  | "event_id"
  | "thread_id"
  | "requester_player_id"
  | "holder_player_id"
  | "proposed_by"
  | "confirmed_at"
  | "quantity"
  | "acknowledged_at"
  | "paid_at"
  | "disputed_at"
  | "disputed_by"
  | "dispute_note"
> & {
  id?: string;
  found_applied_at?: string | null;
  found_copies?: number;
  event_id?: string | null;
  thread_id?: string | null;
  requester_player_id?: string | null;
  holder_player_id?: string | null;
  proposed_by?: string | null;
  confirmed_at?: string;
  quantity?: number;
  acknowledged_at?: string | null;
  paid_at?: string | null;
  disputed_at?: string | null;
  disputed_by?: string | null;
  dispute_note?: string | null;
};

/**
 * A player's trade binder. Follows the player, not the event.
 *
 * No `event_id` and no `status`: it is not scoped to a room, and a card is
 * either in the binder or removed from it.
 */
export type PlayerCardRow = {
  id: string;
  created_at: string;
  updated_at: string;
  player_session_id: string;
  card_id: string;
  printing_id: string | null;
  quantity: number;
  note: string | null;
  /** When the player last confirmed they still have this. */
  confirmed_at: string;
  /** The owner will trade this one with people nearby. */
  local_trade: boolean;
  /** The binder pocket the owner put it in. Null until arranged. */
  position: number | null;
};

export type PlayerCardInsert = Omit<
  PlayerCardRow,
  | "id"
  | "created_at"
  | "updated_at"
  | "quantity"
  | "note"
  | "confirmed_at"
  | "local_trade"
  | "position"
> & {
  id?: string;
  created_at?: string;
  updated_at?: string;
  /** Left out, a new row has none and an upserted one keeps its own. */
  note?: string | null;
  quantity?: number;
  confirmed_at?: string;
  position?: number | null;
  local_trade?: boolean;
};

export type PlayerSessionRow = {
  id: string;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
  display_name: string;
  /** SHA-256 of the cookie token. The token itself is never stored. */
  token_hash: string;
  /** The account this session belongs to; null for a guest. */
  player_id: string | null;
};

/**
 * An extra token that resolves to a session.
 *
 * One identity, several devices. A second client signing in as an account
 * that is already in a room adopts that room identity and is handed one of
 * these, rather than minting a rival session and appearing on the board
 * twice.
 */
export type PlayerSessionTokenRow = {
  token_hash: string;
  player_session_id: string;
  created_at: string;
};

export type PlayerSessionTokenInsert = Omit<PlayerSessionTokenRow, "created_at"> & {
  created_at?: string;
};

export type PlayerRow = {
  id: string;
  created_at: string;
  user_id: string;
  /**
   * What a room shows. Spaces, capitals and repeats all fine — two
   * people may both be "Zach", because `handle` is what tells them
   * apart. It was unique until handles arrived, and that was one column
   * doing two jobs.
   */
  display_name: string;
  /**
   * The name a player is FOUND by: lowercase, no spaces, unique.
   * Written as `@zach_b` wherever a person reads one.
   */
  handle: string;
  /** Public object URL in the `avatars` bucket, or null for the initials. */
  avatar_url: string | null;
  /**
   * An animated GIF avatar, shown only while the player is pro or
   * above. avatar_url keeps the still poster beside it, so a tier
   * change stops the motion rather than removing the picture.
   */
  avatar_animated: string | null;
  /** Cover banner object path in the same bucket, or null for none. */
  cover_image: string | null;
  /** Joining a room posts their open Flares to its board. On by default. */
  auto_post_flares: boolean;
  /** May read and answer the Support and Suggestions queues (20261130090000). */
  support_access?: boolean;
  /** Being at a store seats them in its room. On by default (20261129160000). */
  show_in_rooms?: boolean;
  /** The four push switches, on by default; the Inbox keeps every notice either way. */
  push_offers: boolean;
  push_messages: boolean;
  push_nights: boolean;
  push_social: boolean;
  /** The short public line under the name, up to 150 characters. */
  bio: string | null;
  /** How to refer to them, "he/him", up to 20 characters. */
  pronouns: string | null;
  /** Lifetime Embers. Public, monotonic, the badge. */
  embers_earned: number;
  /** Unspent Embers. Private, and the only number spending touches. */
  embers_balance: number;
  /** Lifetime Embers taken back by disputes. The badge is earned minus this. */
  embers_reversed: number;
  /** Generated by the database: embers_earned minus embers_reversed. */
  embers_badge: number;
  /**
   * Cosmetic slugs. Null means the free default for that slot.
   *
   * `equipped_frame` and `equipped_holo` are the DEFAULTS showcase cards
   * wear; a player_showcase row with its own slug overrides them for
   * that card. `equipped_avatar_frame` dresses the profile picture and
   * nothing else — the founder's split.
   */
  equipped_frame: string | null;
  equipped_holo: string | null;
  equipped_effect: string | null;
  equipped_avatar_frame: string | null;
  /**
   * Admin grant: owns every cosmetic, including ones added later.
   *
   * A flag rather than a pile of ownership rows, because "unlocked
   * forever" has to cover a catalogue that grows.
   */
  cosmetics_unlocked: boolean;
  /** Also owns the draft catalogue. Admin grant, founder only. */
  cosmetics_unlocked_draft: boolean;
  /** When setup finished. Null means a username was never chosen. */
  onboarded_at: string | null;
  /**
   * When the shop's welcome popup and the Feed's founder note were
   * dismissed (welcome-notes.ts). Null means not yet; both only ever
   * show to a player the welcome gift was paid to.
   */
  welcome_shop_seen_at?: string | null;
  founder_note_seen_at?: string | null;
  /** When the Feed's "Know other collectors?" card was closed (20261208090000). */
  referral_popup_seen_at?: string | null;
  /** Membership tier: free, pro, ultra or max. Admin-set for now. */
  tier: string;
  /**
   * Five digits, or null, and the fallback for "where is this player".
   *
   * A device coordinate is asked for first and never stored — it rides
   * one request and is gone. This is what a refusal falls back on, what
   * the website uses instead of a browser prompt, and what somebody who
   * would rather type than grant a permission gets to type.
   *
   * Coarse on purpose: it resolves to the centroid of an area that can
   * be miles across. It is not an address and there is nowhere here to
   * put one.
   */
  postal_code: string | null;
  /**
   * How far Local reaches from the player's origin, in miles.
   *
   * One of the offered steps (10, 25, 50, 100) — the database check
   * repeats the list in src/lib/local/shared.ts.
   */
  local_radius_miles: number;
  /** Nearby matching opt-in: Flares against cards nearby, both directions. */
  nearby_matching: boolean;
  /** How this player wants the Feed drawn. See src/lib/feed/views.ts. */
  feed_view: string;
};

/**
 * One conversation about one Flare — the Local tab's messaging.
 *
 * Accounts on both ends, resolved at open time, so the thread outlives
 * the 30-day session that posted the Flare. Closing is final: either
 * side can end it and an ended thread takes no more messages.
 */
export type FlareThreadRow = {
  id: string;
  created_at: string;
  /** The posted Flare this is about, when it is about one. */
  flare_id: string | null;
  /**
   * The saved want a nearby match opened this on. At most one of the
   * two is set; neither means a direct message between the two people.
   */
  want_id: string | null;
  author_player_id: string;
  responder_player_id: string;
  last_message_at: string;
  closed_at: string | null;
  closed_by: string | null;
};

export type FlareThreadInsert = Omit<
  FlareThreadRow,
  | "id"
  | "created_at"
  | "last_message_at"
  | "closed_at"
  | "closed_by"
  | "flare_id"
  | "want_id"
> & {
  id?: string;
  created_at?: string;
  flare_id?: string | null;
  want_id?: string | null;
  last_message_at?: string;
  closed_at?: string | null;
  closed_by?: string | null;
};

/** One message in a Flare thread. read_at is the other party's receipt. */
export type FlareMessageRow = {
  id: string;
  created_at: string;
  thread_id: string;
  sender_player_id: string;
  body: string;
  read_at: string | null;
  /** The card this message offered or asked about, or null. */
  card_id: string | null;
  /** Every card it carries, in order; card_id is the first. */
  card_ids: string[];
  /** The printing of each card in card_ids, same order; null = any printing. */
  printing_ids: (string | null)[];
  /**
   * A two-sided offer's step: how many of card_ids, from the first, the
   * sender gives (migration 20261209090000). Null on everything else.
   */
  give_count?: number | null;
  /** Cards mentioned in body (migration 20261222090000); null when none. */
  mentions?: { label: string; cardId: string; printingId: string | null }[] | null;
};

export type FlareMessageInsert = Omit<
  FlareMessageRow,
  "id" | "created_at" | "read_at" | "card_id" | "card_ids" | "printing_ids"
> & {
  id?: string;
  created_at?: string;
  read_at?: string | null;
  card_id?: string | null;
  card_ids?: string[];
  printing_ids?: (string | null)[];
};

export type PlayerInsert = Omit<
  PlayerRow,
  | "id"
  | "created_at"
  | "avatar_url"
  | "avatar_animated"
  | "cover_image"
  | "auto_post_flares"
  | "show_in_rooms"
  | "support_access"
  | "push_offers"
  | "push_messages"
  | "push_nights"
  | "push_social"
  | "bio"
  | "pronouns"
  | "tier"
  | "embers_earned"
  | "embers_balance"
  | "embers_reversed"
  | "embers_badge"
  | "equipped_frame"
  | "equipped_holo"
  | "equipped_effect"
  | "equipped_avatar_frame"
  | "cosmetics_unlocked"
  | "cosmetics_unlocked_draft"
  | "onboarded_at"
  | "welcome_shop_seen_at"
  | "founder_note_seen_at"
  | "postal_code"
  | "local_radius_miles"
  | "nearby_matching"
  | "feed_view"
> & {
  id?: string;
  created_at?: string;
  avatar_url?: string | null;
  avatar_animated?: string | null;
  cover_image?: string | null;
  auto_post_flares?: boolean;
  show_in_rooms?: boolean;
  support_access?: boolean;
  push_offers?: boolean;
  push_messages?: boolean;
  push_nights?: boolean;
  push_social?: boolean;
  bio?: string | null;
  pronouns?: string | null;
  embers_earned?: number;
  embers_balance?: number;
  embers_reversed?: number;
  equipped_frame?: string | null;
  equipped_holo?: string | null;
  equipped_effect?: string | null;
  equipped_avatar_frame?: string | null;
  postal_code?: string | null;
  local_radius_miles?: number;
  nearby_matching?: boolean;
  /* The default is 'classic'; the settings screen writes the rest. */
  feed_view?: string;
  cosmetics_unlocked?: boolean;
  cosmetics_unlocked_draft?: boolean;
  onboarded_at?: string | null;
  welcome_shop_seen_at?: string | null;
  founder_note_seen_at?: string | null;
  tier?: string;
};

/**
 * One player following another. The founder's option C: one-way edges,
 * and a mutual pair reads as Trade partners. Rows are the count; no
 * count is exposed anywhere yet by design.
 */
/** One sealed or opened pack. Contents are never stored - drawn at opening. */
export type PlayerPackRow = {
  id: string;
  player_id: string;
  series: string;
  source: string;
  created_at: string;
  opened_at: string | null;
  /** A milestone pack's once-only key (migration 20261118090000). */
  ref: string | null;
};

export type PlayerPackInsert = Omit<
  PlayerPackRow,
  "id" | "created_at" | "opened_at" | "ref"
> & {
  id?: string;
  created_at?: string;
  opened_at?: string | null;
  ref?: string | null;
};

/** Packs of one set opened in a row without an Epic or better (the pity rule). */
export type PlayerPackPityRow = {
  player_id: string;
  series: string;
  packs_without_top: number;
};

export type PlayerFollowRow = {
  follower_id: string;
  followed_id: string;
  created_at: string;
};

export type PlayerFollowInsert = Omit<PlayerFollowRow, "created_at"> & {
  created_at?: string;
};

/**
 * frame, holo and effect shipped first and equip through columns on
 * players; the other nine are the catalogue and equip through
 * player_equips. The list mirrors cosmetics_kind_check exactly.
 */
export type CosmeticKind =
  | "frame"
  | "holo"
  | "effect"
  | "ring"
  | "aura"
  | "border"
  | "pattern"
  | "animation"
  | "background"
  | "scene"
  | "nameplate"
  | "title"
  | "badge";

/** One worn slot per catalogue category. Absent row = nothing worn. */
export type PlayerEquipRow = {
  player_id: string;
  kind:
    | "ring"
    | "aura"
    | "border"
    | "pattern"
    | "animation"
    | "background"
    | "scene"
    | "nameplate"
    | "title"
    | "badge";
  cosmetic_slug: string;
  updated_at: string;
};

export type PlayerEquipInsert = Omit<PlayerEquipRow, "updated_at"> & {
  updated_at?: string;
};

export type PlayerGameRow = {
  player_id: string;
  game: Game;
  created_at: string;
};

export type PlayerGameInsert = Omit<PlayerGameRow, "created_at"> & {
  created_at?: string;
};

export type StoreClaimStatus = "unclaimed" | "pending" | "claimed";
export type StoreTier = "free" | "ultra" | "max";
export type StoreListingState = "draft" | "published";
export type StoreClaimState = "pending" | "approved" | "rejected" | "more-info";

/**
 * Where a store record came from, kept forever and shown to nobody.
 *
 * One row per provider record rather than columns on the store, so a shop
 * re-found in a later release gains a second row instead of overwriting
 * the first. `license` is per row because Overture Places is a MIX -
 * CDLA Permissive 2.0, Apache 2.0 and CC0 1.0 depending on the source of
 * the individual place - and the attribution that has to travel with a
 * record depends on which one it came from.
 */
type StoreSourceRow = {
  id: string;
  store_id: string;
  provider: string;
  provider_place_id: string;
  license: string | null;
  attribution: string | null;
  imported_at: string;
  imported_by: string | null;
  last_verified_at: string | null;
  last_synced_at: string | null;
};

type StoreSourceInsert = Omit<StoreSourceRow, "id" | "imported_at"> & {
  id?: string;
  imported_at?: string;
};

type StoreClaimRow = {
  id: string;
  created_at: string;
  store_id: string;
  claimant_name: string;
  claimant_email: string;
  claimant_role: string | null;
  business_email: string | null;
  notes: string | null;
  state: StoreClaimState;
  reviewed_at: string | null;
  reviewed_by: string | null;
  review_note: string | null;
  /** The account that made the claim; null for an anonymous one. See 20261225110000_store_signup.sql. */
  claimant_user_id: string | null;
  /** Approved by a proven address at the shop's own domain, not by an admin. */
  auto_approved: boolean;
};

export type StoreClaimInsert = Omit<
  StoreClaimRow,
  | "id"
  | "created_at"
  | "state"
  | "reviewed_at"
  | "reviewed_by"
  | "review_note"
  | "claimant_user_id"
  | "auto_approved"
> & {
  id?: string;
  created_at?: string;
  state?: StoreClaimState;
  claimant_user_id?: string | null;
};

/**
 * What an admin may change about a claim: the decision, and nothing else.
 *
 * A claimant writes the row once and never touches it again — the four
 * columns here are the review, and every one of them is set behind
 * `requireAdmin`. Insert deliberately cannot reach them, so a form post
 * cannot arrive pre-approved; this is the other half of that split, the
 * same shape `StoreUpdate` uses for `verified_at` and `tier`.
 */
type StoreClaimUpdate = {
  state?: StoreClaimState;
  reviewed_at?: string | null;
  reviewed_by?: string | null;
  review_note?: string | null;
  auto_approved?: boolean;
};

type StoreCandidateRejectionRow = {
  provider: string;
  provider_place_id: string;
  rejected_at: string;
  rejected_by: string | null;
  reason: string | null;
};

type StoreCandidateRejectionInsert = Omit<StoreCandidateRejectionRow, "rejected_at"> & {
  rejected_at?: string;
};

type PackSeriesRow = {
  slug: string;
  name: string;
  set_number: number;
  description: string;
  price_embers: number;
  slots: number;
  /** Null means unscheduled; a future instant means "not on sale yet". */
  release_at: string | null;
  /** Storage object path for the wrapper art, or null for the default. */
  art_path: string | null;
  status: "live" | "draft";
  created_at: string;
};

export type PackSeriesInsert = Omit<
  PackSeriesRow,
  "created_at" | "description" | "price_embers" | "slots" | "status" | "art_path"
> & {
  created_at?: string;
  description?: string;
  price_embers?: number;
  slots?: number;
  status?: "live" | "draft";
  art_path?: string | null;
};

export type PackSeriesItemRow = {
  series_slug: string;
  cosmetic_slug: string;
  rarity: "common" | "uncommon" | "rare" | "epic" | "legendary";
  weight: number;
};

export type PackSeriesItemInsert = Omit<PackSeriesItemRow, "rarity" | "weight"> & {
  rarity?: PackSeriesItemRow["rarity"];
  weight?: number;
};

export type CosmeticRow = {
  /** live: real. draft: exists only in the admin console. */
  status: "live" | "draft";
  slug: string;
  kind: CosmeticKind;
  name: string;
  description: string;
  cost_embers: number;
  /** A lifetime-earned floor, or null for none. */
  requires_earned: number | null;
  sort_order: number;
  /**
   * How this cosmetic is drawn. 'css' is a .cfa- rule in
   * cosmetic-art.css; 'svg' is the drawing at svg_path; 'html' is the
   * markup at html_path, drawn in a frame with scripting off; 'rive'
   * is the file at rive_path, which nothing new arrives as any more.
   * The database refuses any kind without its own art, and any kind
   * carrying somebody else's.
   */
  art_kind: "css" | "rive" | "svg" | "html";
  /** Storage object path in the avatars bucket, for a Rive cosmetic. */
  rive_path: string | null;
  /**
   * The drawing behind an SVG cosmetic: a storage object, or a
   * /-prefixed path for art that ships in the repo.
   */
  svg_path: string | null;
  /**
   * The markup behind an HTML cosmetic: a storage object, or a
   * /-prefixed path for art that ships in the repo.
   */
  html_path: string | null;
  /** Which artboard to play, or null for the file's default. */
  rive_artboard: string | null;
  /** Which state machine to run, or null for the file's default. */
  rive_state_machine: string | null;
  /** The shop's rarity (20261203090000). Absent before the migration. */
  rarity?: "common" | "uncommon" | "rare" | "epic" | "legendary";
  /** The drop it belongs to, or null. */
  drop_slug?: string | null;
  /** Its money price in US cents, on a price point, or null (20261203150000). */
  price_cents?: number | null;
  /** Whether the shop sells it (20261203170000). Off keeps it for owners. */
  in_shop?: boolean;
  /** When it opens in the shop, or null for "as soon as live" (20261216100000). */
  release_at?: string | null;
};

/**
 * Only PURCHASED cosmetics get a row. A zero-cost item is owned by
 * everybody with no row at all — see the migration's note; seeding free
 * items was the bug that left every new player with an empty wardrobe.
 */
export type PlayerCosmeticRow = {
  player_id: string;
  cosmetic_slug: string;
  acquired_at: string;
};

export type EmberReason =
  "trade" | "purchase" | "grant" | "attendance" | "reversal" | "milestone";

/** Who invited whom (20261208090000_referrals.sql). One inviter per invitee. */
export type ReferralRow = {
  id: string;
  created_at: string;
  inviter_id: string;
  invitee_id: string;
  /** "signup": named at sign-up. "later": added from Settings or a link. */
  source: "signup" | "later";
  /** When the invitee first met every rule. */
  qualified_at: string | null;
  /** When both sides were paid. */
  rewarded_at: string | null;
};

export type ReferralInsert = Pick<ReferralRow, "inviter_id" | "invitee_id"> &
  Partial<Omit<ReferralRow, "inviter_id" | "invitee_id">>;

/** One UTC day a player used cardflare (20261208090000_referrals.sql). */
export type PlayerActiveDayRow = {
  player_id: string;
  /** "YYYY-MM-DD". */
  day: string;
};

export type EmberLedgerRow = {
  id: string;
  created_at: string;
  player_id: string;
  reason: EmberReason;
  earned_delta: number;
  balance_delta: number;
  /** The idempotency key: 'trade:<id>', 'purchase:<player>:<slug>'. */
  ref: string;
  note: string | null;
};

export type PlayerShowcaseRow = {
  id: string;
  created_at: string;
  player_id: string;
  card_id: string;
  printing_id: string | null;
  position: number;
  /** This card's own dressing, or null to wear the profile's default. */
  frame_slug: string | null;
  holo_slug: string | null;
  /** The owner's caption, up to 140 characters, or null for none. */
  note: string | null;
  /**
   * This card's own catalogue border, pattern and animation. A key that
   * is absent follows the profile's equip; null is a deliberate none.
   */
  dress: Partial<Record<"border" | "pattern" | "animation", string | null>>;
};

export type PlayerShowcaseInsert = Omit<
  PlayerShowcaseRow,
  | "id"
  | "created_at"
  | "printing_id"
  | "position"
  | "frame_slug"
  | "holo_slug"
  | "note"
  | "dress"
> & {
  id?: string;
  created_at?: string;
  printing_id?: string | null;
  position?: number;
  frame_slug?: string | null;
  holo_slug?: string | null;
  note?: string | null;
  dress?: Partial<Record<"border" | "pattern" | "animation", string | null>>;
};

export type PlayerInviteRow = {
  id: string;
  created_at: string;
  email: string;
  display_name: string;
  invited_by: string | null;
  accepted_at: string | null;
  accepted_by: string | null;
};

export type PlayerInviteInsert = Omit<
  PlayerInviteRow,
  "id" | "created_at" | "accepted_at" | "accepted_by"
> & {
  id?: string;
  created_at?: string;
  accepted_at?: string | null;
  accepted_by?: string | null;
};

export type PlayerLocalRow = {
  id: string;
  created_at: string;
  player_id: string;
  store_id: string;
};

export type PlayerLocalInsert = Omit<PlayerLocalRow, "id" | "created_at"> & {
  id?: string;
  created_at?: string;
};

/** The one store a player calls home (20261224090000_player_home_store.sql). */
export type PlayerHomeStoreRow = {
  player_id: string;
  store_id: string;
  set_at: string;
};

export type PlayerHomeStoreInsert = Omit<PlayerHomeStoreRow, "set_at"> & {
  set_at?: string;
};

/**
 * A trade the player wrote down themselves, outside any room. Their
 * word only: it earns no Embers and nobody else ever reads it.
 */
export type LoggedTradeRow = {
  id: string;
  created_at: string;
  player_id: string;
  card_id: string;
  printing_id: string | null;
  quantity: number;
  /** "got": the card came to the player. "gave": it left their binder. */
  direction: "got" | "gave";
  /** The other side as an account, so a renamed partner reads under their current name. */
  partner_player_id: string | null;
  /** The other side as typed, for somebody who is not on CardFlare. */
  partner_name: string | null;
  place: string | null;
  /** A calendar date, "YYYY-MM-DD". */
  traded_on: string;
  note: string | null;
  /** What logging it did to the binders, so a delete undoes exactly that. */
  binder_changes: LoggedTradeBinderChange[];
};

/** One binder card moved by a logged trade. */
export type LoggedTradeBinderChange = {
  binder_id: string;
  card_id: string;
  printing_id: string | null;
  delta: number;
};

/**
 * How a player shows their Have list as a binder. The cards are
 * player_cards; this is the cover, the pockets per page, the front
 * card, and whether anyone may open it. Private by default.
 */
export type PlayerBinderRow = {
  player_id: string;
  is_public: boolean;
  layout: number;
  cover: string;
  front_entry_id: string | null;
  created_at: string;
  updated_at: string;
};

export type PlayerBinderInsert = Pick<PlayerBinderRow, "player_id"> &
  Partial<Omit<PlayerBinderRow, "player_id">>;

/**
 * A custom binder: a folder or showcase the player named. Never the
 * Trade binder, which is player_cards; these cards take no part in
 * matching.
 */
/**
 * A pickup: the cards a player put in one binder on one day, a Feed post
 * friends can like and comment on. Written only by the database's own
 * triggers on binder_cards and player_cards (20261129140000).
 */
/** A two-way trade offer inside a conversation (2026-12-02). */
export type TradeOfferRow = {
  id: string;
  created_at: string;
  updated_at: string;
  thread_id: string;
  proposer_id: string;
  receiver_id: string;
  turn_player_id: string;
  status: "open" | "countered" | "agreed" | "declined";
  /** Binder entries, or (since 2026-12-03) catalogue cards asked for. */
  proposer_gets: OfferLine[];
  receiver_gets: OfferLine[];
  proposer_binder_ids: string[];
  receiver_binder_ids: string[];
  note: string | null;
  round: number;
  /** The trade "We swapped" wrote for it, once said. */
  trade_id?: string | null;
};

/** A themed collection on sale for a while (the shop, 2026-12-03). */
export type ShopDropRow = {
  slug: string;
  name: string;
  tagline: string;
  starts_at: string;
  ends_at: string | null;
  position: number;
  created_at: string;
};

/** Cosmetics sold together, cheaper. */
export type ShopBundleRow = {
  slug: string;
  name: string;
  tagline: string;
  drop_slug: string | null;
  items: string[];
  price_embers: number;
  status: "live" | "draft";
  position: number;
  created_at: string;
  /** Its money price in US cents, or null. */
  price_cents?: number | null;
  /** Its own non-consumable in App Store Connect; money only with one. */
  apple_product_id?: string | null;
  /** When it opens in the shop, or null for "as soon as live" (20261216100000). */
  release_at?: string | null;
};

export type PlayerWishlistRow = {
  player_id: string;
  cosmetic_slug: string;
  created_at: string;
};

export type CosmeticGiftRow = {
  id: string;
  created_at: string;
  from_player_id: string;
  to_player_id: string;
  cosmetic_slug: string;
  note: string | null;
  seen_at: string | null;
};

/** Embers bought with money. provider_ref is unique: credited once. */
export type EmberPurchaseRow = {
  id: string;
  created_at: string;
  player_id: string;
  provider: "apple" | "stripe";
  provider_ref: string;
  pack_id: string;
  embers: number;
  amount_cents: number | null;
  currency: string | null;
  environment: string | null;
  refunded_at: string | null;
};

/** A cosmetic or a bundle bought with money. provider_ref is unique. */
export type CosmeticPurchaseRow = {
  id: string;
  created_at: string;
  player_id: string;
  provider: "apple" | "stripe";
  provider_ref: string;
  cosmetic_slug: string | null;
  bundle_slug: string | null;
  granted: string[];
  amount_cents: number | null;
  currency: string | null;
  environment: string | null;
  refunded_at: string | null;
};

/** A card a confirmed trade moved out of, or offers into, a binder. */
export type TradeBinderMoveRow = {
  id: string;
  created_at: string;
  trade_id: string;
  player_id: string;
  kind: "out" | "in";
  card_id: string;
  printing_id: string | null;
  quantity: number;
  binder_id: string | null;
  done_at: string | null;
  undone_at: string | null;
  closed_at: string | null;
};

/** What one trade changed for a card its receiver was looking for. */
export type TradeClosureEffects = {
  /** Copies counted on each hunt line. */
  requests?: { id: string; copies: number }[];
  /** Copies counted on each loose Flare. */
  flares?: { id: string; copies: number }[];
  /** Flares the trade closed as traded. */
  closed?: string[];
  /** Copies taken off a saved want that stays. */
  want?: { id: string; copies: number };
  /** A saved want that was cleared, as it stood. */
  cleared?: { quantity: number; note: string | null; deck_label: string | null };
};

/** A card a chat trade took off its receiver's Flares. */
export type TradeClosureRow = {
  id: string;
  created_at: string;
  trade_id: string;
  player_id: string;
  card_id: string;
  printing_id: string | null;
  copies: number;
  effects: TradeClosureEffects;
  undone_at: string | null;
  closed_at: string | null;
};

export type SupportThreadRow = {
  id: string;
  player_id: string;
  queue: "support" | "suggestions";
  status: "open" | "resolved";
  created_at: string;
  last_message_at: string;
  resolved_at: string | null;
  resolved_by: string | null;
};

export type SupportMessageRow = {
  id: string;
  thread_id: string;
  created_at: string;
  from_staff: boolean;
  sender_player_id: string | null;
  body: string;
  reason: string | null;
  context: Record<string, unknown> | null;
  read_at: string | null;
};

/** One conversation between a player and a store (20261225090000_store_inbox.sql). */
export type StoreThreadRow = {
  id: string;
  store_id: string;
  player_id: string;
  created_at: string;
  last_message_at: string;
};

export type StoreThreadInsert = Pick<StoreThreadRow, "store_id" | "player_id"> &
  Partial<Omit<StoreThreadRow, "store_id" | "player_id">>;

/** One line in it: the player's, or the store's (any of its staff). */
export type StoreMessageRow = {
  id: string;
  thread_id: string;
  created_at: string;
  from_store: boolean;
  /** The staff auth user behind a store line; null for the player's. */
  sender_user_id: string | null;
  body: string;
  read_at: string | null;
};

export type StoreMessageInsert = Pick<StoreMessageRow, "thread_id" | "body"> &
  Partial<Omit<StoreMessageRow, "thread_id" | "body">>;

export type BinderPickupRow = {
  id: string;
  player_id: string;
  /** Null is the Trade binder (player_cards). */
  binder_id: string | null;
  day: string;
  card_ids: string[];
  created_at: string;
  updated_at: string;
};

export type BinderRow = {
  id: string;
  player_id: string;
  name: string;
  cover: string;
  layout: number;
  is_public: boolean;
  /** Up for trade: public, and its cards are on the Have list. Off = private. */
  for_trade: boolean;
  position: number;
  front_card_id: string | null;
  /** The short link: cardflare.gg/b/<share_code>. */
  share_code: string | null;
  created_at: string;
  updated_at: string;
};

export type BinderInsert = Pick<BinderRow, "player_id" | "name"> &
  Partial<Omit<BinderRow, "player_id" | "name">>;

/** One card in a custom binder. */
export type BinderCardRow = {
  id: string;
  binder_id: string;
  card_id: string;
  printing_id: string | null;
  quantity: number;
  note: string | null;
  position: number | null;
  created_at: string;
};

export type BinderCardInsert = Pick<BinderCardRow, "binder_id" | "card_id"> &
  Partial<Omit<BinderCardRow, "binder_id" | "card_id">>;

/** One player hiding another. Never announced. */
export type PlayerBlockRow = {
  blocker_id: string;
  blocked_id: string;
  created_at: string;
};

export type PlayerBlockInsert = Omit<PlayerBlockRow, "created_at"> & {
  created_at?: string;
};

/** A player telling the admins something is wrong. */
export type PlayerReportRow = {
  id: string;
  created_at: string;
  reporter_id: string;
  target_kind: "post" | "player" | "thread" | "comment";
  target_id: string;
  target_player_id: string | null;
  reason: "spam" | "scam" | "harassment" | "other";
  note: string | null;
  /** A reported comment's words, kept after the comment is deleted. */
  target_excerpt: string | null;
  status: "open" | "resolved";
  resolved_at: string | null;
  resolved_by: string | null;
};

export type PlayerReportInsert = Omit<
  PlayerReportRow,
  | "id"
  | "created_at"
  | "status"
  | "resolved_at"
  | "resolved_by"
  | "note"
  | "target_player_id"
  | "target_excerpt"
> & {
  id?: string;
  created_at?: string;
  status?: "open" | "resolved";
  resolved_at?: string | null;
  resolved_by?: string | null;
  note?: string | null;
  target_excerpt?: string | null;
  target_player_id?: string | null;
};

/** An admin's verdict on one card after reading it against the real one. */
export type CardSpotCheckRow = {
  card_id: string;
  verdict: "ok" | "wrong";
  note: string | null;
  checked_at: string;
  checked_by: string | null;
};

export type CardSpotCheckInsert = Omit<
  CardSpotCheckRow,
  "checked_at" | "note" | "checked_by"
> & {
  checked_at?: string;
  note?: string | null;
  checked_by?: string | null;
};

export type LoggedTradeInsert = Omit<
  LoggedTradeRow,
  | "id"
  | "created_at"
  | "printing_id"
  | "partner_player_id"
  | "partner_name"
  | "place"
  | "note"
  | "binder_changes"
> & {
  id?: string;
  created_at?: string;
  printing_id?: string | null;
  partner_player_id?: string | null;
  partner_name?: string | null;
  place?: string | null;
  note?: string | null;
  binder_changes?: LoggedTradeBinderChange[];
};

/**
 * A notice from cardflare, shown on the Feed.
 *
 * The only authored thing on a screen that is otherwise entirely
 * derived, and not a player: it wears the mark, cannot be followed, and
 * has to say when it stops being true.
 */
export type AnnouncementRow = {
  id: string;
  created_at: string;
  created_by: string | null;
  headline: string;
  body: string;
  link_label: string | null;
  /** A path on our own origin, or null. Off-origin links are refused in SQL. */
  link_href: string | null;
  starts_at: string;
  /** Required, with no default: a notice with no end date is how a feed rots. */
  expires_at: string;
};

export type AnnouncementInsert = Omit<
  AnnouncementRow,
  "id" | "created_at" | "starts_at"
> & {
  id?: string;
  created_at?: string;
  starts_at?: string;
};

/**
 * One television in a shop, and the read-only token it authenticates
 * with. See supabase/migrations/20260922090000_event_hub.sql.
 */
export type EventHubDisplayRow = {
  id: string;
  created_at: string;
  updated_at: string;
  store_id: string;
  created_by: string | null;
  name: string;
  night_title: string | null;
  /** The read-only display identifier. Never leaves the server as a value. */
  token: string;
  layout: string;
  announcement: string | null;
  show_flares: boolean;
  show_qr: boolean;
  sound_enabled: boolean;
  /** No timer on the screen: the clock, the way in and the idle panels. */
  idle_mode: boolean;
  /** Which idle panels rotate: nights, wanted, trades, posts. */
  idle_panels: string[];
};

/** Everything the table defaults is optional here, and only `store_id` is not. */
export type EventHubDisplayInsert = Pick<EventHubDisplayRow, "store_id"> &
  Partial<Omit<EventHubDisplayRow, "store_id">>;

/**
 * One tournament on one display.
 *
 * No countdown value is stored — only what a person decided and when.
 * `src/lib/event-hub/timer.ts` does the arithmetic.
 */
export type EventHubTimerRow = {
  id: string;
  created_at: string;
  updated_at: string;
  display_id: string;
  position: number;
  game: string;
  event_name: string;
  round: number | null;
  format: string | null;
  bracket: string;
  preset_id: string;
  /** Null is a deliberate "untimed", not a missing value. */
  duration_seconds: number | null;
  status: string;
  started_at: string | null;
  paused_at: string | null;
  remaining_ms_when_paused: number | null;
  overtime_started_at: string | null;
  /** Null in overtime means the procedure counts turns, not seconds. */
  overtime_duration_seconds: number | null;
  overtime_turn: number;
  rules_dismissed: boolean;
  /** The procedure card at time is opt-in; the clock is the default. */
  beginner_mode: boolean;
  /** Auto Mode: the between-rounds countdown runs this tournament. */
  auto_mode: boolean;
  /** Whether zero starts the next round, or waits for a person. */
  auto_start: boolean;
  /** The between-rounds window, in seconds. */
  intermission_seconds: number;
  /** Every +2 MIN and held span, folded into one number. */
  intermission_extended_ms: number;
  /** Set while the organizer has pressed HOLD. */
  auto_held_at: string | null;
  /** Who last pressed a control, for the other organizer's screen. */
  controlled_by: string | null;
  controlled_at: string | null;
  /** When time was called by hand — can beat the clock. */
  time_called_at: string | null;
};

export type EventHubTimerInsert = Pick<
  EventHubTimerRow,
  "display_id" | "game" | "event_name" | "preset_id"
> &
  Partial<Omit<EventHubTimerRow, "display_id" | "game" | "event_name" | "preset_id">>;

/** One meaningful Auto Mode transition. Never a tick, never a poll. */
export type EventHubTimerLogRow = {
  id: string;
  created_at: string;
  timer_id: string;
  kind: string;
  detail: string | null;
};

export type EventHubTimerLogInsert = Pick<EventHubTimerLogRow, "timer_id" | "kind"> &
  Partial<Omit<EventHubTimerLogRow, "timer_id" | "kind">>;

export type PlayerWantRow = {
  id: string;
  created_at: string;
  player_id: string;
  card_id: string;
  printing_id: string | null;
  quantity: number;
  note: string | null;
  /** The hunt this want belongs to, so it re-posts as a folder. */
  deck_label: string | null;
};

export type PlayerWantInsert = Omit<
  PlayerWantRow,
  "id" | "created_at" | "deck_label" | "note"
> & {
  id?: string;
  created_at?: string;
  deck_label?: string | null;
  /* Optional, so an upsert can leave an existing note alone. */
  note?: string | null;
};

/**
 * A Packed tick on a night's What to bring checklist. The list itself
 * is derived at read time; this is the one fact the player adds.
 */
export type NightPackingRow = {
  event_id: string;
  player_id: string;
  card_id: string;
  packed_at: string;
};

export type NightPackingInsert = Omit<NightPackingRow, "packed_at"> & {
  packed_at?: string;
};

/** A binder a player says they are bringing to one Night: a pointer, not a copy. */
export type NightBinderRow = {
  event_id: string;
  binder_id: string;
  player_id: string;
  /** Shown to this Night's attendees although the binder is private. */
  event_only: boolean;
  created_at: string;
};

export type NightBinderInsert = Omit<NightBinderRow, "created_at" | "event_only"> & {
  event_only?: boolean;
  created_at?: string;
};

export type PlayerCollectionRow = {
  id: string;
  created_at: string;
  player_id: string;
  card_id: string;
  /** Null when the import could not prove which printing the copies are. */
  printing_id: string | null;
  quantity: number;
};

export type PlayerCollectionInsert = Omit<PlayerCollectionRow, "id" | "created_at"> & {
  id?: string;
  created_at?: string;
};

/** The page scanner's one row of settings. See scanner_settings. */
export type ScannerSettingsRow = {
  id: number;
  mode: "anthropic" | "openai" | "hybrid";
  auto_accept: number;
  review_floor: number;
  page_cap_cents: number;
  /** USD per million tokens, {model: [input, output, cached]}. */
  prices: Record<string, number[]>;
  updated_at: string;
  updated_by: string | null;
};
export type ScannerSettingsInsert = Partial<ScannerSettingsRow>;

/** What a model read off one card picture, by the picture's hash. */
export type ScanRecognitionRow = {
  hash: string;
  provider: string;
  model: string;
  prompt_version: number;
  read: unknown;
  created_at: string;
};
export type ScanRecognitionInsert = Omit<ScanRecognitionRow, "created_at"> & {
  created_at?: string;
};

/** One scan's calls, tokens, cost and outcome. See scan_runs. */
export type ScanRunRow = {
  id: number;
  created_at: string;
  player_id: string | null;
  page_scan_id: string | null;
  kind: "page" | "card" | "pocket" | "benchmark";
  mode: string;
  calls: unknown;
  cards: number;
  retries: number;
  cents: number;
  ms: number;
  matched: number;
  review: number;
  unrecognized: number;
  empty: number;
  corrections: number | null;
  detect_method: string | null;
};
export type ScanRunInsert = Omit<ScanRunRow, "id" | "created_at" | "corrections"> & {
  corrections?: number | null;
};

/** An admin's labelled scanner test photo and each mode's result. */
export type ScanBenchmarkRow = {
  id: string;
  created_at: string;
  created_by: string | null;
  label: string;
  runs: unknown;
  truth: unknown;
};
export type ScanBenchmarkInsert = Partial<
  Omit<ScanBenchmarkRow, "id" | "created_at">
> & {
  id?: string;
};

/** A scanned-page placement already made, by key. */
export type BinderScanPlacementRow = {
  key: string;
  binder_id: string;
  result: unknown;
  created_at: string;
};

/** One binder page waiting to be read or checked. See page_scans. */
export type PageScanRow = {
  id: string;
  player_id: string;
  binder_id: string;
  batch_id: string;
  page_number: number;
  status: "queued" | "reading" | "ready" | "failed";
  attempts: number;
  /** framed: the app cut the photo at its on-screen guide (builds before scanner v2). */
  photos: { page: string; pockets: (string | null)[]; framed?: boolean };
  result: unknown;
  error: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  notified_at: string | null;
  closed_at: string | null;
  /** Where the page and its pockets were found (page-vision.ts). */
  vision: unknown;
};

type PageScanDefaults =
  | "id"
  | "status"
  | "attempts"
  | "result"
  | "error"
  | "created_at"
  | "started_at"
  | "finished_at"
  | "notified_at"
  | "closed_at"
  | "vision";

export type PageScanInsert = Omit<PageScanRow, PageScanDefaults> &
  Partial<Pick<PageScanRow, PageScanDefaults>>;

/** One free single-card scan, for the ten-a-day count. */
export type CardScanRow = {
  id: number;
  player_id: string;
  created_at: string;
};

export type CardScanInsert = Pick<CardScanRow, "player_id"> &
  Partial<Pick<CardScanRow, "created_at">>;

export type NotificationRow = {
  id: string;
  created_at: string;
  player_id: string;
  kind:
    | "offer-received"
    | "trade-confirmed"
    | "early-board"
    | "board-open"
    | "new-follower"
    | "room-flare"
    | "message-received"
    | "nearby-match"
    | "post-comment"
    | "store-post"
    | "night-match"
    | "night-reminder"
    | "pages-ready"
    | "support-reply"
    | "support-new"
    | "referral-reward"
    | "gift-received"
    | "store-reply"
    | "nearby-digest";
  title: string;
  body: string | null;
  /** A site-relative path (the room to open), never an absolute URL. */
  url: string | null;
  dedupe_key: string | null;
  read_at: string | null;
  emailed_at: string | null;
  /**
   * The player who did the thing, when it was a person: the follower,
   * the responder, the poster, the sender. Null for a board opening.
   * What lets the inbox lead with a face the way Instagram's does.
   */
  actor_id: string | null;
  /**
   * What a row draws beyond its words (20261226130000): the daily
   * digest's { count, line, faceIds }. Null for every other notice.
   */
  meta: { count: number; line: string; faceIds: string[] } | null;
};

export type NotificationInsert = Omit<
  NotificationRow,
  | "id"
  | "created_at"
  | "body"
  | "url"
  | "dedupe_key"
  | "read_at"
  | "emailed_at"
  | "actor_id"
  | "meta"
> & {
  id?: string;
  created_at?: string;
  body?: string | null;
  url?: string | null;
  dedupe_key?: string | null;
  read_at?: string | null;
  actor_id?: string | null;
  emailed_at?: string | null;
  meta?: NotificationRow["meta"];
};

export type PlayerDeviceRow = {
  id: string;
  created_at: string;
  player_id: string;
  platform: "ios" | "android" | "web";
  push_token: string;
  last_seen_at: string;
};

/** A ticket Expo handed back for one push to one device, until its receipt is read. */
export type PushTicketRow = {
  id: string;
  created_at: string;
  ticket_id: string;
  device_id: string;
};

export type PushTicketInsert = Omit<PushTicketRow, "id" | "created_at"> & {
  id?: string;
  created_at?: string;
};

export type PlayerDeviceInsert = Omit<
  PlayerDeviceRow,
  "id" | "created_at" | "last_seen_at"
> & { id?: string; created_at?: string; last_seen_at?: string };

export type PlayerCollectionSyncRow = {
  player_id: string;
  synced_at: string;
  lines_seen: number;
  cards_matched: number;
  lines_unmatched: number;
};

export type PlayerCollectionSyncInsert = Omit<PlayerCollectionSyncRow, "synced_at"> & {
  synced_at?: string;
};

export type PlayerSessionInsert = Omit<
  PlayerSessionRow,
  "id" | "created_at" | "last_seen_at" | "player_id"
> & {
  id?: string;
  created_at?: string;
  last_seen_at?: string;
  player_id?: string | null;
};

export type AdminUserRow = {
  user_id: string;
  created_at: string;
  note: string | null;
};

/**
 * `Update` defaults to a partial insert, and stores override it.
 *
 * Verification must be unreachable from a CREATE - nothing that makes a
 * store may decide it is verified - which is why `StoreInsert` types
 * those columns as `never`. But an admin action has to be able to set
 * them, and a partial of that insert cannot. So the update shape is its
 * own parameter: the ban stays where it belongs, on creation, instead of
 * being loosened everywhere to unblock one screen.
 */
type Table<Row, Insert, Update = Partial<Insert>> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type SubscriptionRow = {
  id: string;
  created_at: string;
  updated_at: string;
  tier: "pro" | "ultra" | "max";
  player_id: string | null;
  store_id: string | null;
  source: "stripe" | "apple";
  status: "active" | "trialing" | "past_due" | "canceled";
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  apple_original_transaction_id: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
};

export type SubscriptionInsert = Omit<
  SubscriptionRow,
  | "id"
  | "created_at"
  | "updated_at"
  | "player_id"
  | "store_id"
  | "stripe_customer_id"
  | "stripe_subscription_id"
  | "apple_original_transaction_id"
  | "current_period_end"
  | "cancel_at_period_end"
> & {
  id?: string;
  player_id?: string | null;
  store_id?: string | null;
  stripe_customer_id?: string | null;
  stripe_subscription_id?: string | null;
  apple_original_transaction_id?: string | null;
  current_period_end?: string | null;
  cancel_at_period_end?: boolean;
  updated_at?: string;
};

/* Prices kept from Scrydex (20261221090000_card_prices.sql). */
export type CardPriceRow = {
  card_id: string;
  set_key: string | null;
  state: "ok" | "none";
  printings: unknown;
  market: number | null;
  fetched_at: string;
  asked_at: string | null;
};
export type CardPriceInsert = Partial<CardPriceRow> &
  Pick<CardPriceRow, "card_id" | "state">;
export type CardPriceHistoryRow = {
  card_id: string;
  series: unknown;
  full_length: boolean;
  fetched_at: string;
};
export type CardPriceHistoryInsert = Partial<CardPriceHistoryRow> &
  Pick<CardPriceHistoryRow, "card_id">;
export type ScrydexSpendRow = { day: string; kind: string; credits: number };

/** One card's opens on one day: the game hubs' "most searched". */
export type CardOpensDailyRow = {
  card_id: string;
  day: string;
  opens: number;
};
export type CardOpensDailyInsert = {
  card_id: string;
  day?: string;
  opens?: number;
};

export type Database = {
  public: {
    Tables: {
      waitlist_signups: Table<WaitlistSignupRow, WaitlistSignupInsert>;
      stores: Table<StoreRow, StoreInsert, StoreUpdate>;
      store_members: Table<StoreMemberRow, StoreMemberInsert>;
      store_invites: Table<StoreInviteRow, StoreInviteInsert>;
      admin_users: Table<AdminUserRow, Partial<AdminUserRow>>;
      player_sessions: Table<PlayerSessionRow, PlayerSessionInsert>;
      flare_threads: Table<FlareThreadRow, FlareThreadInsert>;
      flare_messages: Table<FlareMessageRow, FlareMessageInsert>;
      player_session_tokens: Table<PlayerSessionTokenRow, PlayerSessionTokenInsert>;
      events: Table<EventRow, EventInsert>;
      event_participants: Table<EventParticipantRow, EventParticipantInsert>;
      flares: Table<FlareRow, FlareInsert>;
      flare_responses: Table<FlareResponseRow, FlareResponseInsert>;
      flare_posts: Table<FlarePostRow, FlarePostInsert>;
      hunts: Table<HuntRow, HuntInsert>;
      hunt_requests: Table<HuntRequestRow, HuntRequestInsert>;
      flare_post_likes: Table<FlarePostLikeRow, FlarePostLikeInsert>;
      flare_post_comments: Table<FlarePostCommentRow, FlarePostCommentInsert>;
      trades: Table<TradeRow, TradeInsert>;
      logged_trades: Table<LoggedTradeRow, LoggedTradeInsert>;
      card_spot_checks: Table<CardSpotCheckRow, CardSpotCheckInsert>;
      player_blocks: Table<PlayerBlockRow, PlayerBlockInsert>;
      player_binders: Table<PlayerBinderRow, PlayerBinderInsert>;
      binders: Table<BinderRow, BinderInsert>;
      binder_cards: Table<BinderCardRow, BinderCardInsert>;
      binder_pickups: Table<BinderPickupRow, never>;
      trade_offers: Table<
        TradeOfferRow,
        Partial<TradeOfferRow> & {
          thread_id: string;
          proposer_id: string;
          receiver_id: string;
          turn_player_id: string;
        },
        Partial<TradeOfferRow>
      >;
      shop_drops: Table<
        ShopDropRow,
        Partial<ShopDropRow> & Pick<ShopDropRow, "slug" | "name">
      >;
      shop_bundles: Table<
        ShopBundleRow,
        Partial<ShopBundleRow> &
          Pick<ShopBundleRow, "slug" | "name" | "items" | "price_embers">
      >;
      player_wishlist: Table<
        PlayerWishlistRow,
        Partial<PlayerWishlistRow> &
          Pick<PlayerWishlistRow, "player_id" | "cosmetic_slug">
      >;
      cosmetic_gifts: Table<
        CosmeticGiftRow,
        Partial<CosmeticGiftRow> &
          Pick<CosmeticGiftRow, "from_player_id" | "to_player_id" | "cosmetic_slug">
      >;
      ember_purchases: Table<
        EmberPurchaseRow,
        Partial<EmberPurchaseRow> &
          Pick<
            EmberPurchaseRow,
            "player_id" | "provider" | "provider_ref" | "pack_id" | "embers"
          >
      >;
      cosmetic_purchases: Table<
        CosmeticPurchaseRow,
        Partial<CosmeticPurchaseRow> &
          Pick<CosmeticPurchaseRow, "player_id" | "provider" | "provider_ref">
      >;
      trade_binder_moves: Table<
        TradeBinderMoveRow,
        Partial<TradeBinderMoveRow> &
          Pick<
            TradeBinderMoveRow,
            "trade_id" | "player_id" | "kind" | "card_id" | "quantity"
          >,
        Partial<TradeBinderMoveRow>
      >;
      trade_closures: Table<
        TradeClosureRow,
        Partial<TradeClosureRow> &
          Pick<TradeClosureRow, "trade_id" | "player_id" | "card_id" | "copies">,
        Partial<TradeClosureRow>
      >;
      support_threads: Table<
        SupportThreadRow,
        Partial<SupportThreadRow> & {
          player_id: string;
          queue: SupportThreadRow["queue"];
        },
        Partial<SupportThreadRow>
      >;
      support_messages: Table<
        SupportMessageRow,
        Partial<SupportMessageRow> & { thread_id: string; body: string },
        Partial<SupportMessageRow>
      >;
      store_threads: Table<StoreThreadRow, StoreThreadInsert, Partial<StoreThreadRow>>;
      store_messages: Table<
        StoreMessageRow,
        StoreMessageInsert,
        Partial<StoreMessageRow>
      >;
      player_reports: Table<PlayerReportRow, PlayerReportInsert>;
      shows: Table<ShowRow, ShowInsert>;
      show_vendors: Table<ShowVendorRow, ShowVendorInsert>;
      vendor_inventory: Table<VendorInventoryRow, VendorInventoryInsert>;
      store_singles: Table<StoreSingleRow, StoreSingleInsert>;
      store_singles_syncs: Table<StoreSinglesSyncRow, StoreSinglesSyncInsert>;
      players: Table<PlayerRow, PlayerInsert>;
      player_follows: Table<PlayerFollowRow, PlayerFollowInsert>;
      player_packs: Table<PlayerPackRow, PlayerPackInsert>;
      player_pack_pity: Table<PlayerPackPityRow, PlayerPackPityRow>;
      cosmetics: Table<CosmeticRow, CosmeticRow>;
      player_equips: Table<PlayerEquipRow, PlayerEquipInsert>;
      pack_series: Table<PackSeriesRow, PackSeriesInsert>;
      store_sources: Table<StoreSourceRow, StoreSourceInsert>;
      store_claims: Table<StoreClaimRow, StoreClaimInsert, StoreClaimUpdate>;
      store_candidate_rejections: Table<
        StoreCandidateRejectionRow,
        StoreCandidateRejectionInsert
      >;
      player_games: Table<PlayerGameRow, PlayerGameInsert>;
      referrals: Table<ReferralRow, ReferralInsert>;
      player_active_days: Table<PlayerActiveDayRow, PlayerActiveDayRow>;
      pack_series_items: Table<PackSeriesItemRow, PackSeriesItemInsert>;
      player_cosmetics: Table<
        PlayerCosmeticRow,
        Omit<PlayerCosmeticRow, "acquired_at"> & { acquired_at?: string }
      >;
      ember_ledger: Table<EmberLedgerRow, EmberLedgerRow>;
      player_showcase: Table<PlayerShowcaseRow, PlayerShowcaseInsert>;
      player_invites: Table<PlayerInviteRow, PlayerInviteInsert>;
      player_wants: Table<PlayerWantRow, PlayerWantInsert>;
      night_packing: Table<NightPackingRow, NightPackingInsert>;
      night_binders: Table<NightBinderRow, NightBinderInsert>;
      player_locals: Table<PlayerLocalRow, PlayerLocalInsert>;
      player_home_store: Table<PlayerHomeStoreRow, PlayerHomeStoreInsert>;
      announcements: Table<AnnouncementRow, AnnouncementInsert>;
      event_hub_displays: Table<EventHubDisplayRow, EventHubDisplayInsert>;
      event_hub_timers: Table<EventHubTimerRow, EventHubTimerInsert>;
      store_games: Table<StoreGameRow, StoreGameRow>;
      store_posts: Table<StorePostRow, StorePostInsert, StorePostUpdate>;
      store_case_picks: Table<StoreCasePickRow, StoreCasePickRow>;
      event_hub_timer_log: Table<EventHubTimerLogRow, EventHubTimerLogInsert>;
      notifications: Table<NotificationRow, NotificationInsert>;
      page_scans: Table<PageScanRow, PageScanInsert>;
      card_scans: Table<CardScanRow, CardScanInsert>;
      scanner_settings: Table<ScannerSettingsRow, ScannerSettingsInsert>;
      scan_recognitions: Table<ScanRecognitionRow, ScanRecognitionInsert>;
      scan_runs: Table<ScanRunRow, ScanRunInsert>;
      scan_benchmarks: Table<ScanBenchmarkRow, ScanBenchmarkInsert>;
      binder_scan_placements: Table<BinderScanPlacementRow, BinderScanPlacementRow>;
      subscriptions: Table<SubscriptionRow, SubscriptionInsert>;
      player_devices: Table<PlayerDeviceRow, PlayerDeviceInsert>;
      push_tickets: Table<PushTicketRow, PushTicketInsert>;
      player_collection: Table<PlayerCollectionRow, PlayerCollectionInsert>;
      player_collection_syncs: Table<
        PlayerCollectionSyncRow,
        PlayerCollectionSyncInsert
      >;
      player_cards: Table<PlayerCardRow, PlayerCardInsert>;
      cards: Table<CardRow, CardInsert>;
      card_printings: Table<CardPrintingRow, CardPrintingInsert>;
      card_aliases: Table<CardAliasRow, CardAliasInsert>;
      card_sync_runs: Table<CardSyncRunRow, CardSyncRunInsert>;
      card_sync_failures: Table<CardSyncFailureRow, CardSyncFailureInsert>;
      card_opens_daily: Table<CardOpensDailyRow, CardOpensDailyInsert>;
      card_prices: Table<CardPriceRow, CardPriceInsert>;
      card_price_history: Table<CardPriceHistoryRow, CardPriceHistoryInsert>;
      scrydex_spend: Table<ScrydexSpendRow, ScrydexSpendRow>;
    };
    Views: Record<string, never>;
    Functions: {
      count_scrydex: {
        Args: { p_kind: string; p_credits: number };
        Returns: undefined;
      };
      /* Game hubs (20261126090000_game_hubs.sql). */
      bump_card_open: { Args: { p_card: string }; Returns: undefined };
      game_hub_opened: {
        Args: { p_game: string; p_days: number; p_limit: number };
        Returns: { card_id: string; total: number }[];
      };
      game_hub_hunted: {
        Args: { p_game: string; p_limit: number };
        Returns: { card_id: string; total: number }[];
      };
      search_cards: {
        Args: {
          search_query: string;
          result_limit?: number;
          filter_set_code?: string | null;
          filter_card_type?: string | null;
          filter_color?: string | null;
          filter_game?: string | null;
        };
        Returns: CardSearchRow[];
      };
      /* Folds one player session into another — binder, Flares, offers,
         memberships and trades — collapsing duplicates rather than failing
         on them. The source's token survives as an alias, so the device
         holding it is not signed out. */
      merge_player_sessions: {
        Args: { source: string; target: string };
        Returns: undefined;
      };
      /* Both return false rather than raising when the movement is
         refused — a repeated ref, or a balance that cannot cover it. */
      award_embers: {
        Args: {
          target_player: string;
          amount: number;
          award_reason: EmberReason;
          award_ref: string;
          award_note?: string | null;
        };
        Returns: boolean;
      };
      /* Balance only, never the badge: an admin gift is not a trade. */
      /* Pays a referral to both sides, once, under the inviter's monthly
         limit (20261208090000_referrals.sql). */
      pay_referral: {
        Args: { target_referral: string; amount: number; monthly_cap: number };
        Returns: "paid" | "already" | "capped" | "not-qualified" | "missing";
      };
      grant_embers: {
        Args: {
          target_player: string;
          amount: number;
          grant_ref: string;
          grant_note?: string | null;
        };
        Returns: boolean;
      };
      spend_embers: {
        Args: {
          target_player: string;
          cost: number;
          spend_ref: string;
          spend_note?: string | null;
        };
        Returns: boolean;
      };
      reverse_embers: {
        Args: {
          target_player: string;
          amount: number;
          reversal_ref: string;
          reversal_note?: string | null;
        };
        Returns: boolean;
      };
      card_sets_by_name: {
        Args: { p_game: string; p_names: string[] };
        Returns: { set_code: string; set_name: string }[];
      };
      binder_place_card: {
        Args: { p_binder: string; p_entry: string; p_pocket: number };
        Returns: undefined;
      };
      /* A scanned page into a binder, in one transaction. */
      binder_place_scanned: {
        Args: {
          p_binder: string;
          p_cards: { pocket: number; card_id: string; printing_id: string | null }[];
          p_mode: "skip" | "ask" | "replace";
          p_key: string | null;
        };
        Returns: unknown;
      };
      binder_save_order: {
        Args: { p_binder: string; p_ids: string[] };
        Returns: undefined;
      };
      /* Moves one binder card by a delta; returns the change actually made. */
      binder_card_adjust: {
        Args: {
          p_binder: string;
          p_card: string;
          p_printing: string | null;
          p_delta: number;
        };
        Returns: number;
      };
      /* A want's plus/minus; the new quantity, or null when not theirs. */
      player_want_adjust: {
        Args: { p_want: string; p_player: string; p_delta: number };
        Returns: number | null;
      };
      /* One hit against a key in its current fixed window, shared by
         every instance. See src/lib/rate-limit.ts. */
      rate_limit_hit: {
        Args: { p_key: string; p_window_ms: number };
        Returns: { hits: number; resets_at: string }[];
      };
      catalog_sets: {
        Args: Record<string, never>;
        Returns: {
          game: string;
          set_code: string | null;
          set_name: string | null;
          cards: number;
        }[];
      };
    };
    Enums: {
      waitlist_user_type: UserType;
      waitlist_status: WaitlistStatus;
      store_status: StoreStatus;
      store_role: StoreRole;
      event_status: EventStatus;
      flare_status: FlareStatus;
      game: Game;
      sync_status: SyncStatus;
      sync_mode: SyncMode;
    };
    CompositeTypes: Record<string, never>;
  };
};
