/**
 * What a crash report may carry, decided before it leaves the phone
 * (crash-reports.ts hands these to the reporter).
 *
 * The reporter keeps a trail of what the app was doing, and that trail
 * is where people's details would be: the app asks the server for things
 * by address, so the Feed's own request carries where the phone is and a
 * search carries what was typed. A crash needs WHICH request came last,
 * never what was in it. So every address loses everything after the "?",
 * the console lines are dropped, and of the person only the random id
 * the reporter made for this install is kept, which is how one phone
 * crashing ten times is told from ten phones.
 *
 * Pure, and typed by shape rather than by the reporter's own types, so
 * tests/unit/app-crash-reports.test.ts can run it.
 */

/** An address without its question: no place, no search, no code. */
export function bareUrl(url: string): string {
  return url.split(/[?#]/)[0];
}

interface Crumb {
  category?: string;
  message?: string;
  data?: Record<string, unknown>;
}

/** Any address in a line of text, bare. */
const bareText = (text: string) => text.replace(/https?:\/\/[^\s"')]+/g, bareUrl);

/** One step of the trail, scrubbed, or null to leave it out. */
export function scrubCrumb<T extends Crumb>(crumb: T): T | null {
  /* A console line is written for a desk, not for a report. */
  if (crumb.category === "console") return null;
  const next: T = { ...crumb };
  if (typeof next.message === "string") next.message = bareText(next.message);
  if (next.data) {
    const data: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(next.data)) {
      /* The native half files the part after the "?" on its own. */
      if (key === "http.query" || key === "http.fragment") continue;
      data[key] = typeof value === "string" ? bareText(value) : value;
    }
    next.data = data;
  }
  return next;
}

interface Report {
  user?: { id?: string | number } & Record<string, unknown>;
  server_name?: string;
  request?: unknown;
  breadcrumbs?: Crumb[];
  contexts?: Record<string, Record<string, unknown> | undefined>;
  exception?: { values?: { value?: string }[] };
}

/** The whole report, scrubbed: what the phone sends is what this returns. */
export function scrubReport<T extends object>(report: T): T {
  const next = { ...report } as T & Report;
  next.user = next.user?.id === undefined ? undefined : { id: next.user.id };
  /* "Maya's iPhone": a phone is usually named after its owner. */
  delete next.server_name;
  delete next.request;
  if (next.contexts?.device) {
    const device = { ...next.contexts.device };
    delete device.name;
    next.contexts = { ...next.contexts, device };
  }
  if (next.breadcrumbs) {
    next.breadcrumbs = next.breadcrumbs.flatMap((crumb) => scrubCrumb(crumb) ?? []);
  }
  if (next.exception?.values) {
    next.exception = {
      ...next.exception,
      values: next.exception.values.map((each) =>
        typeof each.value === "string"
          ? { ...each, value: bareText(each.value) }
          : each,
      ),
    };
  }
  return next;
}
