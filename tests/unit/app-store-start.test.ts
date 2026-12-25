import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

/*
 * The app's ways in for a shop owner (2026-12-25, the store signup
 * pass). The flow itself is on the website (store-start.test.ts); the
 * app opens it, from Settings and from an unclaimed store's page.
 */
describe("the app's door for shop owners", () => {
  it("shares the words with the website, byte for byte", () => {
    expect(read("mobile/src/store-start-copy.ts")).toBe(
      read("src/lib/stores/store-start-copy.ts"),
    );
  });

  it("offers it in Settings to someone who runs no store", () => {
    const settings = read("mobile/src/screens/settings.tsx");
    expect(settings).not.toContain("You do not run a store on cardflare.");
    expect(settings).toContain("(me?.staff ?? []).length === 0 ? (");
    expect(settings).toContain("{RUN_A_STORE}");
    expect(settings).toContain("Linking.openURL(`${API_BASE}${STORE_START_PATH}`)");
  });

  it("opens the flow on an unclaimed shop, with no anonymous form in the app", () => {
    const screen = read("mobile/src/screens/store-profile.tsx");
    expect(screen).toContain("<Title>{IS_THIS_YOURS}</Title>");
    expect(screen).toContain("label={CLAIM_IT}");
    expect(screen).not.toContain("function ClaimForm");
  });
});
