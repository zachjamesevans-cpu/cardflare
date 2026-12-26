import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { BINDER_COVERS, huntCover } from "@/lib/binder/covers";
import { huntRowLine } from "@/lib/players/hunt-copy";
import { huntCover as appHuntCover } from "../../mobile/src/binder-covers";
import { huntRowLine as appHuntRowLine } from "../../mobile/src/hunt-copy";

/**
 * Hunts drawn like binders, on both platforms.
 *
 * The founder: "Do you think the Hunts feature should just be binders
 * instead of lists? So it's all kinda the same language." A hunt
 * stays a hunt on the server; what changed is how it is drawn: a
 * cover on the Hunts tab, 3x3 pockets when it is open, and the word
 * "list" gone from every player-facing line. Read off the source,
 * because parity is the same words, the same controls and the same
 * drawing on the website and in the app; and run the two plain
 * modules side by side, because the cover and the row line are
 * computed, and a hunt must wear the same colour and say the same
 * numbers wherever it is opened.
 */

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

const web = {
  covers: read("src/lib/binder/covers.ts"),
  copy: read("src/lib/players/hunt-copy.ts"),
  pockets: read("src/components/binder/pockets.tsx"),
  binderPage: read("src/components/binder/binder-page.tsx"),
  panel: read("src/components/players/hunts-panel.tsx"),
  binder: read("src/components/players/hunt-binder.tsx"),
  detail: read("src/components/players/hunt-detail.tsx"),
  page: read("src/app/hunts/[huntId]/page.tsx"),
  zoom: read("src/components/cards/card-image-zoom.tsx"),
  ownProfile: read("src/app/profile/page.tsx"),
  playerProfile: read("src/app/p/[playerId]/page.tsx"),
};

const app = {
  covers: read("mobile/src/binder-covers.ts"),
  copy: read("mobile/src/hunt-copy.ts"),
  pockets: read("mobile/src/pockets.tsx"),
  binderScreen: read("mobile/src/screens/binder.tsx"),
  panel: read("mobile/src/hunts-panel.tsx"),
  binder: read("mobile/src/hunt-binder.tsx"),
  huntScreen: read("mobile/src/screens/hunt.tsx"),
  huntsScreen: read("mobile/src/screens/hunts.tsx"),
  zoom: read("mobile/src/ui.tsx"),
};

/** The six covers a hunt can wear, in the pinned order. */
const HUNT_COVERS = ["lime", "ember", "frost", "rose", "galaxy", "gold"] as const;

const IDS = [
  "a",
  "ab",
  "hunt-1",
  "hunt-2",
  "7f3c9a1e-4b2d-4c8e-9f0a-1b2c3d4e5f60",
  "0e1d2c3b-4a59-4687-9c0d-e1f2a3b4c5d6",
  "Green Zoro",
  "Wishlist upgrades",
  "",
  "zzzzzz",
];

/** What a person reads from a source file: strings and JSX text, never comments or code. */
function spoken(source: string): string[] {
  const noComments = source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
  const noImports = noComments.replace(
    /^import\s+(?:type\s+)?(?:[\w$*]+(?:\s+as\s+[\w$]+)?|\{[^}]*\}|[\w$]+\s*,\s*\{[^}]*\})\s+from\s+["'][^"']+["'];?$/gm,
    "",
  );
  const literals = [
    ...noImports.matchAll(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g),
  ].map((match) => match[0]);
  const jsxText = [...noImports.matchAll(/>([^<>{}]*[A-Za-z][^<>{}]*)</g)].map(
    (match) => match[1] ?? "",
  );
  return [...literals, ...jsxText];
}

