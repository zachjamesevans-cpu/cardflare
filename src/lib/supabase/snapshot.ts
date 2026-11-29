import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Reads answered from rows already in hand, for the length of one request.
 *
 * WHY. The Feed is built from about eighty reads in fourteen rounds, and
 * every round is a trip from the server to the database's web API, about
 * 200 ms apiece. The database does each read in a millisecond; the trips
 * were the whole wait. So the Feed now asks the database ONCE, for every
 * row its reads can return (`feed_snapshot`, see src/lib/feed/snapshot.ts),
 * and its reads, unchanged, are answered here from those rows.
 *
 * SAFE BY CONSTRUCTION. A read is answered here only when the snapshot
 * provably holds every row the database would return for it: each table
 * declares the slices it loaded completely ("every flare whose player_id
 * is one of these, created since then"), and a read must be pinned inside
 * one of them. Anything else - an id outside the set, an operator this
 * file does not speak, a count, a column that was not loaded - returns
 * null and goes to the database exactly as before. So the snapshot can only
 * ever change how fast the Feed is, never what it says.
 *
 * Matching is PostgREST's, as far as the Feed uses it: eq, neq, gt, gte,
 * lt, lte, in, is, `not.`, or=(...), order, limit, offset, and a select of
 * plain columns. SQL's null rules are kept (a null never equals, and is
 * never unequal to, anything). Ordering and ranges are only answered on
 * numbers and timestamps; text ordering is Postgres's collation, which
 * this file does not pretend to be, so it is left to the database.
 */

export type Row = Record<string, unknown>;

/** A filter a slice requires every read it answers to carry. */
export interface Requirement {
  column: string;
  /**
   * exact: the read carries this very filter.
   * atLeast: a gte/gt on the column, no lower than `value`.
   * atMost: an lte/lt on the column, no higher than `value`.
   */
  kind: "exact" | "atLeast" | "atMost";
  /** For exact, the filter as written: "eq.open", "not.is.null". */
  value: string;
}

/**
 * Rows loaded completely: every row whose `column` is one of `values`
 * (every row, when there is no column) that meets `requires`.
 */
export interface Slice {
  column?: string;
  values?: ReadonlySet<string>;
  requires: Requirement[];
}

/**
 * The first `limit` rows of one exact read, newest first or similar: a
 * read with the same filters (a time filter no earlier than `time.min`),
 * the same order and no larger limit is answered.
 */
export interface TopSlice {
  /** The read's other filters, as written: "status=eq.open". */
  filters: string[];
  time?: { column: string; min: string };
  order: string;
  limit: number;
}

export interface TableSnapshot {
  rows: Row[];
  slices: Slice[];
  tops?: TopSlice[];
  /** Set when only these columns were loaded; `select=*` then goes out. */
  columns?: ReadonlySet<string>;
}

export interface Snapshot {
  tables: Map<string, TableSnapshot>;
  answered: number;
  missed: string[];
}

const scope = new AsyncLocalStorage<Snapshot>();

/** Runs `work` with `snapshot` answering the reads it covers. */
export function withSnapshot<T>(
  snapshot: Snapshot,
  work: () => Promise<T>,
): Promise<T> {
  return scope.run(snapshot, work);
}

export function activeSnapshot(): Snapshot | null {
  return scope.getStore() ?? null;
}

/** Thrown inside matching when a read cannot be answered faithfully. */
class Unanswerable extends Error {}

interface Filter {
  column: string;
  op: string;
  negate: boolean;
  value: string;
}

const OPS = new Set(["eq", "neq", "gt", "gte", "lt", "lte", "in", "is"]);

function parseFilter(column: string, raw: string): Filter | null {
  let rest = raw;
  let negate = false;
  if (rest.startsWith("not.")) {
    negate = true;
    rest = rest.slice(4);
  }
  const dot = rest.indexOf(".");
  if (dot < 0) return null;
  const op = rest.slice(0, dot);
  if (!OPS.has(op)) return null;
  return { column, op, negate, value: rest.slice(dot + 1) };
}

