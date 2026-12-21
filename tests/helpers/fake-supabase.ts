/**
 * An in-memory database that really filters, for tests that ask what a
 * piece of server code does rather than how it is written.
 *
 * It speaks the part of supabase-js the server uses, answers at most
 * `cap` rows a request the way the real API does (1000, silently), keeps
 * unique keys, and can be told to fail a table's next requests.
 */

export type Row = Record<string, unknown>;

type Failure = { table: string; op: string; times: number; code: string };

export class FakeDb {
  tables: Record<string, Row[]> = {};
  /** Every request made: "player_cards.select". */
  calls: string[] = [];
  cap = 1000;
  /** Unique keys by table, for insert conflicts. Null counts as a value. */
  unique: Record<string, string[][]> = {};
  private failures: Failure[] = [];
  private nextId = 1;

  /** Makes the next `times` requests of this kind fail. */
  fail(table: string, op: string, times = 1, code = "XX000"): void {
    this.failures.push({ table, op, times, code });
  }

  rows(table: string): Row[] {
    return (this.tables[table] ??= []);
  }

  count(call: string): number {
    return this.calls.filter((each) => each === call).length;
  }

  add(table: string, row: Row): Row {
    const full = {
      id: `${table}-${String(this.nextId++).padStart(6, "0")}`,
      created_at: new Date().toISOString(),
      ...row,
    };
    this.rows(table).push(full);
    return full;
  }

  private failing(table: string, op: string): { code: string } | null {
    const hit = this.failures.find(
      (each) => each.table === table && each.op === op && each.times > 0,
    );
    if (!hit) return null;
    hit.times -= 1;
    return { code: hit.code };
  }

  from = (table: string) => this.query(table);

