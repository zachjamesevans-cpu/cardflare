import "server-only";

import { afterResponse } from "@/lib/after-response";
import {
  SCRYDEX_BASE_URL,
  SCRYDEX_GAMES,
  SCRYDEX_KEY,
} from "@/lib/cards/providers/scrydex/adapter";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import type { GameSlug } from "@/lib/players/games-catalog";

import { shapePrices, type CardPrices, type PrintingPrices } from "./price-shape";
import {
  ASKED_DAYS,
  buySet,
  dearest,
  freshness,
  pagesOf,
  SET_PAGE,
  SET_PAGES_MAX,
} from "./price-store-rules";
import { countSpend, priceCreditsLeft } from "./scrydex-spend";

/**
 * Cards' market prices, from Scrydex (see price-shape.ts for the why),
 * kept in our own database (2026-12-21, card_prices).
 *
 * A credit buys one card or a hundred, so every answer is stored and
 * read by everybody until it is old for what the card is worth
 * (price-store-rules.ts), and several cards of one set are bought as the
 * set. A price a little past its age is shown at once and re-read after
 * the response. It used to be asked for card by card and held twelve
 * hours in Next's cache: a 200-card binder cost 200 credits.
 *
 * Before the migration is run the table is missing and this asks one
 * card at a time, held twelve hours, as it always did.
 */
export const PRICE_CACHE_SECONDS = 12 * 60 * 60;

/** Requests to Scrydex, and reads of ours, at once. */
const AT_ONCE = 8;
/** Card ids in one read: a uuid is 36 characters of a URL. */
const IDS = 100;
/** Fewer for printings: a card has several, and an answer stops at 1000. */
const PRINTING_IDS = 50;

type Stored = {
  cardId: string;
  state: "ok" | "none";
  market: number | null;
  fetchedAt: string;
  printings: PrintingPrices[];
};

type Wanted = {
  id: string;
  externalId: string;
  segment: string;
  game: GameSlug;
  setId: string | null;
  setTotal: number | null;
};

const UNAVAILABLE: CardPrices = { state: "unavailable" };

const asPrices = (row: Stored): CardPrices =>
  row.state === "ok" && row.printings.length > 0
    ? { state: "ok", printings: row.printings, fetchedAt: row.fetchedAt }
    : { state: "none" };

function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let at = 0; at < items.length; at += size) out.push(items.slice(at, at + size));
  return out;
}

/** Each item through `work`, a few at a time. */
async function each<T>(items: readonly T[], work: (item: T) => Promise<void>) {
  for (const batch of chunk(items, AT_ONCE)) await Promise.all(batch.map(work));
}

export async function cardPrices(cardId: string): Promise<CardPrices> {
  return (await cardPricesMany([cardId])).get(cardId) ?? UNAVAILABLE;
}

/**
 * The price we already hold, and nothing else: what a page a crawler can
 * open draws with. Null when we hold none, or an old one, and then the
 * panel asks for itself once a person's browser has it on screen
 * (card-prices-ask.tsx).
 */
export async function storedPrices(cardId: string): Promise<CardPrices | null> {
  if (!isSupabaseConfigured()) return null;
  const row = (await readStored([cardId])).rows.get(cardId);
  return row && freshness(row) === "fresh" ? asPrices(row) : null;
}

/** Prices for many cards at once: one stored read, then only what is old. */
export async function cardPricesMany(
  cardIds: readonly string[],
): Promise<Map<string, CardPrices>> {
  const ids = [...new Set(cardIds)];
  const answers = new Map<string, CardPrices>();
  if (ids.length === 0 || !isSupabaseConfigured()) return answers;

  const store = await readStored(ids);
  const wait: string[] = [];
  const later: string[] = [];
  for (const id of ids) {
    const row = store.rows.get(id);
    if (!row) wait.push(id);
    else {
      answers.set(id, asPrices(row));
      const age = freshness(row);
      if (age === "expired") wait.push(id);
      else if (age === "stale") later.push(id);
    }
  }

  if (wait.length > 0) {
    const read = await refresh(wait, store.kept);
    /* A read that failed leaves the older stored price standing. */
    for (const id of wait) {
      const fresh = read.get(id);
      if (fresh && fresh.state !== "unavailable") answers.set(id, fresh);
      else if (!answers.has(id)) answers.set(id, UNAVAILABLE);
    }
  }
  if (later.length > 0) afterResponse(() => refresh(later, true));
  return answers;
}

