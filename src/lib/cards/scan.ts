import "server-only";

import { normalizeName } from "@/lib/cards/domain";
import {
  type ScanRead,
  type ScanRefusal,
  type ScanTraits,
  FREE_SCANS,
  PRO_SCANS_PER_MONTH,
  SCAN_DEMO_READY,
  SCAN_MATCHES,
  SCAN_MAX_BYTES,
  POCKETS_PER_PAGE,
  collectorValue,
  compactCode,
  narrowByTraits,
  photoType,
  rankScan,
  scanScore,
  suggestedPrinting,
} from "@/lib/cards/scan-rules";

/* Kept importable from here for the routes and jobs that read photos. */
export { photoType };
import type { CardResult } from "@/lib/cards/schema";
import { cardResultsByIds, searchCards } from "@/lib/cards/search";
import { recogniseCard, visionConfigured } from "@/lib/cards/scrydex-vision";
import { checkRateLimit } from "@/lib/rate-limit";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import { tierAllows } from "@/lib/tiers";

/**
 * The card scanner, server side: who may scan, how many, and the card a
 * photo shows.
 *
 * Scrydex Vision names the card: it matches the photo against every
 * card's picture (scrydex-vision.ts), and our catalogue must hold the
 * card it names. The AI readers that read the printed text are no longer
 * asked (the founder, 2026-11-28: "our AI reader was abysmal even after
 * trying so many different models"). The player confirms before
 * anything goes in a binder, so an unsure match is a guess they can see
 * and decline.
 *
 * Each card costs Scrydex credits, so each account has an allowance:
 * three free scans, once, or 300 a month on Pro (scan-rules.ts). The
 * photo is sent and dropped; only Scrydex's answer is kept, by the
 * photo's hash, so the same photo is never paid for twice.
 */

/** Whether the scanner can run at all: Scrydex, and somewhere to look cards up. */
export function scannerConfigured(): boolean {
  return visionConfigured();
}

/**
 * The key, with any whitespace taken out. A real key never holds a space
 * or a line break, and one pasted into Vercel across several lines was
 * refused before it left the server: a line break is not allowed in a
 * request header.
 */
export function scannerKey(): string {
  return (process.env.ANTHROPIC_API_KEY ?? "").replace(/\s+/g, "");
}

/**
 * An error's sentence with anything shaped like a key blanked out. The
 * founder's first failed scan logged the whole key: the runtime quotes a
 * header it refuses, word for word. Nothing logged here may do that.
 */
export function withoutKeys(text: string): string {
  return (
    text
      .replace(/sk-ant-[A-Za-z0-9_\-\s]+/g, "sk-ant-[hidden]")
      /* OpenAI's keys too: sk-, sk-proj-, sk-svcacct-, and a bearer header. */
      .replace(/sk-(?!ant-\[hidden\])[A-Za-z0-9_-]{16,}/g, "sk-[hidden]")
      .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, "Bearer [hidden]")
  );
}

/**
 * Open to everyone, or admins only. Admins tried it first; setting
 * CARD_SCANNER_OPEN (or the older CARD_SCANNER_FOR_PRO) to "on" in Vercel
 * opens it with no code change: single cards free up to ten a day,
 * unlimited and whole pages for Pro.
 */
function scannerOpen(): boolean {
  return (
    process.env.CARD_SCANNER_OPEN === "on" || process.env.CARD_SCANNER_FOR_PRO === "on"
  );
}

/**
 * What a player may scan. `singles` is "on", "used-up" (the free scans,
 * or the month's, are gone) or null (nothing drawn); `singlesLeft` is the
 * free scans left, null when there is no free allowance; `pages` is
 * "on", the door to Pro, or null; `monthLeft` is a Pro account's scans
 * left in thirty days, null when there is no monthly allowance. Never a
 * button that cannot work.
 */
export interface ScanRights {
  singles: "on" | "used-up" | null;
  singlesLeft: number | null;
  pages: "on" | "pro-door" | null;
  monthLeft?: number | null;
  /** "Try a sample page" is on offer (scan-demo.ts). */
  demo?: boolean;
}

