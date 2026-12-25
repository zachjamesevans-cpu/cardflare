/**
 * Who matters to you first (2026-12-24): your own group, then the
 * players holding the most cards that ring for you (the same "you hold
 * this" the tiles ring for), then everyone else in the board's order.
 * Stable: equal groups keep the order they came in. The banner that
 * used to say who matched is gone from the room; the order says it.
 * The app's room sorts its groups the same way (sortedGroups).
 */
export function matchedFirst<
  G extends { playerSessionId: string; entries: readonly { id: string }[] },
>(groups: readonly G[], youId: string, rings: { has(id: string): boolean }): G[] {
  const ringCount = (group: G) =>
    group.playerSessionId === youId
      ? 0
      : group.entries.filter((entry) => rings.has(entry.id)).length;
  return groups
    .map((group, order) => ({ group, order, rings: ringCount(group) }))
    .sort((a, b) => {
      const aMine = a.group.playerSessionId === youId ? 1 : 0;
      const bMine = b.group.playerSessionId === youId ? 1 : 0;
      return bMine - aMine || b.rings - a.rings || a.order - b.order;
    })
    .map(({ group }) => group);
}
