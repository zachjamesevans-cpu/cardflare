import type { BinderCard, FeedEntry, GoingPerson, NightMatches } from "../api";

/**
 * The experiments' pure rules (src/lab-flags.ts), kept free of React
 * Native so tests/unit/lab-experiments.test.ts can run them in Node.
 */

/** Does a card answer the search: its name, number or printing. */
export function labCardMatches(card: BinderCard, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [card.name, card.number, card.printingLabel ?? ""].some((field) =>
    field.toLowerCase().includes(q),
  );
}

/** Lower comes first. Kinds this build has never heard of go last. */
export function labNearbyRank(item: FeedEntry): number {
  switch (item.kind) {
    case "nearbyMatch":
      return 0;
    case "wanted":
      return 1;
    case "upcoming":
    case "storePost":
    case "eventUpdate":
      return 2;
    case "hunt":
      return 3;
    default:
      return 4;
  }
}

/**
 * Who's going, in the order that matters for trading: mutual matches,
 * people with cards you want, people who want yours, everyone else.
 * You stay first. Empty groups draw nothing.
 */
export function labGoingGroups(
  people: GoingPerson[],
  matches: NightMatches,
): { label: string | null; people: GoingPerson[] }[] {
  const mutual = new Set(matches.mutual.map((row) => row.player.playerId));
  const wantYours = new Set(matches.theyWant.map((row) => row.player.playerId));
  const you = people.filter((p) => p.you);
  const rest = people.filter((p) => !p.you);
  const groups = [
    { label: null, people: you },
    { label: "Mutual matches", people: rest.filter((p) => mutual.has(p.playerId)) },
    {
      label: "Have cards you want",
      people: rest.filter((p) => !mutual.has(p.playerId) && p.has > 0).sort((a, b) => b.has - a.has),
    },
    {
      label: "Want cards you have",
      people: rest.filter((p) => !mutual.has(p.playerId) && p.has === 0 && wantYours.has(p.playerId)),
    },
    {
      label: "Everyone else",
      people: rest.filter((p) => !mutual.has(p.playerId) && p.has === 0 && !wantYours.has(p.playerId)),
    },
  ];
  return groups.filter((group) => group.people.length > 0);
}
