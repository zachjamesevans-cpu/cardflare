export const DEFAULT_SIGNED_IN_PATH = "/store";

/**
 * Where a signed-in visitor with nowhere particular to go should land.
 *
 * A player who opens /login while signed in (the app's footer link, an old
 * bookmark) is a player, and their home is the Feed. Sending them to /store
 * bounced them through the console's "no store" rule onto their profile,
 * two hops to the wrong page. Stores, admins and accounts with no profile
 * yet keep the console, which already knows what to do with each of them.
 */
export function signedInHome(
  kind: string,
  /** The stores that named this player an organizer. They have a console to run. */
  organizerStoreIds: readonly string[] = [],
): string {
  return kind === "player" && organizerStoreIds.length === 0
    ? "/feed"
    : DEFAULT_SIGNED_IN_PATH;
}

/**
 * Constrains a post-sign-in redirect to somewhere on this site.
 *
 * Without this, `?next=https://evil.example` would turn the sign-in flow into
 * an open redirect — a phishing page reached through a genuine cardflare.gg
 * link, borrowing its credibility. Protocol-relative `//host` is rejected too,
 * since browsers treat it as an absolute URL.
 *
 * Kept free of server-only imports so it is directly unit-testable.
 */
export function safeNextPath(next: string | null | undefined): string {
  if (!next) return DEFAULT_SIGNED_IN_PATH;
  if (!next.startsWith("/")) return DEFAULT_SIGNED_IN_PATH;
  if (next.startsWith("//")) return DEFAULT_SIGNED_IN_PATH;
  // `/\evil.example` is normalised to a host by some browsers.
  if (next.startsWith("/\\")) return DEFAULT_SIGNED_IN_PATH;
  // Browsers drop tabs and newlines, so "/<tab>/evil.example" is a host too.
  if (/[\u0000-\u001f]/.test(next)) return DEFAULT_SIGNED_IN_PATH;

  return next;
}

/**
 * The same check, for telling "somewhere in particular" from "nowhere".
 *
 * `safeNextPath` answers both a missing and a hostile path with `/store`,
 * which reads downstream as somebody having asked for the console. A plain
 * player sign-in was sent there, and bounced off it, for that reason.
 */
export function askedPath(next: string | null | undefined): string | undefined {
  return next && safeNextPath(next) === next ? next : undefined;
}

/** Where a sign-in ends: where they were headed, or their own home. */
export async function landingPath(
  next: string | null | undefined,
  viewer: () => Promise<{ kind: string; organizerStoreIds?: readonly string[] }>,
): Promise<string> {
  const asked = askedPath(next);
  if (asked) return asked;

  /* Asked only when it is needed: working out who somebody is takes reads. */
  const who = await viewer();
  return signedInHome(who.kind, who.organizerStoreIds);
}

/** A path with `next` carried along, or the bare path when there is none. */
export function withNext(path: string, next: string | undefined): string {
  if (!next) return path;
  return `${path}${path.includes("?") ? "&" : "?"}next=${encodeURIComponent(next)}`;
}