/** "(a,b,\"c,d\")" -> ["a", "b", "c,d"] */
function parseList(raw: string): string[] | null {
  if (!raw.startsWith("(") || !raw.endsWith(")")) return null;
  const inner = raw.slice(1, -1);
  if (inner === "") return [];
  const out: string[] = [];
  let current = "";
  let quoted = false;
  for (let at = 0; at < inner.length; at += 1) {
    const char = inner[at];
    if (quoted) {
      if (char === "\\" && at + 1 < inner.length) {
        current += inner[++at];
      } else if (char === '"') {
        quoted = false;
      } else {
        current += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      out.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  out.push(current);
  return out;
}

/** The branches of or=(a.eq.x,b.is.null), each as a filter. */
function parseOr(raw: string): Filter[] | null {
  const parts = parseList(raw);
  if (!parts) return null;
  const out: Filter[] = [];
  for (const part of parts) {
    /* "col.op.value" - the value may itself hold dots (a timestamp). */
    const dot = part.indexOf(".");
    if (dot < 0) return null;
    const filter = parseFilter(part.slice(0, dot), part.slice(dot + 1));
    if (!filter) return null;
    out.push(filter);
  }
  return out;
}

const STAMP =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}(?::?\d{2})?)?$/;

/** A timestamp as microseconds since the epoch, or null if it is not one. */
export function stampMicros(value: string): bigint | null {
  const match = STAMP.exec(value);
  if (!match) return null;
  const [, y, mo, d, h, mi, s, frac = "", zone = "Z"] = match;
  const seconds = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s) / 1000;
  let offset = 0;
  if (zone !== "Z") {
    const sign = zone.startsWith("-") ? -1 : 1;
    const digits = zone.slice(1).replace(":", "");
    offset =
      sign *
      (Number(digits.slice(0, 2)) * 3600 + Number(digits.slice(2, 4) || "0") * 60);
  }
  return BigInt(seconds - offset) * BigInt(1_000_000) + BigInt(frac.padEnd(6, "0"));
}

function isNumeric(value: string): boolean {
  return value.trim() !== "" && Number.isFinite(Number(value));
}

/** Ordering of two filter values, by time or by number; never by text. */
function compareFilterValues(a: string, b: string): number {
  const ta = stampMicros(a);
  const tb = stampMicros(b);
  if (ta !== null && tb !== null) return ta < tb ? -1 : ta > tb ? 1 : 0;
  if (isNumeric(a) && isNumeric(b)) return Number(a) - Number(b);
  throw new Unanswerable();
}

/** A row's value against a filter's text, the way the column's type would. */
function equals(cell: unknown, text: string): boolean {
  if (typeof cell === "number") return isNumeric(text) && Number(text) === cell;
  if (typeof cell === "boolean") return text === String(cell);
  if (typeof cell === "string") {
    const tc = stampMicros(cell);
    const tt = tc === null ? null : stampMicros(text);
    if (tc !== null && tt !== null) return tc === tt;
    return cell === text;
  }
  throw new Unanswerable();
}

function compareCell(cell: unknown, text: string): number {
  if (typeof cell === "number") {
    if (!isNumeric(text)) throw new Unanswerable();
    return cell - Number(text);
  }
  if (typeof cell === "string") {
    const tc = stampMicros(cell);
    const tt = stampMicros(text);
    if (tc !== null && tt !== null) return tc < tt ? -1 : tc > tt ? 1 : 0;
  }
  throw new Unanswerable();
}

function cellOf(row: Row, column: string): unknown {
  if (!(column in row)) throw new Unanswerable();
  return row[column];
}

function matches(row: Row, filter: Filter): boolean {
  if (filter.op === "or") {
    const branches = parseOr(filter.value);
    if (!branches) throw new Unanswerable();
    const any = branches.some((branch) => matches(row, branch));
    return filter.negate ? !any : any;
  }

  const cell = cellOf(row, filter.column);

  if (filter.op === "is") {
    let result: boolean;
    if (filter.value === "null") result = cell === null;
    else if (filter.value === "true") result = cell === true;
    else if (filter.value === "false") result = cell === false;
    else throw new Unanswerable();
    return filter.negate ? !result : result;
  }

  /* SQL: a comparison with null is unknown, and so is its negation. */
  if (cell === null || cell === undefined) return false;

  let result: boolean;
  switch (filter.op) {
    case "eq":
      result = equals(cell, filter.value);
      break;
    case "neq":
      result = !equals(cell, filter.value);
      break;
    case "gt":
      result = compareCell(cell, filter.value) > 0;
      break;
    case "gte":
      result = compareCell(cell, filter.value) >= 0;
      break;
    case "lt":
      result = compareCell(cell, filter.value) < 0;
      break;
    case "lte":
      result = compareCell(cell, filter.value) <= 0;
      break;
    case "in": {
      const list = parseList(filter.value);
      if (!list) throw new Unanswerable();
      result = list.some((item) => equals(cell, item));
      break;
    }
    default:
      throw new Unanswerable();
  }
  return filter.negate ? !result : result;
}

