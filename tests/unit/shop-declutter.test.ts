import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import * as rules from "@/lib/shop/shop-rules";

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

/*
 * The shop, decluttered (2026-12-25, a design audit the founder
 * approved), the same words in the same order on the website and in the
 * app.
 */
describe("the shop, decluttered", () => {
  const floor = read("src/components/shop/shop-floor.tsx");
  const app = read("mobile/src/screens/shop.tsx");

  it("turns the gift banner into one row that opens the gift's preview", () => {
    for (const source of [floor, app]) {
      expect(source).toContain("giftedLine(gift.fromName, gift.name)");
      /* No close button and no Wear on the floor. */
      expect(source).not.toContain("DISMISS");
      expect(source).not.toMatch(/\bWEAR\b/);
    }
    /* Web: a button row with a chevron, opening the item sheet. */
    expect(floor).toContain("<ChevronRight");
    expect(floor).toContain("markGiftsSeenAction(entry.id)");
    expect(floor).toContain("gift={openGiftShown}");
    /* App: the same row, the same sheet. */
    expect(app).toContain("function GiftRow(");
    expect(app).toContain('name="chevron-forward"');
    expect(app).toContain("shopGiftsSeen(gift.id)");
    expect(app).toContain(
      "gift={{ fromName: openGift.fromName, note: openGift.note }}",
    );
    expect(app).not.toContain("GiftBanner");
    /* The preview says who sent it and what they wrote, and wears it. */
    expect(read("src/components/shop/item-sheet.tsx")).toContain(
      "giftedLine(gift.fromName, item.name)",
    );
    expect(read("mobile/src/shop-sheets.tsx")).toContain(
      "giftedLine(gift.fromName, item.name)",
    );
  });

  it("marks one gift seen, and still all of them for an older app", () => {
    expect(read("src/lib/shop/shop.ts")).toContain(
      'if (giftId) seen = seen.eq("id", giftId);',
    );
    const route = read("src/app/api/v1/shop/route.ts");
    expect(route).toContain('z.literal("gifts-seen"), id: z.guid().optional()');
    expect(route).toContain("markGiftsSeen(id, input.id)");
  });

  it("keeps the drop's name and clock, and drops the kicker and the tagline", () => {
    expect(app).not.toContain("NEW DROP");
    expect(app).not.toContain("drop.tagline");
    expect(floor).not.toContain("drop.tagline");
    expect(floor).toContain("<Countdown endsAt={drop.endsAt} />");
    expect(app).toContain("endsInLabel(drop.endsAt, now)");
  });

  it("drops Find your style's explainer and Shuffle, and keeps one sort and the chips", () => {
    expect("FIND_YOUR_STYLE_INFO" in rules).toBe(false);
    expect("SHUFFLE" in rules).toBe(false);
    for (const source of [floor, app]) {
      expect(source).not.toContain("FIND_YOUR_STYLE_INFO");
      expect(source).not.toContain("SHUFFLE");
      expect(source).toContain("SORT_LABEL");
      expect(source).toContain("KIND_LABEL");
    }
    expect(floor).not.toContain("<Info");
  });

  it("says prices whole on both, and no saving on a tile", () => {
    expect(read("mobile/src/shop-sheets.tsx")).toContain("{` ${OR} ${label(money)}`}");
    expect(app).not.toContain("savingLabel");
    expect(read("mobile/src/shop-sheets.tsx")).toContain(
      "setSavingLine(bundle.price, bundle.fullPrice)",
    );
  });
});

/*
 * The app's shop sat on a full-screen spinner: it waited for the shop
 * AND the whole profile (the heaviest read in the app) before drawing
 * anything, then read the shop again in demo mode.
 */
