/**
 * Reads that must not be cut short.
 *
 * The database's web API answers at most 1000 rows however many match, and
 * says nothing about the rest: a read that can pass that returns a list
 * that looks whole and is not. A Have list can now hold 4000 cards, so
 * matching reads go through here.
 *
 * Kept free of imports so it can be tested without a database.
 */

/** The most rows one request returns. */
export const ROW_CAP = 1000;

/** How many slices of a long id list are read at once. */
const AT_ONCE = 6;

type Answer<T> = { data: T[] | null; error: { code?: string } | null };

/** The part of a supabase-js query these helpers use. */
export interface PageableQuery<T> extends PromiseLike<Answer<T>> {
  order(
    column: string,
    options?: { ascending?: boolean },
  ): { range(from: number, to: number): PromiseLike<Answer<T>> };
}

/**
 * Every row of a query, however many there are. The first request is the
 * plain read, which is all most lists ever need (and what the Feed's
 * snapshot knows how to answer); only one that comes back exactly full is
 * read again in pages, put in a fixed order by `id` so no row is skipped
 * or seen twice between them. `build` makes the query fresh each time.
 */
export async function everyRow<T>(
  build: () => PageableQuery<T>,
): Promise<{ data: T[]; error: { code?: string } | null }> {
  const first = await build();
  if (first.error) return { data: [], error: first.error };
  const rows = first.data ?? [];
  if (rows.length !== ROW_CAP) return { data: rows, error: null };

  const all: T[] = [];
  for (let from = 0; ; from += ROW_CAP) {
    const { data, error } = await build()
      .order("id")
      .range(from, from + ROW_CAP - 1);
    if (error) return { data: all, error };
    all.push(...(data ?? []));
    if ((data ?? []).length < ROW_CAP) return { data: all, error: null };
  }
}

/**
 * Every row for a long list of ids, asked for in slices: one request with
 * a thousand ids is a URL long enough for a proxy to refuse. A slice that
 * fails is reported and the others' rows still come back.
 */
export async function everyRowIn<T>(
  ids: readonly string[],
  build: (slice: string[]) => PageableQuery<T>,
  size = 150,
): Promise<{ data: T[]; error: { code?: string } | null }> {
  const slices: string[][] = [];
  for (let at = 0; at < ids.length; at += size) slices.push(ids.slice(at, at + size));

  const data: T[] = [];
  let error: { code?: string } | null = null;
  for (let at = 0; at < slices.length; at += AT_ONCE) {
    const reads = await Promise.all(
      slices.slice(at, at + AT_ONCE).map((slice) => everyRow(() => build(slice))),
    );
    for (const read of reads) {
      data.push(...read.data);
      error ??= read.error;
    }
  }
  return { data, error };
}
