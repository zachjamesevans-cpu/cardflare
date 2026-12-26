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
    expect(app).toContain("<ShopSkeleton failed={failed} width={width} />");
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
