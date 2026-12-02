import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { PRO_ENABLED as WEB } from "@/lib/billing/pro-enabled";
import { FREE_AT_LAUNCH, tierAllows } from "@/lib/tiers";
import { huntLimitFor } from "@/lib/players/hunts";
import { PRO_ENABLED as APP } from "../../mobile/src/pro-enabled";
import { SHOP_ENABLED } from "@/lib/shop/shop-enabled";

/**
 * Pro and the Embers shop are off for the App Store launch, on both
 * platforms, by one constant each (the founder, 2026-11-22). With no way
 * to buy Pro, a free player must not hit a Pro wall: those limits are
 * lifted for everyone. Whole-page scans stay Pro.
 *
 * The shop came back on its own (2026-12-03, shop-enabled.ts), rebuilt
 * at /shop: with it open, cosmetics are for everyone too, and its doors
 * follow SHOP_ENABLED rather than PRO_ENABLED.
 */
describe("the Pro switch", () => {
  it("is the same on the website and in the app, and off", () => {
    expect(APP).toBe(WEB);
    expect(WEB).toBe(false);
  });

  it("lifts the walls a free player could not get past", () => {
    expect(Object.keys(FREE_AT_LAUNCH).sort()).toEqual(
      [
        "animatedAvatar",
        ...(SHOP_ENABLED ? ["cosmetics"] : []),
        "moreHunts",
        "tradeHistory",
        "wholeListOnWall",
      ].sort(),
    );
    for (const tier of ["free", null, "nonsense"]) {
      expect(tierAllows(tier, "tradeHistory")).toBe(true);
      expect(tierAllows(tier, "moreHunts")).toBe(true);
      expect(tierAllows(tier, "animatedAvatar")).toBe(true);
      expect(tierAllows(tier, "wholeListOnWall")).toBe(true);
    }
    expect(huntLimitFor("free")).toBe(huntLimitFor("pro"));
  });

  it("keeps whole-page scans for Pro, and cosmetics while the shop is shut", () => {
    expect(tierAllows("free", "cosmetics")).toBe(SHOP_ENABLED);
    expect(tierAllows("free", "cardScanner")).toBe(false);
    expect(tierAllows("pro", "cosmetics")).toBe(true);
  });

  it("hides Pro's doors, and the shop's behind its own switch, on both platforms", () => {
    const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
    /* The shop icon on your profile. */
    expect(read("mobile/src/screens/profile.tsx")).toMatch(
      /\{SHOP_ENABLED \? \(\s*<View ref=\{tourShop\} collapsable=\{false\}>\s*<HeaderButton\s*icon="storefront-outline"/,
    );
    expect(read("src/app/profile/page.tsx")).toMatch(
      /\{SHOP_ENABLED \? \(\s*<Link\s*href="\/shop"\s*data-tour="profile:shop"/,
    );
    /* The Feed's shop card, for both, from the server. (Its pack card
       went with the shop's Packs tab, 2026-12-03.) */
    expect(read("src/lib/feed/repository.ts")).toContain(
      "SHOP_ENABLED ? shopItem(playerId, balance) : Promise.resolve([] as ShopItem[])",
    );
    expect(read("src/lib/feed/repository.ts")).not.toContain("packItem(");
    /* Settings' Pro card. */
    expect(read("mobile/src/screens/settings.tsx")).toContain(
      "{PRO_ENABLED ? <ProCard /> : null}",
    );
    expect(read("src/app/profile/settings/settings-content.tsx")).toMatch(
      /const proCard =\s*PRO_ENABLED && playerId \? \(/,
    );
    /* The shop page, and /pro for anybody not already on it. */
    expect(read("src/app/shop/page.tsx")).toContain(
      'if (!SHOP_ENABLED) redirect("/profile");',
    );
    expect(read("src/app/pro/page.tsx")).toContain(
      'if (!PRO_ENABLED && (!plan || plan.state === "none")) redirect("/");',
    );
    /* Edit profile is the Profile tab alone. */
    expect(read("mobile/src/screens/edit-profile.tsx")).toContain(
      'const tab: EditTab = SHOP_ENABLED ? chosenTab : "profile";',
    );
  });
});