const NO_RIGHTS: ScanRights = { singles: null, singlesLeft: null, pages: null };
const ALL_RIGHTS: ScanRights = {
  singles: "on",
  singlesLeft: null,
  pages: "on",
  monthLeft: null,
};

const MONTH_MS = 30 * 24 * 60 * 60 * 1000;

/** Cards this account has had read: ever, or since a moment. */
async function scansUsed(playerId: string, since?: Date): Promise<number> {
  let query = getSupabaseAdmin()
    .from("card_scans")
    .select("id", { count: "exact", head: true })
    .eq("player_id", playerId);
  if (since) query = query.gte("created_at", since.toISOString());
  const { count } = await query;
  return count ?? 0;
}

/**
 * Cards read for this account, one row each. Only a paid read counts: an
 * answer kept from the same photo before cost nothing, so it takes
 * nothing from the allowance. Kept, not swept: the free scans are once.
 */
export async function chargeScans(playerId: string, cards: number): Promise<void> {
  if (cards <= 0 || !isSupabaseConfigured()) return;
  const { error } = await getSupabaseAdmin()
    .from("card_scans")
    .insert(Array.from({ length: cards }, () => ({ player_id: playerId })));
  if (error) console.error("Could not count a scan", error.message);
}

export async function scanRights(who: {
  playerId: string;
  userId: string;
}): Promise<ScanRights> {
  if (!scannerConfigured()) return NO_RIGHTS;
  const admin = getSupabaseAdmin();
  const [{ data: adminRow }, { data: player }] = await Promise.all([
    admin.from("admin_users").select("user_id").eq("user_id", who.userId).maybeSingle(),
    admin.from("players").select("tier").eq("id", who.playerId).maybeSingle(),
  ]);
  const demo = SCAN_DEMO_READY;
  if (adminRow) return { ...ALL_RIGHTS, demo };
  if (!scannerOpen()) return NO_RIGHTS;
  if (tierAllows(player?.tier ?? null, "cardScanner")) {
    const used = await scansUsed(who.playerId, new Date(Date.now() - MONTH_MS));
    const left = Math.max(0, PRO_SCANS_PER_MONTH - used);
    return {
      singles: left > 0 ? "on" : "used-up",
      singlesLeft: null,
      pages: "on",
      monthLeft: left,
      demo,
    };
  }
  const left = Math.max(0, FREE_SCANS - (await scansUsed(who.playerId)));
  return {
    singles: left > 0 ? "on" : "used-up",
    singlesLeft: left,
    pages: "pro-door",
    monthLeft: null,
    demo,
  };
}

/**
 * The older builds' single switch for the whole scanner: "on" for those
 * who may scan pages (Pro, admins), the door for everyone else once it is
 * open. Kept so an app from before free singles still behaves.
 */
export type ScanAccess = "on" | "pro-door" | null;

export async function scannerAccess(who: {
  playerId: string;
  userId: string;
}): Promise<ScanAccess> {
  return (await scanRights(who)).pages;
}

/** One guess: the card, and the printing the set code points at. */
export interface ScanMatch {
  card: CardResult;
  printingId: string | null;
}

export type ScanOutcome =
  | {
      ok: true;
      read: ScanRead;
      matches: ScanMatch[];
      /** Set when the careful reader took a second look. */
      sure?: boolean;
      note?: string;
    }
  | { ok: false; reason: ScanRefusal; read?: ScanRead };

/*
 * Ceilings on a paid call, counted per card read: a page is nine. Ten
 * pages in ten minutes is a real binder session; these stop a stuck loop
 * or a script, and the day's ceiling bounds what one account can cost
 * (fifteen hundred reads is under fifty cents).
 */
const BURST = { limit: 150, windowMs: 10 * 60 * 1000 };
const DAILY = { limit: 1500, windowMs: 24 * 60 * 60 * 1000 };