describe("huntCover: the same colour from the same id on both platforms", () => {
  it("is one of the six covers, never charcoal, chosen by char codes modulo six", () => {
    for (const id of IDS) {
      let sum = 0;
      for (const char of id) sum += char.charCodeAt(0);
      const expected = HUNT_COVERS[sum % HUNT_COVERS.length];
      expect(huntCover(id), `web ${JSON.stringify(id)}`).toBe(expected);
      expect(appHuntCover(id), `app ${JSON.stringify(id)}`).toBe(expected);
      expect(huntCover(id)).not.toBe("charcoal");
      expect(BINDER_COVERS.some((cover) => cover.id === huntCover(id))).toBe(true);
    }
  });

  it("agrees across every id, and covers every colour", () => {
    const seen = new Set<string>();
    for (let index = 0; index < 200; index += 1) {
      const id = `hunt-${index}-${String.fromCharCode(97 + (index % 26))}`;
      expect(appHuntCover(id)).toBe(huntCover(id));
      seen.add(huntCover(id));
    }
    expect([...seen].sort()).toEqual([...HUNT_COVERS].sort());
  });

  it("is exported from the covers module on both, with the order pinned", () => {
    for (const [name, source] of [
      ["web", web.covers],
      ["app", app.covers],
    ] as const) {
      expect(source, name).toContain(
        "export function huntCover(huntId: string): BinderCoverId",
      );
      expect(source, name).toMatch(
        /"lime",\s*"ember",\s*"frost",\s*"rose",\s*"galaxy",\s*"gold",?\s*\]/,
      );
      expect(source, name).toContain("charCodeAt(");
    }
  });
});

describe("huntRowLine: the same words from the same numbers on both platforms", () => {
  it("says No cards yet, then cards and what is left", () => {
    const cases: [number, number, string][] = [
      [0, 0, "No cards yet"],
      [1, 1, "1 card · 1 left"],
      [1, 0, "1 card · All found"],
      [3, 2, "3 cards · 2 left"],
      [3, 0, "3 cards · All found"],
      [12, 12, "12 cards · 12 left"],
    ];
    for (const [cards, left, line] of cases) {
      expect(huntRowLine(cards, left), `web ${cards}/${left}`).toBe(line);
      expect(appHuntRowLine(cards, left), `app ${cards}/${left}`).toBe(line);
    }
    /* The middle dot is U+00B7, never a hyphen or a bullet. */
    expect(huntRowLine(2, 1)).toContain("·");
  });

  it("agrees across the grid", () => {
    for (let cards = 0; cards <= 20; cards += 1) {
      for (let left = 0; left <= cards; left += 1) {
        expect(appHuntRowLine(cards, left)).toBe(huntRowLine(cards, left));
      }
    }
  });

  it("lives in a plain module on both, with no React and no server import", () => {
    for (const source of [web.copy, app.copy]) {
      expect(source).toContain(
        "export function huntRowLine(cards: number, left: number): string",
      );
      expect(source).not.toContain('from "react"');
      expect(source).not.toContain('import "server-only"');
    }
  });
});

describe("the Hunts tab: one binder row per hunt", () => {
  it("draws the small cover with the hunt's name, the name in bold, the line, a chevron", () => {
    /* The website. */
    expect(web.panel).toContain(
      '<BinderCover cover={huntCover(hunt.id)} label={hunt.name} size="sm" />',
    );
    expect(web.panel).toContain("font-bold text-text-primary");
    expect(web.panel).toContain("{huntRowLine(hunt.cards.length, hunt.looking)}");
    expect(web.panel).toContain("<ChevronRight");
    expect(web.panel).toContain("href={`/hunts/${hunt.id}`}");
    expect(web.panel).toContain("hunts.map((hunt) =>");
    /* The app. */
    expect(app.panel).toContain("<BinderCover");
    expect(app.panel).toContain("huntCover(hunt.id");
    /* The app's row is compact: a small cover and found over a bar. */
    expect(app.panel).toContain('size="xs"');
    expect(app.panel).toContain("huntRowLine(");
    expect(app.panel).toContain('name="chevron-forward"');
    expect(app.panel).toContain("onOpen?: (huntId: string) => void");
  });

  it("opens the hunt's own page, and expands nothing in place", () => {
    expect(web.panel).not.toContain("aria-expanded");
    expect(web.panel).not.toContain("HuntDetail");
    expect(web.panel).not.toContain("ChevronDown");
    expect(app.panel).not.toContain("HuntExpanded");
    expect(app.panel).not.toContain("expanded");
    expect(app.huntScreen).toContain("<HuntBinder");
    expect(web.page).toContain("<HuntBinder");
  });

  it("never says Private, on either: every hunt is public", () => {
    /* The founder: "hunts should default to public and only be public." */
    for (const source of [web.panel, app.panel]) {
      expect(source).not.toContain('visibility === "private"');
      expect(source).not.toMatch(/>\s*Private\s*</);
    }
    expect(web.binder).not.toContain("Who can see it");
    expect(read("src/lib/players/hunts.ts")).toContain('visibility: "public",');
  });

  it("keeps the owner's New hunt control and the limit line", () => {
    expect(web.panel).toContain("New hunt");
    expect(web.panel).toContain("{hunts.length} of {limit}");
    expect(app.panel).toContain("New hunt");
  });

  it("says the empty state the same way on both", () => {
    /* What a hunt is: the app's sheet and empty pane, the web's pane. */
    const OWNER =
      "One home for the cards you’re after: the grails you’re chasing, the deck you’re building, the set you’re finishing. Everything in one tidy place, instead of a pile of separate Flares.";
    expect(web.panel).toContain(OWNER);
    expect(read("mobile/src/hunt-sheet.tsx")).toContain(OWNER);
    expect(app.panel).toContain("HUNT_EXPLAINER");
    for (const source of [web.panel, app.panel]) {
      expect(source).toContain("No hunts yet.");
    }
  });

  it("wears the crosshair, never the list with ticks, on every hunt surface", () => {
    /* The Hunts tab's rows wear the crosshair. The hunt page itself
       does not since 2026-10-11: its one mark is the progress ring, the
       founder having found the header "so jumbled" with more. */
    expect(web.panel).toContain("<Crosshair");
    for (const [name, source] of Object.entries(web)) {
      expect(source, `web ${name}`).not.toContain("ListChecks");
    }
    expect(app.panel).toContain('name="locate-outline"');
    for (const [name, source] of Object.entries(app)) {
      expect(source, `app ${name}`).not.toContain("format-list-checks");
    }
  });
});