  private query(table: string) {
    let op = "select";
    let payload: Row[] = [];
    let patch: Row = {};
    let conflict: string[] | null = null;
    let ignore = false;
    let head = false;
    let counted = false;
    let from = 0;
    let to = Infinity;
    const orders: { column: string; up: boolean }[] = [];
    const tests: ((row: Row) => boolean)[] = [];
    const cell = (row: Row, column: string) => row[column] ?? null;

    const run = () => {
      this.calls.push(`${table}.${op}`);
      const error = this.failing(table, op);
      if (error) return { data: null, error, count: null };
      const all = this.rows(table);
      const hit = all.filter((row) => tests.every((test) => test(row)));
      if (op === "insert" || op === "upsert") {
        const keys = conflict ? [conflict] : (this.unique[table] ?? []);
        const same = (a: Row, b: Row) =>
          keys.some((key) =>
            key.every((column) => cell(a, column) === cell(b, column)),
          );
        const written: Row[] = [];
        for (const row of payload) {
          const there = keys.length ? all.find((each) => same(each, row)) : undefined;
          if (there && op === "insert") {
            return { data: null, error: { code: "23505" }, count: null };
          }
          if (there) {
            if (!ignore) written.push(Object.assign(there, row));
            continue;
          }
          written.push(this.add(table, { ...row }));
        }
        return { data: written, error: null, count: written.length };
      }
      if (op === "update") {
        for (const row of hit) Object.assign(row, patch);
        return { data: hit, error: null, count: hit.length };
      }
      if (op === "delete") {
        this.tables[table] = all.filter((row) => !hit.includes(row));
        return { data: hit, error: null, count: hit.length };
      }
      const sorted = [...hit].sort((a, b) => {
        for (const { column, up } of orders) {
          const x = String(cell(a, column) ?? "");
          const y = String(cell(b, column) ?? "");
          if (x !== y) return (x < y ? -1 : 1) * (up ? 1 : -1);
        }
        return 0;
      });
      const last = Math.min(to + 1, from + this.cap);
      return {
        data: head ? null : sorted.slice(from, last).map((row) => ({ ...row })),
        error: null,
        count: counted ? hit.length : null,
      };
    };

    const compare = (column: string, value: unknown, ok: (order: number) => boolean) =>
      tests.push((row) => {
        const have = cell(row, column);
        if (have === null) return false;
        return ok(
          String(have) < String(value) ? -1 : String(have) > String(value) ? 1 : 0,
        );
      });
    const operator = (row: Row, column: string, name: string, value: string) =>
      name === "is"
        ? String(cell(row, column)) === value
        : name === "in"
          ? value
              .slice(1, -1)
              .split(",")
              .includes(String(cell(row, column)))
          : String(cell(row, column)) === value;

    const builder = {
      select: (_columns?: string, options?: { count?: string; head?: boolean }) => {
        head = options?.head === true;
        counted = Boolean(options?.count);
        return builder;
      },
      insert: (rows: Row | Row[]) => {
        op = "insert";
        payload = Array.isArray(rows) ? rows : [rows];
        return builder;
      },
      upsert: (
        rows: Row | Row[],
        options?: { onConflict?: string; ignoreDuplicates?: boolean },
      ) => {
        op = "upsert";
        payload = Array.isArray(rows) ? rows : [rows];
        conflict = options?.onConflict?.split(",") ?? null;
        ignore = options?.ignoreDuplicates === true;
        return builder;
      },
      update: (values: Row) => {
        op = "update";
        patch = values;
        return builder;
      },
      delete: () => {
        op = "delete";
        return builder;
      },
      eq: (column: string, value: unknown) => {
        tests.push((row) => cell(row, column) === value);
        return builder;
      },
      neq: (column: string, value: unknown) => {
        tests.push((row) => cell(row, column) !== value);
        return builder;
      },
      in: (column: string, values: readonly unknown[]) => {
        tests.push((row) => values.includes(cell(row, column)));
        return builder;
      },
      is: (column: string, value: unknown) => {
        tests.push((row) => cell(row, column) === value);
        return builder;
      },
      not: (column: string, name: string, value: unknown) => {
        tests.push((row) => !operator(row, column, name, String(value)));
        return builder;
      },
      like: (column: string, pattern: string) => {
        const regex = new RegExp(
          `^${pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*")}$`,
        );
        tests.push((row) => regex.test(String(cell(row, column) ?? "")));
        return builder;
      },
      gt: (column: string, value: unknown) => {
        compare(column, value, (order) => order > 0);
        return builder;
      },
      gte: (column: string, value: unknown) => {
        compare(column, value, (order) => order >= 0);
        return builder;
      },
      lt: (column: string, value: unknown) => {
        compare(column, value, (order) => order < 0);
        return builder;
      },
      lte: (column: string, value: unknown) => {
        compare(column, value, (order) => order <= 0);
        return builder;
      },
      or: (filter: string) => {
        const one = (part: string) => {
          const [column, name, ...rest] = part.split(".");
          return (row: Row) => operator(row, column, name, rest.join("."));
        };
        const branches = filter.split(/,(?![^(]*\))/).map((part) => {
          const all = /^and\((.*)\)$/.exec(part)?.[1].split(",").map(one);
          return all ? (row: Row) => all.every((test) => test(row)) : one(part);
        });
        tests.push((row) => branches.some((branch) => branch(row)));
        return builder;
      },
      order: (column: string, options?: { ascending?: boolean }) => {
        orders.push({ column, up: options?.ascending !== false });
        return builder;
      },
      limit: (count: number) => {
        to = from + count - 1;
        return builder;
      },
      range: (start: number, end: number) => {
        from = start;
        to = end;
        return builder;
      },
      maybeSingle: async () => {
        const { data, error } = run();
        return { data: data?.[0] ?? null, error };
      },
      single: async () => {
        const { data, error } = run();
        return { data: data?.[0] ?? null, error };
      },
      then: (
        resolve: (value: unknown) => unknown,
        reject?: (why: unknown) => unknown,
      ) => Promise.resolve().then(run).then(resolve, reject),
    };
    return builder;
  }
}
