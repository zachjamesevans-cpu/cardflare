/**
 * A room as seen from outside it (2026-12-01): by someone who has not
 * said Going and is not checked in. The founder: "may be a safety issue
 * if someone sees theres a stacked room of people with expensive cards".
 *
 * So from outside: what people are looking for, and nothing else. No
 * names, no faces, no showcases of what they carry, no offers (which
 * name the person offering), no roster and no headcount. Wants reveal
 * nothing worth stealing. Who is there and what they have stays for the
 * people in the room.
 *
 * Plain: no server-only import, so the app's tests can read it too.
 */

/** Wants only, each under a stand-in that names nobody. */
export function remoteFlares<
  T extends { intent: string; displayName: string | null; playerSessionId: string },
>(entries: T[]): T[] {
  const stand = new Map<string, string>();
  return entries
    .filter((entry) => entry.intent === "want")
    .map((entry) => {
      const id = stand.get(entry.playerSessionId) ?? `someone-${stand.size + 1}`;
      stand.set(entry.playerSessionId, id);
      return { ...entry, displayName: null, playerSessionId: id };
    });
}