const written = (filter: Filter) =>
  filter.op === "or"
    ? `or=${filter.value}`
    : `${filter.column}=${filter.negate ? "not." : ""}${filter.op}.${filter.value}`;

function satisfies(filters: Filter[], requirement: Requirement): boolean {
  return filters.some((filter) => {
    if (filter.op === "or") {
      return (
        requirement.kind === "exact" &&
        requirement.column === "or" &&
        requirement.value === filter.value
      );
    }
    if (filter.column !== requirement.column) return false;
    if (requirement.kind === "exact") {
      return (
        `${filter.negate ? "not." : ""}${filter.op}.${filter.value}` ===
        requirement.value
      );
    }
    if (filter.negate) return false;
    if (requirement.kind === "atLeast") {
      return (
        (filter.op === "gte" || filter.op === "gt") &&
        compareFilterValues(filter.value, requirement.value) >= 0
      );
    }
    return (
      (filter.op === "lte" || filter.op === "lt") &&
      compareFilterValues(filter.value, requirement.value) <= 0
    );
  });
}

/** The values a plain filter pins its column to, or null. */
function pinned(filter: Filter): string[] | null {
  if (filter.negate) return null;
  if (filter.op === "eq") return [filter.value];
  if (filter.op === "in") return parseList(filter.value);
  return null;
}

function sliceCovers(slice: Slice, filters: Filter[], pinnedBy?: Filter): boolean {
  if (slice.column) {
    const candidates = pinnedBy ? [pinnedBy] : filters;
    const ok = candidates.some((filter) => {
      if (filter.column !== slice.column) return false;
      const values = pinned(filter);
      return values !== null && values.every((value) => slice.values?.has(value));
    });
    if (!ok) return false;
  }
  return slice.requires.every((requirement) => satisfies(filters, requirement));
}

function covered(
  table: TableSnapshot,
  filters: Filter[],
  order: string | null,
  limit: number | null,
  offset: number | null,
): boolean {
  if (table.slices.some((slice) => sliceCovers(slice, filters))) return true;

  /* or=(a.eq.x,b.eq.x): every branch inside a slice of its own. */
  const ors = filters.filter((filter) => filter.op === "or" && !filter.negate);
  if (ors.length === 1) {
    const rest = filters.filter((filter) => filter !== ors[0]);
    const branches = parseOr(ors[0].value);
    if (
      branches &&
      branches.every((branch) =>
        table.slices.some((slice) => sliceCovers(slice, rest, branch)),
      )
    ) {
      return true;
    }
  }

  for (const top of table.tops ?? []) {
    if (offset || order !== top.order || limit === null || limit > top.limit) continue;
    const rest: string[] = [];
    let timed = !top.time;
    for (const filter of filters) {
      if (
        top.time &&
        filter.column === top.time.column &&
        !filter.negate &&
        (filter.op === "gte" || filter.op === "gt")
      ) {
        if (compareFilterValues(filter.value, top.time.min) < 0) {
          timed = false;
          break;
        }
        timed = true;
      } else {
        rest.push(written(filter));
      }
    }
    if (!timed) continue;
    const want = new Set(top.filters);
    if (rest.length === want.size && rest.every((item) => want.has(item))) return true;
  }
  return false;
}

/*
 * POSITION. Rows that tie on the order asked for (the cards of one post
 * share a created_at to the microsecond) come back from Postgres in no
 * defined order - a by-product of its sort, different from read to read.
 * The snapshot carries each row's place in its table (`_pos`, its ctid),
 * and ties are broken by it: the order the rows were written, which for a
 * post is the order its cards were picked. Never returned to the caller.
 */
const POSITION = "_pos";

function positionOf(row: Row): number {
  const raw = row[POSITION];
  if (typeof raw !== "string") return 0;
  const match = /^\((\d+),(\d+)\)$/.exec(raw);
  return match ? Number(match[1]) * 65536 + Number(match[2]) : 0;
}

