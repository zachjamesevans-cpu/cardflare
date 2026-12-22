/**
 * The match banner's words (experiment "composer", lab/composer-v2.tsx).
 * Pure, so tests/unit/lab-experiments.test.ts can hold the grammar.
 *
 * "nearby" only when the server said the lists were narrowed to the
 * viewer's area (CardPage.located); otherwise they are collectors
 * anywhere, and the line says so rather than claiming they are close.
 */
export function matchLine(count: number, intent: "want" | "showcase", near: boolean): {
  count: string;
  rest: string;
} {
  const who = `${near ? "nearby " : ""}${count === 1 ? "collector" : "collectors"}`;
  const rest =
    intent === "want"
      ? ` ${who} ${count === 1 ? "has" : "have"} cards you want`
      : ` ${who} ${count === 1 ? "wants" : "want"} your cards`;
  return { count: String(count), rest };
}

/**
 * When to buzz: a success the first time this composer finds anybody
 * for an intent, a light tap each time the unique count beats its best
 * so far, and nothing for a drop, a repeat, a refresh or a switch back
 * to an intent already seen. `best` is the high-water mark per intent.
 */
export function matchHaptic(
  best: Readonly<Record<string, number>>,
  intent: "want" | "showcase",
  count: number,
): "success" | "light" | null {
  const before = best[intent] ?? 0;
  if (count <= before) return null;
  return before === 0 ? "success" : "light";
}
