import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { filterChipStyles } from "@/components/ui/filter-chip";
import { titleRepeatsEvent } from "@/lib/feed/post-title";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

/**
 * One filter chip on both platforms (the founder, 2026-12-25: the
 * Shop's kinds wore an outlined lime pill, the room's games a solid
 * one). On: a faint accent wash with accent text. Off: the raised
 * charcoal step in primary text. Never a border, never a solid fill.
 */
describe("the shared filter chip", () => {
  it("is a wash when on and the raised step when off, on the web", () => {
    const on = filterChipStyles(true);
    const off = filterChipStyles(false);
    expect(on).toContain("bg-accent/10");
    expect(on).toContain("text-accent");
    expect(off).toContain("bg-elevated");
    expect(off).toContain("text-text-primary");
    for (const look of [on, off]) {
      expect(look).toContain("h-9");
      expect(look).toContain("rounded-full");
      expect(look).toContain("px-3.5");
      expect(look).toContain("text-sm");
      expect(look).toContain("font-semibold");
      expect(look).not.toMatch(/(^|\s)border(\s|-accent|$)/);
      expect(look).not.toContain("text-accent-contrast");
    }
  });

  it("matches in the app: same height, padding, type, no border", () => {
    const app = read("mobile/src/filter-chip.tsx");
    expect(app).toContain("FILTER_CHIP_HEIGHT = 36");
    expect(app).toContain(
      "backgroundColor: selected ? colors.accentTint : colors.elevated",
    );
    expect(app).toContain("selected ? colors.accent : colors.textPrimary");
    expect(app).toContain("paddingHorizontal: spacing(3.5)");
    expect(app).toContain('fontSize: 14, fontWeight: "600"');
    expect(app).not.toContain("borderWidth");
  });

  const WEB_ROWS = [
    "src/components/shop/shop-floor.tsx",
    "src/components/events/board-game-chips.tsx",
    "src/components/players/customize-hub.tsx",
    "src/components/binder/binder-page.tsx",
    "src/components/local/local-screen.tsx",
    "src/components/trades/history.tsx",
    "src/components/trades/log-trade-sheet.tsx",
    "src/components/local/thread-trade-block.tsx",
    "src/components/local/chat-cards.tsx",
    "src/components/flares/flare-composer.tsx",
    "src/components/cards/scan-card.tsx",
  ];
  const APP_ROWS = [
    "mobile/src/screens/shop.tsx",
    "mobile/src/board-game-chips.tsx",
    "mobile/src/screens/customize.tsx",
    "mobile/src/screens/binder.tsx",
    "mobile/src/screens/local.tsx",
    "mobile/src/screens/trade-history.tsx",
    "mobile/src/screens/log-trade.tsx",
    "mobile/src/card-picker.tsx",
    "mobile/src/screens/chat-pick.tsx",
    "mobile/src/binder-shelves.tsx",
    "mobile/src/screens/flare-composer.tsx",
    "mobile/src/card-viewer.tsx",
    "mobile/src/screens/traders.tsx",
    "mobile/src/screens/search-lab.tsx",
  ];

  it.each(WEB_ROWS)("%s draws its chips with FilterChip", (path) => {
    expect(read(path)).toMatch(/<FilterChip(Link)?\b/);
  });

  it.each(APP_ROWS)("%s draws its chips with FilterChip", (path) => {
    expect(read(path)).toContain("<FilterChip");
  });

  it("leaves no solid lime chip behind in the rows it replaced", () => {
    for (const path of WEB_ROWS) {
      expect(read(path)).not.toMatch(
        /rounded-full border[^"]*"[^)]*border-accent bg-accent text-accent-contrast/,
      );
    }
  });
});

describe("a store post that carries its event", () => {
  it("hides a title that is the event's name or starts with it", () => {
    expect(titleRepeatsEvent("OP-12 Prerelease, Saturday", "OP-12 Prerelease")).toBe(
      true,
    );
    expect(titleRepeatsEvent("OP-12 Prerelease", "OP-12 Prerelease")).toBe(true);
    expect(titleRepeatsEvent("  op-12   prerelease saturday", "OP-12 Prerelease")).toBe(
      true,
    );
  });

  it("keeps a title that says something else", () => {
    expect(titleRepeatsEvent("Openers night", "Open")).toBe(false);
    expect(titleRepeatsEvent("Seats left for Saturday", "OP-12 Prerelease")).toBe(
      false,
    );
    expect(titleRepeatsEvent("OP-12 Prerelease", null)).toBe(false);
    expect(titleRepeatsEvent("OP-12 Prerelease", "")).toBe(false);
  });

  it("is the same rule, byte for byte, in the app", () => {
    expect(read("mobile/src/post-title.ts")).toBe(read("src/lib/feed/post-title.ts"));
  });

  it("is asked by the card on both platforms, keeping the body", () => {
    const web = read("src/components/feed/store-post-card.tsx");
    expect(web).toContain("titleRepeatsEvent(item.title, item.event?.name)");
    expect(web).toContain("{showTitle && (");
    expect(web).toContain("{item.body && (");
    const app = read("mobile/src/store-post-card.tsx");
    expect(app).toContain(
      "titleRepeatsEvent(item.title, item.event?.name) ? null : item.title",
    );
    expect(app).toContain("body={item.body}");
  });
});

describe("the floating + on your own profile", () => {
  it("is off the app's Profile tab and on Feed and Nearby", () => {
    const dock = read("mobile/src/dock.tsx");
    const set = /NO_FLARE_BUTTON[^=]*= new Set\(\[([^\]]*)\]/.exec(dock)?.[1] ?? "";
    expect(set).toContain('"Profile"');
    expect(set).not.toContain('"Feed"');
    expect(set).not.toContain('"Nearby"');
  });

  it("is off the website's /profile only, not its sub-pages or other players", () => {
    const button = read("src/components/flares/flare-button.tsx");
    expect(button).toContain("/^\\/profile\\/?$/");
  });
});

describe("the Feed and Nearby top bar", () => {
  it("sits on the page's own surface on both tabs", () => {
    const header = read("mobile/src/collapsing-header.tsx");
    expect(header).toContain('FEED_LOOK === "open" ? colors.surface : colors.canvas');
    expect(header).toContain("backgroundColor: headerGround()");
  });
});