describe("the app's shop opens at once", () => {
  const app = read("mobile/src/screens/shop.tsx");

  it("has no spinner, and paints last visit's floor or the floor's shape", () => {
    expect(app).not.toContain("ActivityIndicator");
    expect(app).toContain(
      "<ShopSkeleton failed={failed} width={width} films={gridFilms} />",
    );
    expect(app).toContain('readCache<ShopFront>("shop", id)');
    expect(app).toContain('writeCache("shop", id, front)');
    expect(read("mobile/src/cache.ts")).toMatch(/\n {2}shop: 24 \* 60 \* 60 \* 1000,/);
  });

  it("draws the floor the moment the shop answers, not after the profile", () => {
    expect(app).not.toMatch(/Promise\.all\(\[\s*getShop\(\),\s*getProfile\(\)/);
    expect(app).toMatch(
      /const floor = getShop\(true\)\.then\(\(front\) => \{\s*setShop\(front\);/,
    );
  });

  it("knows the balance before the shop answers", () => {
    expect(app).toContain(
      "const balance = shop?.balance ?? profile?.embersBalance ?? null;",
    );
  });

  it("opens a sheet only on the fresh floor, never on the paint", () => {
    expect(app).toContain("const item = openItem && fresh ?");
    expect(app).toContain("openBundle && fresh ?");
  });

  it("draws the grid a batch at a time, the drop first", () => {
    expect(app).toContain("shown.slice(0, limit)");
    expect(app).toContain(
      "limit={shop.drop && !gridWarm ? GRID_FIRST_UNDER_DROP : gridLimit}",
    );
    expect(app).toContain(
      "InteractionManager.runAfterInteractions(() => setGridWarm(true))",
    );
  });
});

describe("one Embers balance", () => {
  it("pays milestones before the app's shop reads the balance, as the profile does", () => {
    const route = read("src/app/api/v1/shop/route.ts");
    expect(route).toContain('searchParams.get("settle") === "1"');
    expect(route).toContain("await checkMilestones(player.playerId)");
    expect(read("mobile/src/api.ts")).toContain(
      'settle ? "/api/v1/shop?settle=1" : "/api/v1/shop"',
    );
  });

  it("gives demo mode one number on the shop and the profile", () => {
    expect(read("mobile/src/demo/demo-shop.ts")).toContain(
      "let balance = DEMO_EMBERS;",
    );
    const server = read("mobile/src/demo/demo-server.ts");
    expect(server).toContain("profile.embersBalance = demoBalance();");
    expect(server).toContain("profile.embersEarned = DEMO_EMBERS;");
  });
});

/*
 * The first visit's first frame (2026-12-25, the design review's "most
 * unfinished-looking moment"): pink "Y" circles and empty tilted card
 * outlines while the profile loaded. Now the art is worn on a plain
 * face and a flat card, and the skeleton is the loaded page's own boxes.
 */
describe("the shop's first frame", () => {
  const app = read("mobile/src/screens/shop.tsx");
  const art = read("mobile/src/shop-art.tsx");
  const avatar = read("mobile/src/player-avatar.tsx");

  it("wears the art on a plain face until the profile lands, never an initial", () => {
    expect(app).toContain("standIn: !profile,");
    expect(art).toContain("standIn?: boolean;");
    /* Every avatar the shop draws passes it on. */
    const avatars = art.match(/<PlayerAvatar\b/g) ?? [];
    const standIns = art.match(/standIn=\{owner\.standIn\}/g) ?? [];
    expect(avatars.length).toBeGreaterThan(0);
    expect(standIns.length).toBe(avatars.length);
    /* The face draws no letter when it is a stand-in. */
    expect(avatar).toContain(") : standIn ? null : (");
  });

  it("gives a card with no picture a flat face, not an empty outline", () => {
    expect(read("mobile/src/cosmetic-card.tsx")).toContain(
      "backgroundColor: imageUrl ? colors.canvas : colors.elevated,",
    );
    const web = read("src/components/shop/look-preview.tsx");
    expect(web).toContain(
      '<span className="relative block aspect-[63/88] w-full rounded-[5px] bg-elevated" />',
    );
    expect(web).not.toContain("rounded-[5px] border border-border bg-elevated");
  });

  it("builds the skeleton from the loaded page's own boxes", () => {
    const skeleton = app.slice(
      app.indexOf("function ShopSkeleton("),
      app.indexOf("const BUNDLE_TILE"),
    );
    /* The real Find your style, with still tiles where the first land. */
    expect(skeleton).toContain("<FindYourStyle");
    expect(skeleton).toContain("standIns={4}");
    expect(app).toContain("<StandInTile key={index} width={tile} art={art} />");
    /* The banner's words, held invisibly, in the banner's own styles. */
    expect(skeleton).toContain("<Text style={[DROP_NAME, { opacity: 0 }]}>");
    expect(app).toContain("<Text style={DROP_NAME}>{drop.name}</Text>");
    /* The rail's tiles at the rail's sizes. */
    expect(skeleton).toContain("width: BUNDLE_TILE.w, height: BUNDLE_TILE.h");
    expect(skeleton).toContain("width: DROP_TILE.w, height: DROP_TILE.h");
    /* One flat stand-in: no initial, no tilt, no outline. */
    expect(skeleton).not.toContain("rotate");
    expect(skeleton).not.toContain("colors.border");
    /* A tile's words share their styles with the stand-in's. */
    expect(app).toContain("<Text numberOfLines={1} style={TILE_NAME}>");
    expect(app).toContain("<Text numberOfLines={1} style={TILE_KIND}>");
  });
});

describe("NEW, only on what you have not opened", () => {
  const app = read("mobile/src/screens/shop.tsx");
  const floor = read("src/components/shop/shop-floor.tsx");
  const tile = read("src/components/shop/item-tile.tsx");

  it("never on the featured drop's own pieces, never once opened", () => {
    const drop = { items: ["a"], bundles: ["set"] };
    const bundles = [
      { slug: "set", items: ["b", "c"] },
      { slug: "other", items: ["d"] },
    ];
    const featured = rules.featuredSlugs(drop, bundles);
    expect([...featured].sort()).toEqual(["a", "b", "c"]);
    expect(rules.featuredSlugs(null, bundles).size).toBe(0);

    const item = (
      slug: string,
      more: Partial<{ isNew: boolean; owned: boolean }> = {},
    ) => ({
      slug,
      isNew: true,
      owned: false,
      ...more,
    });
    const seen = new Set(["e"]);
    expect(rules.showsNew(item("a"), featured, seen)).toBe(false);
    expect(rules.showsNew(item("b"), featured, seen)).toBe(false);
    expect(rules.showsNew(item("d"), featured, seen)).toBe(true);
    expect(rules.showsNew(item("e"), featured, seen)).toBe(false);
    expect(rules.showsNew(item("d", { owned: true }), featured, seen)).toBe(false);
    expect(rules.showsNew(item("d", { isNew: false }), featured, seen)).toBe(false);
    /* Before the device has said what it has seen: no tag at all. */
    expect(rules.showsNew(item("d"), featured, null)).toBe(false);
  });

  it("asks the rule on both platforms, and opening a piece is seeing it", () => {
    expect(app).not.toContain("item.isNew ?");
    expect(app).toContain("showsNew(item, featured, seen)");
    expect(app).toContain("featuredSlugs(shop.drop, shop.bundles)");
    expect(app).toContain("if (slug) markSeen(slug);");
    expect(read("mobile/src/shop-seen.ts")).toContain('"cardflare.shop.seen.v1"');

    expect(floor).toContain("fresh={showsNew(item, featured, seen)}");
    expect(floor).toContain("featuredSlugs(drop, bundles)");
    expect(floor).toContain('if (next?.type === "item") markSeen(next.slug);');
    expect(read("src/components/shop/shop-seen.ts")).toContain(
      '"cardflare.shop.seen.v1"',
    );
    /* The drop's own big tiles never carry it. */
    const dropRail = floor.slice(
      floor.indexOf("{dropItems.map"),
      floor.indexOf("Find your style. */"),
    );
    expect(dropRail).not.toContain("fresh=");
  });

  it("is small and quiet: one word, no filled accent pill", () => {
    expect(rules.NEW_TAG).toBe("NEW");
    expect(app).toContain("{NEW_TAG}");
    expect(app).not.toContain(">NEW<");
    expect(tile).toContain("{NEW_TAG}");
    expect(tile).toContain("text-[9px]");
    expect(tile).not.toMatch(
      /bg-accent[^-/]*text-accent-contrast[^"]*">\s*\{NEW_TAG\}/,
    );
  });
});