describe("the hunt page: the open binder", () => {
  it("heads with the ring, the name and the owner's face, and says nothing twice", () => {
    /* The founder: "the block on top needs to change ... make it more
       pretty", then of the first ring: "says 3 to go and 4 cards twice
       on all hunts ... just looks so jumbled". Progress is the ring and
       only the ring; the owner is one line; their words only when they
       wrote some. Both platforms draw the same header. */
    for (const [name, source] of [
      ["web", web.binder],
      ["app", app.binder],
    ] as const) {
      expect(source, name).toContain("<HuntRing");
      expect(source, name).toContain("<PlayerAvatar");
      expect(source, name).toContain("Your hunt");
      expect(source, name).not.toContain("} to go");
      expect(source, name).not.toContain("huntRowLine(");
      expect(source, name).not.toContain(`{"'s hunt"}`);
      expect(source, name).not.toContain("&rsquo;s hunt");
    }
    expect(web.binder).toContain("{hunt.description && (");
    expect(app.binder).toContain("{hunt.description ? (");
    /* The ring names its count, so it can be the only one. */
    expect(read("src/components/players/hunt-detail.tsx")).toContain("FOUND");
    expect(app.panel).toContain("FOUND");
    /* The owner's face comes with the hunt, nested so the app API makes
       its path whole. */
    expect(read("src/lib/players/hunts.ts")).toContain("owner: {");
  });

  it("gives the owner the pencil and Share, and a visitor the owner's name and Share", () => {
    expect(web.binder).toContain('aria-label="Edit hunt"');
    expect(web.binder).toContain('title="Edit hunt"');
    expect(web.binder).toContain("<HuntEditForm");
    expect(web.binder).toContain('label="Share hunt"');
    expect(web.binder).toContain("href={`/p/${hunt.playerId}`}");
    /* The app edits in the sheet that starts a hunt. */
    expect(app.binder).toContain("<HuntSheet");
  });

  it("links back to the Hunts tab the row came from, on the web", () => {
    expect(web.page).toContain('"/profile?tab=hunts"');
    expect(web.page).toContain("`/p/${hunt.playerId}?tab=hunts`");
    /* Round 16: a plain chevron, no words (components/ui/back-link.tsx). */
    expect(web.page).toContain("<BackLink");
    expect(web.page).not.toContain("Back to your hunts");
  });

  it("draws 3x3 pockets, plain, with dots, no arrows", () => {
    /* No binder-page background or ring holes since 2026-12-22. */
    expect(web.binder).not.toContain("cfa-bg-binder-page");
    expect(web.binder).not.toContain("RingHoles");
    expect(web.binder).toContain("grid-cols-3");
    expect(web.binder).toContain("POCKETS_PER_PAGE");
    expect(web.binder).not.toContain("<PageArrow");
    expect(web.binder).toContain("<PageDots");
    /* The progress is the ring in the header (2026-10-11), not a bar. */
    expect(web.binder).toContain(
      "<HuntRing found={foundCopies} needed={neededCopies} />",
    );
    /* No hold to move: a hunt has no order of its own. */
    expect(web.binder).not.toContain("draggable");
    expect(web.binder).not.toContain("onDragStart");
    expect(app.binder).toContain("POCKETS_PER_PAGE");
    expect(app.binder).toContain("<PageDots");
    expect(app.binder).toContain(
      "<HuntRing found={totalFound} needed={totalNeeded} />",
    );
    expect(app.binder).not.toContain("onLongPress");
  });

  it("marks a found pocket with the found veil, chips found/needed when more than one is wanted", () => {
    /* One way of saying found across the product: black and white
       under the Feed's dark veil and its small white check, no lime. */
    expect(web.binder).toContain("dim={card.found}");
    expect(web.pockets).toContain('dim && "opacity-60 grayscale"');
    expect(web.binder).toMatch(/card\.found \? \([\s\S]*?<FoundVeil \/>/);
    expect(web.binder).not.toMatch(/card\.found \? \([\s\S]*?bg-accent py-0\.5/);
    expect(web.binder).toMatch(
      /card\.needed > 1 \? \(\s*<span[^>]*>\s*\{card\.foundCopies\}\/\{card\.needed\}/,
    );
    /* One copy wanted and still open: nothing. */
    expect(web.binder).toMatch(
      /\{card\.foundCopies\}\/\{card\.needed\}\s*<\/span>\s*\) : null\}/,
    );
    expect(app.binder).toContain('{done ? <StateBand state="found" /> : null}');
    expect(app.binder).not.toContain('name="checkmark"');
    expect(app.binder).toContain("{`${found}/${needed}`}");
  });

  it("puts found cards last, on the last pages, on both platforms", () => {
    /* The founder: "found cards in hunts need to filter to the bottom /
       last pages." Ordered by what the server last said, stably. */
    for (const source of [web.binder, app.binder]) {
      expect(source).toContain(
        ".sort((a, b) => Number(a.done) - Number(b.done) || a.at - b.at)",
      );
    }
  });

  it("gives the owner + pockets into the Flare composer, and a visitor empty ones", () => {
    expect(web.binder).toMatch(
      /yours \? \(\s*<AddPocket href=\{`\/flare\?hunt=\$\{encodeURIComponent\(hunt\.id\)\}`\} \/>\s*\) : \(\s*<EmptyPocket faint \/>/,
    );
    /* A visitor's empty pockets are faint dashed outlines, not black. */
    expect(app.binder).toMatch(/<EmptyPocket[\s\S]*?faint\s*\/>/);
    /* The trailing page always has them: one more page once the last is full. */
    expect(web.binder).toContain("Math.floor(cards.length / perPage) + 1");
    expect(web.binder).toContain("Math.max(1, Math.ceil(cards.length / perPage))");
    expect(app.binder).toMatch(/yours \? \(\s*<AddPocket/);
    expect(app.binder).toContain("<EmptyPocket");
  });

  it("opens Update progress with one stepper for the owner, with Undo and no invented remove", () => {
    expect(web.binder).toContain('title="Update progress"');
    expect(web.binder.match(/<Stepper/g)).toHaveLength(1);
    expect(web.binder).toContain(
      '{card.cardNumber} · {card.printingLabel ?? "Any printing"}',
    );
    expect(web.binder).toContain("{card.foundCopies} of {card.needed} found");
    expect(web.binder).toContain("wantsLine(card.needed, card.remaining)");
    expect(web.binder).toContain("h-[7.75rem] w-[5.5rem]");
    expect(web.binder).toContain("<UndoLine");
    expect(web.binder).toContain("progress.write(open, value)");
    expect(web.detail).toContain("setRequestFoundAction(card.requestId, next)");
    expect(web.binder).not.toContain("+1 found");
    /* Under the stepper, the way off the hunt; the words are pinned
       on both platforms in search-parity.test.ts. */
    expect(spoken(web.binder).join("\n")).toContain("Remove from hunt");
    expect(app.binder).toContain("Update progress");
    expect(app.binder.match(/<Stepper/g)).toHaveLength(1);
    expect(app.binder).toContain("<UndoLine");
    expect(app.binder).toContain("wantsLine(");
    expect(spoken(app.binder).join("\n")).toContain("Remove from hunt");
  });

  it("hands a visitor's pocket to the viewer with the Feed's picks, keyed by request", () => {
    /* The picks are the page's own store, through the post's context,
       so a pick outlives the viewer. */
    expect(web.binder).toContain("<OfferPicksContext.Provider value={picks}>");
    expect(web.binder).toContain("!yours && canOffer && !card.found");
    expect(web.binder).toContain("flareId: card.requestId");
    expect(web.binder).toContain('state: "open"');
    expect(web.binder).toContain("toggle: offer.selection.toggle");
    expect(web.binder).toContain("<HuntOfferFooter");
    expect(web.binder).toContain("<OfferReview");
    expect(web.binder).toContain("onSubmit={picks.submit}");
    expect(web.binder).toContain("Sign in to offer");
    expect(web.detail).toContain("offerOnHuntAction(");
    expect(web.detail).toContain("reviewLabel(");
    /* The words are the viewer's. */
    expect(web.zoom).toContain("HAVE_IT_COPY.button");
    expect(web.zoom).toContain("HAVE_IT_COPY.added");
    expect(app.binder).toContain("haveFor(card)");
    expect(app.binder).toContain('state: "open"');
    expect(app.binder).toContain("offerOnHunt(");
    expect(app.binder).toContain("<HuntOfferFooter");
    expect(app.zoom).toContain("HAVE_IT_COPY.button");
    expect(app.zoom).toContain("HAVE_IT_COPY.added");
  });
});

describe("the pockets are shared with the binder", () => {
  it("binder-page.tsx and binder.tsx import them rather than drawing their own", () => {
    expect(web.binderPage).toContain('from "@/components/binder/pockets"');
    expect(web.binder).toContain('from "@/components/binder/pockets"');
    for (const name of [
      "AddPocket",
      "EmptyPocket",
      "POCKETS_PER_PAGE",
      "PageDots",
      "PocketTile",
    ]) {
      expect(web.binder).toContain(name);
    }
    /* A binder is one grid (2026-12-22): no pages, so no dots or empties. */
    for (const name of ["AddPocket", "PocketTile"]) {
      expect(web.binderPage).toContain(name);
    }
    expect(web.binderPage).not.toContain("const COLUMNS =");
    expect(web.binderPage).not.toContain("function PocketTile");
    expect(web.binderPage).not.toContain("function AddPocket");
    for (const name of [
      "export const COLUMNS = 3;",
      "export const POCKETS_PER_PAGE = COLUMNS * COLUMNS;",
      "export const POCKET =",
      "export function PocketTile(",
      "export function EmptyPocket(",
      "export function AddPocket(",
      "export function PageDots(",
    ]) {
      expect(web.pockets).toContain(name);
    }
    expect(app.binderScreen).toContain('from "../pockets"');
    expect(app.binder).toContain('from "./pockets"');
    for (const name of [
      "export function pocketWidthFor(",
      "export function geometryFor(",
      "export function Pocket(",
      "export function EmptyPocket(",
      "export function AddPocket(",
      "export function PageFrame(",
      "export function PageDots(",
    ]) {
      expect(app.pockets).toContain(name);
    }
    expect(app.binderScreen).not.toContain("function Pocket(");
  });
});

describe("the word list has left every player-facing line about hunts", () => {
  const files = {
    "web hunt copy": web.copy,
    "web hunts panel": web.panel,
    "web hunt binder": web.binder,
    "web hunt detail": web.detail,
    "web hunt page": web.page,
    "app hunt copy": app.copy,
    "app hunts panel": app.panel,
    "app hunt binder": app.binder,
    "app hunt screen": app.huntScreen,
    "app hunts screen": app.huntsScreen,
  };

  it("in no string literal or JSX text, on either platform", () => {
    for (const [name, source] of Object.entries(files)) {
      const offenders = spoken(source).filter((text) => /\blist\b/i.test(text));
      expect(offenders, name).toEqual([]);
    }
  });

  it("and the old row machinery is gone from the website", () => {
    expect(web.detail).not.toContain("export function HuntDetail");
    expect(web.detail).not.toContain("HuntCardRow");
    expect(web.ownProfile).not.toContain("ownerName=");
    expect(web.playerProfile).toMatch(/<HuntsPanel hunts=\{profile\.hunts\} \/>/);
  });
});
