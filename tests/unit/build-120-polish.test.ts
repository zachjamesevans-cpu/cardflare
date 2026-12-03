import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { PING_LINE } from "@/lib/flares/who-has-it-copy";

/**
 * What the founder found on TestFlight build 120, held so it stays
 * fixed: the blocked profile, the Flare's add moment, the price chart's
 * placeholder, and the purchase's "Unlocking…".
 */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

describe("a profile you blocked", () => {
  const app = read("mobile/src/screens/player-profile.tsx");
  const web = read("src/components/players/blocked-profile.tsx");

  it("shows nothing of the profile: picture dimmed, what you did, Unblock", () => {
    const from = app.indexOf('if (hidden === "blocked") {');
    expect(from).toBeGreaterThan(-1);
    const branch = app.slice(from, app.indexOf("if (hidden) {", from));
    expect(branch).toContain("dimmed");
    expect(branch).toContain("`You blocked ${name}`");
    expect(branch).toContain('label="Unblock"');
    expect(branch).toContain('overflow: "hidden"');
    expect(branch).not.toContain("ScrollView");
    expect(branch).not.toContain("CoverBanner");
    expect(web).toContain("You blocked {displayName}");
    expect(web).toContain("opacity-40");
    expect(web).toContain("UnblockButton");
    expect(web).toContain("window.scrollTo({ top: 0 })");
  });

  it("brings the header back, so the page is never drawn under the status bar", () => {
    expect(app).toContain("const shown = profile !== null && hidden === null;");
  });

  it("says the same line on both platforms", () => {
    const line = /BLOCKED_LINE = "([^"]+)"/;
    expect(app.match(line)?.[1]).toBe(web.match(line)?.[1]);
  });

  it("is what the website's page draws for a block", () => {
    expect(read("src/app/p/[playerId]/page.tsx")).toContain("<BlockedProfile");
  });
});

describe("adding a card to the Flare", () => {
  it("says the promise in the same moment, no server asked", () => {
    expect(PING_LINE).toBe("We'll ping you when someone nearby has it.");
    expect(read("mobile/src/cart-toast.tsx")).toContain("{PING_LINE}");
    expect(read("src/components/flares/flare-button.tsx")).toContain("{PING_LINE}");
  });

  it("never blanks the composer's line while the server is asked", () => {
    const web = read("src/components/flares/who-has-it.tsx");
    expect(web).not.toContain("if (!answer) return null;");
    expect(web).toContain("min-h-8");
    expect(web).toContain("pingLine(cardIds.length)");
    const app = read("mobile/src/screens/flare-composer.tsx");
    expect(app).not.toContain("if (people === null) return null;");
    expect(app).toContain("minHeight: 28");
    expect(app).toContain("pingLine(cardIds.length)");
  });
});

describe("the price chart's placeholder", () => {
  const web = read("src/components/cards/price-chart.tsx");
  const app = read("mobile/src/price-chart.tsx");

  it("is a faint flat line in the card's colours, not a dark block", () => {
    expect(web).not.toContain("animate-pulse rounded-md bg-elevated");
    expect(web).toContain("text-border");
    expect(app).not.toContain(
      "<View style={{ height: HEIGHT, borderRadius: 6, backgroundColor: colors.elevated }} />",
    );
    expect(app).toContain("backgroundColor: colors.border");
  });

  it("fades the line in, over a soft gradient, with round ends", () => {
    expect(web).toContain("cf-fade-in");
    expect(web).toContain("<linearGradient");
    expect(web).toContain('strokeLinecap="round"');
    expect(app).toContain("<FadeIn>");
    expect(app).toContain("kit.LinearGradient");
    expect(app).toContain('strokeCap="round"');
    expect(app).toContain("opaque={false}");
  });

  it("writes no colour by hand on the website", () => {
    expect(web).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });
});

describe("a purchase's wait", () => {
  it("reads as unlocking from StoreKit's paid, on every buy sheet", () => {
    const sheets = read("mobile/src/shop-sheets.tsx");
    expect(sheets).toContain('export const UNLOCKING = "Unlocking…";');
    expect(sheets).toContain('.buyMoney(item, () => setPaying("unlocking"))');
    expect(sheets).toContain('.buyBundleMoney(bundle, () => setPaying("unlocking"))');
    expect(read("mobile/src/showcase-dress-sheet.tsx")).toContain(
      'setPaying("unlocking")',
    );
    expect(read("mobile/src/showcase-grid.tsx")).toContain(
      "buyWithMoney(playerId, { slug }, money, onPaid)",
    );
  });

  it("is owned from the server's answer, not after a second shop read", () => {
    const shop = read("mobile/src/screens/shop.tsx");
    expect(shop).toContain("patchItems(outcome.slugs, { owned: true });");
    expect(shop).toContain("void refreshShop();");
  });
});