/** Takes `reads` from both ceilings; false when either has run out. */
function allowReads(playerId: string, reads: number): boolean {
  for (let i = 0; i < reads; i += 1) {
    if (
      !checkRateLimit(`card-scan:${playerId}`, BURST.limit, BURST.windowMs).allowed ||
      !checkRateLimit(`card-scan-day:${playerId}`, DAILY.limit, DAILY.windowMs).allowed
    ) {
      return false;
    }
  }
  return true;
}

/** A scan, start to finish: the gate, the allowance, the ceilings, Scrydex. */
export async function scanCard(
  who: { playerId: string; userId: string },
  bytes: Uint8Array,
): Promise<ScanOutcome> {
  const rights = await scanRights(who);
  if (rights.singles === null) return { ok: false, reason: "not-allowed" };
  if (rights.singles === "used-up") {
    return {
      ok: false,
      reason:
        rights.monthLeft !== undefined && rights.monthLeft !== null
          ? "monthly-scans"
          : "daily-singles",
    };
  }

  if (bytes.length === 0 || bytes.length > SCAN_MAX_BYTES) {
    return { ok: false, reason: "too-big" };
  }
  const mediaType = photoType(bytes);
  if (!mediaType) return { ok: false, reason: "no-card" };

  if (!allowReads(who.playerId, 1)) return { ok: false, reason: "limit" };

  const seen = await recogniseCard(bytes, mediaType);
  if (seen === "failed") return { ok: false, reason: "unavailable" };
  if (seen.paid) await chargeScans(who.playerId, 1);
  if (seen.matches.length === 0) {
    return { ok: false, reason: "not-found", read: seen.read };
  }
  return {
    ok: true,
    read: seen.read,
    matches: seen.matches.slice(0, SCAN_MATCHES),
    sure: seen.sure,
  };
}

/**
 * One pocket of a scanned page: nothing there, a card and our guesses,
 * or a card we could not read or could not find (the player finds it).
 */
export type PocketOutcome =
  | {
      slot: number;
      state: "empty";
      /** The pocket as the founder names it: A1 to C3. */
      position?: string;
      /** matched (green), ambiguous (yellow), unrecognized (red), empty (grey). */
      status?: "matched" | "ambiguous" | "unrecognized" | "empty";
      /** The evidence score, 0 to 1: for gating, never shown as a percentage. */
      confidence?: number;
      /** Why, in words: "collector number matches", "artwork matches". */
      reasons?: string[];
      /** The card is known but its printing (alternate art...) is the player's choice. */
      printingUncertain?: boolean;
      /** Glare over part of the card in the photo. */
      glare?: boolean;
    }
  | {
      slot: number;
      state: "found";
      read: ScanRead;
      matches: ScanMatch[];
      /** The careful reader's confidence; absent from a quick read. */
      sure?: boolean;
      /** How it decided, in a few words, for the check. */
      note?: string;
      /** The pocket as the founder names it: A1 to C3. */
      position?: string;
      /** matched (green), ambiguous (yellow), unrecognized (red), empty (grey). */
      status?: "matched" | "ambiguous" | "unrecognized" | "empty";
      /** The evidence score, 0 to 1: for gating, never shown as a percentage. */
      confidence?: number;
      /** Why, in words: "collector number matches", "artwork matches". */
      reasons?: string[];
      /** The card is known but its printing (alternate art...) is the player's choice. */
      printingUncertain?: boolean;
      /** Glare over part of the card in the photo. */
      glare?: boolean;
    }
  | {
      slot: number;
      state: "unread";
      read: ScanRead | null;
      note?: string;
      /**
       * What it might be: the catalogue's closest cards to what the
       * reader saw (name, colour, power), for "Might be one of these".
       */
      suggestions?: ScanMatch[];
      /** The pocket as the founder names it: A1 to C3. */
      position?: string;
      /** matched (green), ambiguous (yellow), unrecognized (red), empty (grey). */
      status?: "matched" | "ambiguous" | "unrecognized" | "empty";
      /** The evidence score, 0 to 1: for gating, never shown as a percentage. */
      confidence?: number;
      /** Why, in words: "collector number matches", "artwork matches". */
      reasons?: string[];
      /** The card is known but its printing (alternate art...) is the player's choice. */
      printingUncertain?: boolean;
      /** Glare over part of the card in the photo. */
      glare?: boolean;
    };