function sortRows(rows: Row[], order: string): Row[] {
  const keys = order.split(",").map((part) => {
    const [column, ...mods] = part.split(".");
    const descending = mods.includes("desc");
    const nullsFirst = mods.includes("nullsfirst")
      ? true
      : mods.includes("nullslast")
        ? false
        : descending;
    return { column, descending, nullsFirst };
  });
  const sortable = (cell: unknown): number | bigint | null => {
    if (cell === null || cell === undefined) return null;
    if (typeof cell === "number") return cell;
    if (typeof cell === "string") {
      const stamp = stampMicros(cell);
      if (stamp !== null) return stamp;
    }
    throw new Unanswerable();
  };
  const decorated = rows.map((row, at) => ({
    row,
    at,
    keys: keys.map((key) => sortable(cellOf(row, key.column))),
  }));
  decorated.sort((a, b) => {
    for (let k = 0; k < keys.length; k += 1) {
      const { descending, nullsFirst } = keys[k];
      const x = a.keys[k];
      const y = b.keys[k];
      if (x === null && y === null) continue;
      if (x === null) return nullsFirst ? -1 : 1;
      if (y === null) return nullsFirst ? 1 : -1;
      if (x === y) continue;
      const less = x < y ? -1 : 1;
      return descending ? -less : less;
    }
    /* Ties in the order the rows were written (see POSITION). */
    return positionOf(a.row) - positionOf(b.row) || a.at - b.at;
  });
  return decorated.map((item) => item.row);
}

function project(rows: Row[], select: string, table: TableSnapshot): Row[] {
  if (select === "*") {
    if (table.columns) throw new Unanswerable();
    return rows.map((row) => {
      if (!(POSITION in row)) return row;
      const rest = { ...row };
      delete rest[POSITION];
      return rest;
    });
  }
  const columns = select.split(",").map((column) => column.trim());
  for (const column of columns) {
    /* Aliases, casts, embedded tables, json paths: the database's. */
    if (!/^[a-z_][a-z0-9_]*$/i.test(column)) throw new Unanswerable();
    if (table.columns && !table.columns.has(column)) throw new Unanswerable();
  }
  return rows.map((row) => {
    const out: Row = {};
    for (const column of columns) out[column] = cellOf(row, column);
    return out;
  });
}

/**
 * The database's answer to a read, from the snapshot, or null when the
 * snapshot cannot vouch for it and the read must really be made.
 */
export function answerFromSnapshot(
  snapshot: Snapshot,
  method: string,
  url: string,
  headers: Headers,
): Response | null {
  if (method !== "GET") return null;

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const match = /\/rest\/v1\/([a-z_][a-z0-9_]*)$/i.exec(parsed.pathname);
  if (!match) return null;
  const table = snapshot.tables.get(match[1]);
  if (!table) return null;

  /* Counts, single-object answers and ranges are the database's. */
  if (headers.get("prefer")?.includes("count")) return null;
  if (headers.get("accept")?.includes("vnd.pgrst")) return null;
  if (headers.get("range")) return null;

  let select = "*";
  let order: string | null = null;
  let limit: number | null = null;
  let offset: number | null = null;
  const filters: Filter[] = [];

  for (const [key, value] of parsed.searchParams) {
    if (key === "select") select = value;
    else if (key === "order") order = value;
    else if (key === "limit") limit = Number(value);
    else if (key === "offset") offset = Number(value);
    else if (key === "or" || key === "not.or") {
      filters.push({ column: "or", op: "or", negate: key === "not.or", value });
    } else {
      const filter = parseFilter(key, value);
      if (!filter) return null;
      filters.push(filter);
    }
  }
  if (limit !== null && !Number.isInteger(limit)) return null;
  if (offset !== null && !Number.isInteger(offset)) return null;

  try {
    if (!covered(table, filters, order, limit, offset)) return null;

    let rows = table.rows.filter((row) =>
      filters.every((filter) => matches(row, filter)),
    );
    if (order) rows = sortRows(rows, order);
    if (offset) rows = rows.slice(offset);
    if (limit !== null) rows = rows.slice(0, limit);
    const body = project(rows, select, table);

    return new Response(JSON.stringify(body), {
      status: 200,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-range": body.length > 0 ? `0-${body.length - 1}/*` : "*/*",
      },
    });
  } catch (caught) {
    if (caught instanceof Unanswerable) return null;
    throw caught;
  }
}

/**
 * A write inside the scope: what it touched can no longer be vouched for,
 * so its table leaves the snapshot (every table, for a function call).
 */
export function forgetWritten(snapshot: Snapshot, method: string, url: string): void {
  if (method === "GET" || method === "HEAD") return;
  let path: string;
  try {
    path = new URL(url).pathname;
  } catch {
    snapshot.tables.clear();
    return;
  }
  const match = /\/rest\/v1\/([a-z_][a-z0-9_]*)$/i.exec(path);
  if (match && match[1] !== "rpc") snapshot.tables.delete(match[1]);
  else snapshot.tables.clear();
}
