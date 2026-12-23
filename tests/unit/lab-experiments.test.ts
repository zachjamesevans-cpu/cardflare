import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

/*
 * The UX v2 sandbox's experiments (mobile/src/lab-flags.ts). Loaded at
 * run time from a path the website's tsc does not follow, as the demo
 * mode tests do: the app's own tsc checks these files in full.
 */
vi.mock("@react-native-async-storage/async-storage", () => {
  const store = new Map<string, string>();
  return {
    default: {
      getItem: async (key: string) => store.get(key) ?? null,
      setItem: async (key: string, value: string) => void store.set(key, value),
      removeItem: async (key: string) => void store.delete(key),
    },
  };
});

const FLAGS = "../../mobile/src/lab-flags";
const LOGIC = "../../mobile/src/lab/lab-logic";
const POCKETS = "../../mobile/src/pocket-math";

/* Local shapes, not `typeof import(...)`: a type import would walk
   into React Native and break the website's tsc (its FormData). */
type Flag = string;
type Pocketed = { pocket: number };
type Card = Pocketed & { name: string; number: string; printingLabel: string | null };
type Person = { playerId: string; you: boolean; has: number };
const flags = (await import(/* @vite-ignore */ FLAGS)) as {
  LAB_FLAGS: readonly { key: Flag }[];
  labFlag: (flag: Flag) => boolean;
  setLabFlag: (flag: Flag, on: boolean) => void;
  setAllLabFlags: (on: boolean) => void;
};
const logic = (await import(/* @vite-ignore */ LOGIC)) as {
  labCardMatches: (card: Card, query: string) => boolean;
  labNearbyRank: (item: never) => number;
  labGoingGroups: <P extends Person>(
    people: P[],
    matches: never,
  ) => { label: string | null; people: P[] }[];
};
const pockets = (await import(/* @vite-ignore */ POCKETS)) as {
  pagesFor: (cards: readonly Pocketed[], owner: boolean) => number;
  pageOf: <T extends Pocketed>(cards: readonly T[], page: number) => (T | undefined)[];
};

const read = (path: string) =>
  readFileSync(resolve(__dirname, "../../mobile", path), "utf8");