/** What we hold already. `kept` is false when there is no table to keep it in. */
async function readStored(
  ids: readonly string[],
): Promise<{ rows: Map<string, Stored>; kept: boolean }> {
  const rows = new Map<string, Stored>();
  const reads = await Promise.all(
    chunk(ids, IDS).map((batch) =>
      getSupabaseAdmin()
        .from("card_prices")
        .select("card_id, state, market, fetched_at, printings")
        .in("card_id", batch),
    ),
  );
  for (const { data, error } of reads) {
    if (error) return { rows: new Map(), kept: false };
    for (const row of data ?? []) {
      rows.set(row.card_id, {
        cardId: row.card_id,
        state: row.state,
        market: row.market === null ? null : Number(row.market),
        fetchedAt: row.fetched_at,
        printings: Array.isArray(row.printings)
          ? (row.printings as PrintingPrices[])
          : [],
      });
    }
  }
  return { rows, kept: true };
}

/** One read per card at a time in this instance: two viewers, one credit. */
const reading = new Map<string, Promise<Map<string, CardPrices>>>();

async function refresh(
  ids: readonly string[],
  kept: boolean,
): Promise<Map<string, CardPrices>> {
  const joined = ids.filter((id) => reading.has(id));
  const mine = ids.filter((id) => !reading.has(id));
  const answers = new Map<string, CardPrices>();
  const waits = new Set(joined.map((id) => reading.get(id)!));
  if (mine.length > 0) {
    const work = askScrydex(mine, kept)
      .catch((error: unknown) => {
        console.error("Could not read card prices", error);
        return new Map<string, CardPrices>();
      })
      .finally(() => {
        for (const id of mine) reading.delete(id);
      });
    for (const id of mine) reading.set(id, work);
    waits.add(work);
  }
  for (const read of await Promise.all(waits)) {
    for (const id of ids) {
      const answer = read.get(id);
      if (answer) answers.set(id, answer);
    }
  }
  return answers;
}

const headers = (key: string, team: string) => ({
  "x-api-key": key,
  "x-team-id": team,
  accept: "application/json",
});

async function askScrydex(
  ids: readonly string[],
  kept: boolean,
): Promise<Map<string, CardPrices>> {
  const answers = new Map<string, CardPrices>();
  const key = process.env.SCRYDEX_API_KEY?.trim();
  const team = process.env.SCRYDEX_TEAM_ID?.trim();
  if (!key || !team) return answers;

  const wanted = await readCards(ids, answers);
  if (wanted.length === 0) return answers;

  let left = await priceCreditsLeft();
  const auth = headers(key, team);
  const singles: Wanted[] = [];

  /* A set at a time where that is no dearer (see buySet). Without the
     table the rest of the set could not be kept, so there is no point. */
  const sets = new Map<string, Wanted[]>();
  for (const card of wanted) {
    if (!kept || !card.setId) singles.push(card);
    else {
      const set = `${card.game}:${card.setId}`;
      sets.set(set, [...(sets.get(set) ?? []), card]);
    }
  }
  const interest = await askedLately([...sets.keys()], ids);
  await each([...sets], async ([setKey, cards]) => {
    const pages = pagesOf(cards[0].setTotal);
    if (pages > left || !buySet(cards.length, interest.get(setKey) ?? 0, pages)) {
      singles.push(...cards);
      return;
    }
    left -= pages;
    const found = await readSet(
      cards[0],
      setKey,
      auth,
      new Set(cards.map((c) => c.id)),
    );
    for (const card of cards) {
      const answer = found.get(card.id);
      if (answer) answers.set(card.id, answer);
      /* The set's list did not carry it: asked for by itself. */
      if (!answer) singles.push(card);
    }
  });

  await each(singles, async (card) => {
    if (left <= 0) return;
    left -= 1;
    const answer = await readOne(card, auth, kept);
    answers.set(card.id, answer);
  });
  return answers;
}