export type PageOutcome =
  { ok: true; pockets: PocketOutcome[] } | { ok: false; reason: ScanRefusal };

/**
 * A page from builds that cut the nine pockets on the phone: each pocket
 * is named by Scrydex as a single card is. A pocket the client sent
 * nothing for is empty. Newer builds send the photo to the page queue
 * (page-jobs.ts) instead.
 */
export async function scanPage(
  who: { playerId: string; userId: string },
  cells: (Uint8Array | null)[],
): Promise<PageOutcome> {
  const rights = await scanRights(who);
  if (rights.pages !== "on") return { ok: false, reason: "not-allowed" };
  if (rights.monthLeft === 0) return { ok: false, reason: "monthly-scans" };
  if (cells.length !== POCKETS_PER_PAGE) return { ok: false, reason: "no-card" };

  const typed = cells.map((bytes) => {
    if (!bytes || bytes.length === 0) return null;
    if (bytes.length > SCAN_MAX_BYTES) return "too-big" as const;
    const mediaType = photoType(bytes);
    return mediaType ? { bytes, mediaType } : null;
  });
  if (typed.includes("too-big")) return { ok: false, reason: "too-big" };

  const reads = typed.filter((cell) => cell !== null).length;
  if (reads === 0) return { ok: false, reason: "no-card" };
  if (!allowReads(who.playerId, reads)) return { ok: false, reason: "limit" };

  let paid = 0;
  const pockets = await Promise.all(
    typed.map(async (cell, slot): Promise<PocketOutcome> => {
      if (cell === null || cell === "too-big") return { slot, state: "empty" };
      const seen = await recogniseCard(cell.bytes, cell.mediaType);
      if (seen === "failed") return { slot, state: "unread", read: null };
      if (seen.paid) paid += 1;
      return seen.matches.length > 0
        ? {
            slot,
            state: "found",
            read: seen.read,
            matches: seen.matches,
            sure: seen.sure,
          }
        : { slot, state: "unread", read: seen.read };
    }),
  );
  await chargeScans(who.playerId, paid);
  /* Every read failing is the service, not the page. */
  if (pockets.every((pocket) => pocket.state === "unread" && pocket.read === null)) {
    return { ok: false, reason: "unavailable" };
  }
  return { ok: true, pockets };
}

/** Cards a name can be, at most this many, before the number narrows them. */
const NAME_CANDIDATES = 500;

/** The columns a candidate needs: its number, and the traits a read narrows by. */
const CANDIDATE_COLUMNS = "id, canonical_card_number, colors, power, cost, card_type";

type CandidateRow = {
  id: string;
  canonical_card_number: string;
  colors: string[] | null;
  power: number | null;
  cost: number | null;
  card_type: string | null;
};

type Candidate = {
  id: string;
  canonicalCardNumber: string;
  colors: string[];
  power: number | null;
  cost: number | null;
  cardType: string | null;
};

const candidate = (row: CandidateRow): Candidate => ({
  id: row.id,
  canonicalCardNumber: row.canonical_card_number,
  colors: row.colors ?? [],
  power: row.power,
  cost: row.cost,
  cardType: row.card_type,
});

/**
 * The catalogue's answer to a read: cards with the name read (in English
 * when the card was not), best number and set match first. When the
 * name finds nothing, the ranked search tries, and then the number on
 * its own for the games that print the set into it.
 *
 * `traits` (what the reader saw: colours, power, cost, type) narrow a
 * name with many cards before the top few are taken, unless the number
 * already names one. Without them a character with dozens of cards could
 * leave the right one outside the few returned.
 */