describe("the experiment switches", () => {
  it("has eleven switches: ten live for everyone, originalComposer dev-only and off", () => {
    expect(flags.LAB_FLAGS.map((f) => f.key)).toEqual([
      "cardMentionsEnabled",
      "originalComposer",
      "binders",
      "feed",
      "mutual",
      "nearby",
      "events",
      "bring",
      "cosmetics",
      /* The sign-in redesign (2026-12-23, lab/sign-in-v2.tsx). */
      "signInV2Enabled",
      "signUpV2Enabled",
    ]);
    /* Live since 2026-12-23: every switch the founder had on. */
    for (const f of flags.LAB_FLAGS) {
      expect(flags.labFlag(f.key), f.key).toBe(f.key !== "originalComposer");
    }
  });

  it("can never turn a dev-only switch on outside a development build", () => {
    /* Node has no __DEV__: the same as a release binary. */
    flags.setAllLabFlags(true);
    flags.setLabFlag("originalComposer", true);
    expect(flags.labFlag("originalComposer")).toBe(false);
  });

  it("registers every experiment screen under __DEV__ only", () => {
    const app = read("App.tsx");
    for (const name of ["Experiments", "LabBring"]) {
      const at = app.indexOf(`name="${name}"`);
      expect(at, name).toBeGreaterThan(0);
      expect(app.lastIndexOf("{__DEV__ ? (", at), name).toBeGreaterThan(
        app.lastIndexOf(") : null}", at),
      );
    }
    /* No Experiments button in any build (2026-12-23). */
    expect(read("src/screens/settings.tsx")).not.toContain(
      'navigation.navigate("Experiments")',
    );
  });

  it("is asked by every screen it changes", () => {
    const asks: [string, string][] = [
      ["src/screens/binder.tsx", 'useLabFlag("binders")'],
      ["src/screens/flare-composer.tsx", 'useLabFlag("originalComposer")'],
      ["src/card-mention-input.tsx", 'useLabFlag("cardMentionsEnabled")'],
      ["src/screens/home.tsx", 'useLabFlag("feed")'],
      ["src/screens/home.tsx", 'useLabFlag("nearby")'],
      ["src/lab/mutual-card.tsx", 'useLabFlag("mutual")'],
      ["src/screens/whos-going.tsx", 'useLabFlag("events")'],
      ["src/lab/events-lab.tsx", 'useLabFlag("bring")'],
      ["src/cosmetic-card.tsx", 'useLabFlag("cosmetics")'],
    ];
    for (const [file, ask] of asks) expect(read(file), `${file} ${ask}`).toContain(ask);
  });

  it("never writes What to bring's packed column or a trade offer", () => {
    for (const file of ["src/lab/events-lab.tsx", "src/screens/trade-compare.tsx"]) {
      const source = read(file);
      expect(source, file).not.toMatch(/\bsetPacked\(\s*eventId/);
      expect(source, file).not.toContain("createTradeOffer");
      expect(source, file).not.toContain("answerTradeOffer");
    }
  });
});

const card = (pocket: number, name = `Card ${pocket}`) => ({
  entryId: `e${pocket}`,
  pocket,
  cardId: `c${pocket % 700}`,
  name,
  number: String(pocket),
  imageUrl: null,
  printingLabel: pocket % 3 === 0 ? "Alt art" : null,
  quantity: 1,
  note: null,
  onYourHunt: pocket % 50 === 0,
});

describe("a 2,000-card binder", () => {
  const big = Array.from({ length: 2000 }, (_, i) => card(i < 1000 ? i : i + 4));

  it("pages and searches it quickly, keeping the owner's gaps", () => {
    const started = performance.now();
    const pages = pockets.pagesFor(big, false);
    const hits = big.filter((c) => logic.labCardMatches(c, "alt art"));
    const page = pockets.pageOf(big, 111);
    const took = performance.now() - started;
    expect(pages).toBe(Math.ceil(2004 / 9));
    expect(hits.length).toBe(big.filter((c) => c.printingLabel).length);
    /* Pockets 1000-1003 were left empty on purpose and stay empty. */
    expect(pockets.pageOf(big, 111).filter(Boolean).length).toBe(
      page.filter(Boolean).length,
    );
    expect(big.some((c) => c.pocket >= 1000 && c.pocket < 1004)).toBe(false);
    expect(took).toBeLessThan(100);
  });

  it("matches a search on name, number or printing, ignoring case and spaces", () => {
    const c = card(9, "Monkey.D.Luffy");
    expect(logic.labCardMatches(c, "  luffy ")).toBe(true);
    expect(logic.labCardMatches(c, "9")).toBe(true);
    expect(logic.labCardMatches(c, "alt")).toBe(true);
    expect(logic.labCardMatches(c, "zoro")).toBe(false);
    expect(logic.labCardMatches(c, "")).toBe(true);
  });
});

describe("Nearby's order", () => {
  it("puts wanted near you, then events, then Flares; unknown kinds last", () => {
    const kinds = ["hunt", "storePost", "mystery", "nearbyMatch", "upcoming", "wanted"];
    const sorted = kinds
      .map((kind) => ({ kind }) as never)
      .sort((a, b) => logic.labNearbyRank(a) - logic.labNearbyRank(b))
      .map((item: { kind: string }) => item.kind);
    expect(sorted).toEqual([
      "nearbyMatch",
      "wanted",
      "storePost",
      "upcoming",
      "hunt",
      "mystery",
    ]);
  });
});

describe("Who's going for a 500-person night", () => {
  const people = Array.from({ length: 500 }, (_, i) => ({
    playerId: `p${i}`,
    displayName: `Player ${i}`,
    avatarUrl: null,
    you: i === 250,
    following: false,
    has: i % 10 === 0 ? (i % 7) + 1 : 0,
    binder: null,
    moreBinders: 0,
  }));
  const player = (id: string) => ({ playerId: id }) as never;
  const matches = {
    summary: { total: 0, cardsHuntingHere: 0, playersWantYours: 0, mutual: 3 },
    mutual: ["p0", "p10", "p20"].map((id) => ({
      player: player(id),
      youWant: [],
      theyWant: [],
    })),
    theyHave: [],
    theyWant: ["p0", "p3", "p5"].map((id) => ({ player: player(id), cards: [] })),
    bring: [],
    perPlayer: {},
  };

  it("keeps everyone exactly once, you first, then mutual, have, want, the rest", () => {
    const started = performance.now();
    const groups = logic.labGoingGroups(people, matches as never);
    expect(performance.now() - started).toBeLessThan(50);
    expect(groups.map((g) => g.label)).toEqual([
      null,
      "Mutual matches",
      "Have cards you want",
      "Want cards you have",
      "Everyone else",
    ]);
    const all = groups.flatMap((g) => g.people.map((p) => p.playerId));
    expect(all.length).toBe(500);
    expect(new Set(all).size).toBe(500);
    expect(groups[0].people[0].playerId).toBe("p250");
    expect(groups[1].people.map((p) => p.playerId)).toEqual(["p0", "p10", "p20"]);
    expect(groups[3].people.map((p) => p.playerId)).toEqual(["p3", "p5"]);
    const haves = groups[2].people.map((p) => p.has);
    expect([...haves].sort((a, b) => b - a)).toEqual(haves);
  });
});

const MATCH_COPY = "../../mobile/src/lab/match-copy";
const copy = (await import(/* @vite-ignore */ MATCH_COPY)) as {
  matchLine: (
    count: number,
    intent: string,
    near: boolean,
  ) => { count: string; rest: string };
  matchHaptic: (
    best: Record<string, number>,
    intent: string,
    count: number,
  ) => string | null;
};

describe("Send a Flare's match banner (2026-12-22)", () => {
  const say = (count: number, intent: string, near = true) => {
    const line = copy.matchLine(count, intent, near);
    return `${line.count}${line.rest}`;
  };

  it("says how many collectors, in the right grammar, for each intent", () => {
    expect(say(3, "want")).toBe("3 nearby collectors have cards you want");
    expect(say(1, "want")).toBe("1 nearby collector has cards you want");
    expect(say(2, "showcase")).toBe("2 nearby collectors want your cards");
    expect(say(1, "showcase")).toBe("1 nearby collector wants your cards");
  });

  it("only says nearby when the server narrowed the lists to the viewer's area", () => {
    expect(say(2, "want", false)).toBe("2 collectors have cards you want");
  });

  it("buzzes once for the first find, lightly for a new best, never for a drop or a repeat", () => {
    expect(copy.matchHaptic({}, "want", 3)).toBe("success");
    expect(copy.matchHaptic({ want: 3 }, "want", 5)).toBe("light");
    expect(copy.matchHaptic({ want: 5 }, "want", 5)).toBeNull();
    expect(copy.matchHaptic({ want: 5 }, "want", 2)).toBeNull();
    /* Switching back to an intent already seen does not buzz again. */
    expect(copy.matchHaptic({ want: 3, showcase: 2 }, "want", 3)).toBeNull();
    expect(copy.matchHaptic({ want: 3 }, "showcase", 1)).toBe("success");
  });

  it("counts each collector once and drops a stale answer", () => {
    const source = read("src/lab/composer-v2.tsx");
    expect(source).toContain("seen.set(entry.player.playerId, entry.player)");
    expect(source).toContain("if (mine !== generation.current) return;");
    expect(source).toContain("if (count === 0) return null;");
  });

  it("is every build's composer, the original a development switch away", () => {
    const composer = read("src/screens/flare-composer.tsx");
    expect(composer).toContain('const v2 = !useLabFlag("originalComposer");');
  });
});