/** The cards' names on Scrydex. A card it does not carry has no price. */
async function readCards(
  ids: readonly string[],
  answers: Map<string, CardPrices>,
): Promise<Wanted[]> {
  const wanted: Wanted[] = [];
  /* `as string`: the typed client cannot follow a path into the JSON. */
  const columns =
    "id, game, provider_key, provider_external_id, set_id:raw_metadata->expansion->>id, set_total:raw_metadata->expansion->>total" as string;
  const reads = await Promise.all(
    chunk(ids, IDS).map((batch) =>
      getSupabaseAdmin().from("cards").select(columns).in("id", batch),
    ),
  );
  reads.forEach(({ data, error }, index) => {
    /* A read that failed is not "no price": it is left out, which reads
       as unavailable and is kept by nobody. Said as "none", it was held
       at the edge for twelve hours and Perona showed no price on
       2026-11-25. */
    if (error) return;
    const rows = new Map(
      (
        (data ?? []) as unknown as {
          id: string;
          game: string;
          provider_key: string;
          provider_external_id: string | null;
          set_id: string | null;
          set_total: string | null;
        }[]
      ).map((row) => [row.id, row]),
    );
    for (const id of chunk(ids, IDS)[index]) {
      const row = rows.get(id);
      const segment = row ? SCRYDEX_GAMES[row.game as GameSlug] : undefined;
      if (
        !row ||
        !segment ||
        row.provider_key !== SCRYDEX_KEY ||
        !row.provider_external_id
      ) {
        answers.set(id, { state: "none" });
        continue;
      }
      const total = Number(row.set_total);
      wanted.push({
        id,
        externalId: row.provider_external_id,
        segment,
        game: row.game as GameSlug,
        setId: row.set_id,
        setTotal: Number.isFinite(total) && total > 0 ? total : null,
      });
    }
  });
  return wanted;
}

/** Per set, how many other cards of it somebody needed in the last days. */
async function askedLately(
  setKeys: readonly string[],
  except: readonly string[],
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (setKeys.length === 0) return counts;
  const mine = new Set(except);
  const since = new Date(Date.now() - ASKED_DAYS * 86_400_000).toISOString();
  for (const batch of chunk(setKeys, IDS)) {
    const { data } = await getSupabaseAdmin()
      .from("card_prices")
      .select("card_id, set_key")
      .in("set_key", batch)
      .gte("asked_at", since)
      .limit(1000);
    for (const row of data ?? []) {
      if (!row.set_key || mine.has(row.card_id)) continue;
      counts.set(row.set_key, (counts.get(row.set_key) ?? 0) + 1);
    }
  }
  return counts;
}

type Answer = { externalId: string; variants: unknown };

function answersIn(body: unknown): { cards: Answer[]; total: number } {
  const record = (body ?? {}) as Record<string, unknown>;
  const data = Array.isArray(record.data) ? record.data : [];
  const total = Number(record.total_count ?? record.totalCount);
  return {
    cards: data.flatMap((entry) => {
      const card = entry as { id?: unknown; variants?: unknown } | null;
      return typeof card?.id === "string"
        ? [{ externalId: card.id, variants: card.variants }]
        : [];
    }),
    total: Number.isFinite(total) ? total : data.length,
  };
}

/**
 * Every card of a set with its prices, a credit a hundred, all of them
 * kept. The answer is the ones asked for; empty when Scrydex would not.
 */