export async function findScanned(
  read: ScanRead,
  /* The page reader asks for more: a character with many printings. */
  limit = SCAN_MATCHES,
  traits?: ScanTraits,
): Promise<ScanMatch[]> {
  if (read.game === "other") return [];
  const admin = getSupabaseAdmin();
  const names = [
    ...new Set(
      [read.englishName, read.name].map((n) => normalizeName(n)).filter(Boolean),
    ),
  ];

  let candidates: Candidate[] = [];

  if (names.length > 0) {
    const { data, error } = await admin
      .from("cards")
      .select(CANDIDATE_COLUMNS)
      .eq("game", read.game)
      .in("normalized_name", names)
      .limit(NAME_CANDIDATES);
    if (error) console.error("Card scan lookup failed", error);
    candidates = ((data ?? []) as CandidateRow[]).map(candidate);
  }

  if (candidates.length === 0 && names.length > 0) {
    /* A search that failed leaves a scan with no guesses, as before. */
    const found = await searchCards(read.englishName || read.name, {
      game: read.game,
    }).catch((failed: unknown) => {
      console.error("Card scan search failed", failed);
      return [];
    });
    candidates = found.map((card) => ({
      id: card.id,
      canonicalCardNumber: card.canonicalCardNumber,
      colors: card.colors ?? [],
      power: card.power ?? null,
      cost: card.cost ?? null,
      cardType: card.cardType ?? null,
    }));
  }

  /* The number on its own as well, whenever there is one and the name
     found nothing with it: a misspelt or translated name must not hide a
     card whose number was read right. */
  const wanted = collectorValue(read.number);
  const nameHasNumber = candidates.some(
    (card) => wanted !== null && collectorValue(card.canonicalCardNumber) === wanted,
  );
  if (read.number && !nameHasNumber) {
    const compact = [
      ...new Set([compactCode(read.setCode + read.number), compactCode(read.number)]),
    ].filter(Boolean);
    const { data } = await admin
      .from("cards")
      .select(CANDIDATE_COLUMNS)
      .eq("game", read.game)
      .in("compact_card_number", compact)
      .limit(limit);
    const have = new Set(candidates.map((card) => card.id));
    for (const row of (data ?? []) as CandidateRow[]) {
      if (!have.has(row.id)) candidates.push(candidate(row));
    }
  }

  if (candidates.length === 0) return [];

  /* A number read right outranks anything the eye judged. */
  const numbered = candidates.some(
    (card) => scanScore(read, card.canonicalCardNumber) >= 2,
  );
  const narrowed =
    traits && !numbered ? narrowByTraits(candidates, traits) : candidates;
  const best = rankScan(read, narrowed, limit);
  return matchesFor(
    best.map((card) => card.id),
    read.setCode,
  );
}

/** Cards by id, in that order, each with the printing its set code names. */
async function matchesFor(ids: string[], setCode: string): Promise<ScanMatch[]> {
  if (ids.length === 0) return [];
  const cards = await cardResultsByIds(ids);
  const order = new Map(ids.map((id, index) => [id, index]));
  return [...cards]
    .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
    .map((card) => ({
      card,
      printingId: suggestedPrinting(setCode, card.printings),
    }));
}

/**
 * When the name finds nothing at all (a misread name, a nickname): the
 * game's cards with the power and cost the reader saw, narrowed by colour
 * and type, for "Might be one of these". Needs a power or a cost, or it
 * would be half the game.
 */
export async function suggestByTraits(
  game: ScanRead["game"],
  traits: ScanTraits,
  limit = 4,
): Promise<ScanMatch[]> {
  if (game === "other" || (traits.power === null && traits.cost === null)) return [];
  let query = getSupabaseAdmin()
    .from("cards")
    .select(CANDIDATE_COLUMNS)
    .eq("game", game);
  if (traits.power !== null) query = query.eq("power", traits.power);
  if (traits.cost !== null) query = query.eq("cost", traits.cost);
  const { data, error } = await query.limit(NAME_CANDIDATES);
  if (error) {
    console.error("Card scan trait lookup failed", error);
    return [];
  }
  const rows = ((data ?? []) as CandidateRow[]).map(candidate);
  const narrowed = narrowByTraits(rows, traits);
  /* Only worth showing when the traits got it down to a handful. */
  if (narrowed.length === 0 || narrowed.length > limit * 3) return [];
  return matchesFor(
    narrowed.slice(0, limit).map((card) => card.id),
    "",
  );
}
