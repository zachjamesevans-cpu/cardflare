import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  STORE_TABS,
  SHOWCASE_TAB_ENABLED,
  flaresCount,
  matchCountLine,
  playersCount,
  regularsParts,
} from "@/lib/stores/store-page-copy";

const read = (path: string) => readFileSync(path, "utf8");

/*
 * The store profile's minimal pass (2026-12-24): Instagram's profile
 * shape, less on screen, nothing new. These hold the shape in place in
 * the app; the website's half is held by store-page.test.ts.
 */
describe("the words", () => {
  it("are one file on both platforms", () => {
    expect(read("mobile/src/store-page-copy.ts")).toBe(
      read("src/lib/stores/store-page-copy.ts"),
    );
  });

  it("counts people only as players and the room from away as Flares", () => {
    expect(playersCount(1)).toBe("1 player");
    expect(playersCount(6)).toBe("6 players");
    expect(flaresCount(1)).toBe("1 Flare");
    expect(flaresCount(22)).toBe("22 Flares");
  });

  it("says matches only when there are some", () => {
    expect(matchCountLine(0)).toBeNull();
    expect(matchCountLine(1)).toBe("1 match");
    expect(matchCountLine(3)).toBe("3 matches");
  });

  it("names locals, and says nothing without a name", () => {
    const text = (parts: ReturnType<typeof regularsParts>) =>
      parts?.map((part) => part.text).join("");
    expect(text(regularsParts(["Kaito", "Maya Chen"], 84))).toBe(
      "Kaito, Maya Chen and 82 others call this their local",
    );
    expect(text(regularsParts(["Kaito"], 2))).toBe(
      "Kaito and 1 other call this their local",
    );
    expect(text(regularsParts(["Kaito", "Maya"], 2))).toBe(
      "Kaito and Maya call this their local",
    );
    expect(text(regularsParts(["Kaito"], 1))).toBe("Kaito calls this their local");
    expect(regularsParts([], 84)).toBeNull();
    expect(
      regularsParts(["Kaito", "Maya Chen"], 84)?.filter((p) => p.name),
    ).toHaveLength(2);
  });

  it("keeps Showcase off the strip, its key still known", () => {
    expect(SHOWCASE_TAB_ENABLED).toBe(false);
    expect(STORE_TABS.map((tab) => tab.id)).toEqual(["posts", "events", "about"]);
  });
});