async function readSet(
  one: Wanted,
  setKey: string,
  auth: Record<string, string>,
  asked: ReadonlySet<string>,
): Promise<Map<string, CardPrices>> {
  const answers = new Map<string, CardPrices>();
  const url = (page: number) =>
    `${SCRYDEX_BASE_URL}/${one.segment}/v1/expansions/${encodeURIComponent(
      one.setId!,
    )}/cards?include=prices&select=id,variants&page=${page}&page_size=${SET_PAGE}`;
  const read = async (page: number) => {
    const response = await fetch(url(page), {
      headers: auth,
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error(`Scrydex set prices ${response.status}`);
    countSpend("set", 1);
    return answersIn(await response.json());
  };

  const cards: Answer[] = [];
  try {
    const first = await read(1);
    cards.push(...first.cards);
    const pages = Math.min(pagesOf(first.total), SET_PAGES_MAX);
    const rest = await Promise.all(
      Array.from({ length: pages - 1 }, (_, index) => read(index + 2)),
    );
    for (const page of rest) cards.push(...page.cards);
  } catch (error) {
    console.error(
      "Could not read a set's prices",
      error instanceof Error ? error.message : "Error",
    );
    if (cards.length === 0) return answers;
  }

  /* An answer with no variant on any card is a list that ignored
     `include`: nothing to store, and "none" would be wrong. */
  if (!cards.some((card) => Array.isArray(card.variants))) return answers;

  const fetchedAt = new Date().toISOString();
  const ours = await ourCards(
    one.game,
    cards.map((card) => card.externalId),
  );
  const printings = await printingIds([...ours.values()]);
  const rows: { cardId: string; prices: CardPrices }[] = [];
  for (const card of cards) {
    const id = ours.get(card.externalId);
    if (!id || !Array.isArray(card.variants)) continue;
    const prices = shapePrices(
      card.variants,
      printings.get(id) ?? new Map(),
      fetchedAt,
    );
    rows.push({ cardId: id, prices });
    if (asked.has(id)) answers.set(id, prices);
  }
  afterResponse(() => keep(rows, setKey, fetchedAt, asked));
  return answers;
}

/** One card's prices, for a credit. */
async function readOne(
  card: Wanted,
  auth: Record<string, string>,
  kept: boolean,
): Promise<CardPrices> {
  try {
    const [response, printings] = await Promise.all([
      fetch(
        `${SCRYDEX_BASE_URL}/${card.segment}/v1/cards/${encodeURIComponent(
          card.externalId,
        )}?include=prices&select=id,variants`,
        {
          headers: auth,
          /* Kept by us, or by Next where we cannot. Never both: Next hands
             back its old answer once while it fetches the new one, and
             that old answer would be stored here as today's. */
          ...(kept
            ? { cache: "no-store" as const }
            : {
                next: {
                  revalidate: PRICE_CACHE_SECONDS,
                  tags: [`card-prices:${card.id}`],
                },
              }),
          signal: AbortSignal.timeout(10_000),
        },
      ),
      printingIds([card.id]),
    ]);
    if (!response.ok) return UNAVAILABLE;
    if (kept) countSpend("price", 1);
    const body = (await response.json()) as { data?: { variants?: unknown } };
    const at = new Date(response.headers.get("date") ?? Date.now()).toISOString();
    const prices = shapePrices(
      body.data?.variants,
      printings.get(card.id) ?? new Map(),
      at,
    );
    if (kept) {
      const setKey = card.setId ? `${card.game}:${card.setId}` : null;
      afterResponse(() =>
        keep([{ cardId: card.id, prices }], setKey, at, new Set([card.id])),
      );
    }
    return prices;
  } catch {
    return UNAVAILABLE;
  }
}

async function ourCards(game: GameSlug, externalIds: readonly string[]) {
  const ours = new Map<string, string>();
  const reads = await Promise.all(
    chunk([...new Set(externalIds)], IDS).map((batch) =>
      getSupabaseAdmin()
        .from("cards")
        .select("id, provider_external_id")
        .eq("game", game)
        .eq("provider_key", SCRYDEX_KEY)
        .in("provider_external_id", batch),
    ),
  );
  for (const { data, error } of reads) {
    if (error) throw new Error(`Could not read the set's cards: ${error.message}`);
    for (const row of data ?? []) {
      if (row.provider_external_id) ours.set(row.provider_external_id, row.id);
    }
  }
  return ours;
}

/**
 * Per card, variant name -> our printing. A second variant of one name
 * (":2") keeps the first: prices are per name on Scrydex's side too.
 */
async function printingIds(cardIds: readonly string[]) {
  const byCard = new Map<string, Map<string, string>>();
  const reads = await Promise.all(
    chunk(cardIds, PRINTING_IDS).map((batch) =>
      getSupabaseAdmin()
        .from("card_printings")
        .select("id, card_id, variant_type")
        .eq("provider_key", SCRYDEX_KEY)
        .in("card_id", batch),
    ),
  );
  for (const { data, error } of reads) {
    if (error) throw new Error(`Could not read printings: ${error.message}`);
    for (const row of data ?? []) {
      if (!row.variant_type) continue;
      const mine = byCard.get(row.card_id) ?? new Map<string, string>();
      if (!mine.has(row.variant_type)) mine.set(row.variant_type, row.id);
      byCard.set(row.card_id, mine);
    }
  }
  return byCard;
}

/** Stores the answers; only the cards somebody asked for are marked asked. */
async function keep(
  rows: readonly { cardId: string; prices: CardPrices }[],
  setKey: string | null,
  fetchedAt: string,
  asked: ReadonlySet<string>,
): Promise<void> {
  const row = ({ cardId, prices }: { cardId: string; prices: CardPrices }) => {
    const printings = prices.state === "ok" ? prices.printings : [];
    return {
      card_id: cardId,
      set_key: setKey,
      state: prices.state === "ok" ? ("ok" as const) : ("none" as const),
      printings,
      market: dearest(printings),
      fetched_at: fetchedAt,
    };
  };
  const usable = rows.filter((entry) => entry.prices.state !== "unavailable");
  const now = new Date().toISOString();
  /* Two writes, so a card that only came along keeps its own asked_at. */
  const writes = [
    usable.filter((entry) => !asked.has(entry.cardId)).map(row),
    usable
      .filter((entry) => asked.has(entry.cardId))
      .map((entry) => ({ ...row(entry), asked_at: now })),
  ].flatMap((batch) => chunk(batch, IDS));
  for (const batch of writes) {
    const { error } = await getSupabaseAdmin()
      .from("card_prices")
      .upsert(batch, { onConflict: "card_id" });
    if (error) console.error("Could not keep card prices", error.message);
  }
}