describe("the app's store profile", () => {
  const screen = read("mobile/src/screens/store-profile.tsx");
  const parts = read("mobile/src/store-parts.tsx");

  it("has no cover: the picture sits beside the numbers", () => {
    expect(screen).not.toMatch(/<StoreHero/);
    expect(screen).toMatch(/<StoreAvatar store=\{store\} \/>\s*<StatRow/);
    expect(parts).toMatch(/export function StoreHero/); // kept for later
  });

  it("puts the name and mark in the bar with share and the dots", () => {
    expect(screen).toMatch(/headerTitle: \(\) => <StoreTitle/);
    expect(screen).toMatch(/icon="share-outline" label=\{SHARE_PROFILE\}/);
    expect(screen).toMatch(/icon="ellipsis-horizontal" label=\{MORE_ACTIONS\}/);
  });

  it("moves home store behind the dots, with no row of its own", () => {
    expect(screen).not.toMatch(/HomeStoreToggle/);
    expect(screen).toMatch(/home \? REMOVE_HOME_STORE : MAKE_HOME_STORE/);
  });

  /* Message, not Directions, on a claimed store (2026-12-25); an
     unclaimed listing has nobody to answer and keeps Directions. */
  it("draws Follow and Message only in the action row", () => {
    const row = screen.slice(
      screen.indexOf("{/* Follow and Message"),
      screen.indexOf("{/* The room, while one is on"),
    );
    expect(row).toMatch(/FollowStoreButton/);
    expect(row).toMatch(/label=\{MESSAGE\}/);
    expect(row).toMatch(
      /navigation\.navigate\("StoreChat", \{ storeId: store\.storeId \}\)/,
    );
    expect(row).toMatch(/!store\.unclaimed \?/);
    expect(row).not.toMatch(/SHARE/);
  });

  /* 2026-12-25: no plan label; the bio clamps to two lines with More. */
  it("draws no Ultra label and clamps the bio to two lines", () => {
    expect(screen).not.toMatch(
      /cardflare <Text style=\{\{ color: colors\.accent \}\}>Ultra<\/Text> store/,
    );
    expect(parts).not.toMatch(/ULTRA\s*<\/Text>/);
    expect(parts).toContain("const BIO_LINES = 2;");
    expect(read("src/components/stores/store-description.tsx")).toContain(
      "line-clamp-2",
    );
    expect(read("mobile/src/store-page-copy.ts")).toContain(
      'export const MORE = "More";',
    );
  });

  it("keeps the live room to a heading that opens it and a row of cards", () => {
    const live = parts.slice(parts.indexOf("export function LivePreview"));
    expect(live).not.toMatch(/FaceStack/);
    expect(live).not.toMatch(/LIVE_AT/);
    expect(live).toMatch(/\{LIVE_TRADE_ROOM\}/);
    /* "● Live trade room · 3 matches", players muted, a chevron. */
    expect(live).toContain("{` · ${matchLine}`}");
    expect(live).not.toContain("ENTER_TRADE_ROOM");
    expect(live).toMatch(
      /playersCount\(read\.players\) : flaresCount\(read\.flareCount\)/,
    );
    /* From away nobody is counted: players stays null off the premises. */
    expect(live).toMatch(
      /let players: number \| null = null;\s*let matches = 0;\s*let flareCount = peek\.flareCount;\s*if \(here\)/,
    );
  });

  it("counts matches with the shared counter", () => {
    expect(parts).toMatch(/matches = roomMatchCount\(found\)/);
  });

  it("shows three tabs with the strip pinned under the bar", () => {
    expect(screen).toMatch(
      /sticky=\{viewport > 0 \? \{ y: scrollY, scrollTo, viewport \} : undefined\}/,
    );
    expect(screen).toMatch(/\.\.\.\(SHOWCASE_TAB_ENABLED/);
  });

  /* 2026-12-25: no line under a store post's name anywhere. */
  it("draws store posts with the name and time only", () => {
    expect(screen).not.toMatch(/<StorePostCard[\s\S]{0,80}quiet/);
    expect(read("mobile/src/store-post-card.tsx")).not.toContain("posted an update");
  });

  it("lists events with the compact Going control", () => {
    expect(screen).toMatch(/<NightGoing\s+compact/);
    expect(screen).toMatch(/`Board opens \$\{whenAt\(night\.boardOpensAt\)\}`/);
  });
});

describe("the tab pager", () => {
  const tabs = read("mobile/src/profile-tabs.tsx");

  /* Following the tab in front fought a tap's slide and carried it one
     page too far (found in the simulator, 2026-12-24). */
  it("sets its starting page once, never after", () => {
    expect(tabs).toMatch(/contentOffset=\{\{ x: openedOn\.current \* width, y: 0 \}\}/);
    expect(tabs).not.toMatch(/contentOffset=\{\{ x: active \* width/);
  });

  it("remembers each tab's place once the strip is pinned", () => {
    expect(tabs).toMatch(/leftAt\.current\[before\.key\] = y/);
    expect(tabs).toMatch(/Math\.max\(at, leftAt\.current\[after\.key\] \?\? at\)/);
  });
});

describe("About", () => {
  /* The founder (2026-12-24): "no need to have the bio repeated on a
     store page under about." The bio above the tabs says it once. */
  it("does not repeat the bio on either platform", () => {
    for (const path of [
      "mobile/src/screens/store-profile.tsx",
      "src/app/s/[storeId]/page.tsx",
    ]) {
      /* Handed to the bio as a prop, and drawn nowhere else. */
      expect(read(path)).not.toMatch(/(>|\n)\s*\{store\.description\}/);
    }
  });
});
