import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

/*
 * The founder (2026-11-27): "no need to have location in the main feed
 * section. that is for people you follow, dont really need to know how
 * close they are to you."
 */
describe("how far a post is", () => {
  it("shows on Nearby's posts only, on both platforms", () => {
    expect(read("mobile/src/flare-feed-card.tsx")).toContain(
      'item.tab === "nearby" && typeof item.milesAway === "number"',
    );
    expect(read("src/components/feed/flare-feed-card.tsx")).toMatch(
      /"tab" in item &&\s*item\.tab === "nearby" &&\s*typeof item\.milesAway === "number"/,
    );
  });
});

/*
 * One distance style everywhere a person is (2026-12-26): "Under 2 mi",
 * "4 mi" (shortMiles), never "1.9 mi away". Stores keep their own.
 */
describe("one distance style", () => {
  it("draws a Flare's distance with shortMiles on both platforms", () => {
    for (const path of [
      "mobile/src/flare-feed-card.tsx",
      "src/components/feed/flare-feed-card.tsx",
    ]) {
      const source = read(path);
      expect(source).toMatch(
        /export function awayLabel\(miles: number\): string \{\s*return shortMiles\(miles\);/,
      );
      expect(source).not.toContain("mi away`");
    }
  });

  it("sends a Flare's distance no finer than the label", () => {
    const repository = read("src/lib/feed/repository.ts");
    expect(repository).toContain("roundedMiles(milesApart(origin, posted))");
    expect(repository).not.toContain(
      "Math.round(milesApart(origin, posted) * 10) / 10",
    );
  });

  it("says a person's distance the one way in every helper", async () => {
    const nearby = await import("@/lib/nearby/shared");
    const local = await import("@/lib/local/shared");
    for (const miles of [0, 0.4, 1.9, 2, 2.8, 11.2, 48]) {
      expect(nearby.milesLabel(miles)).toBe(nearby.shortMiles(miles));
      expect(local.milesLabel(miles)).toBe(nearby.shortMiles(miles));
    }
    expect(nearby.shortMiles(1.9)).toBe("Under 2 mi");
    expect(nearby.shortMiles(4.2)).toBe("4 mi");
  });
});

describe("Nearby leads with yours", () => {
  it("draws your open Flares and trade binders first, on both platforms", () => {
    const app = read("mobile/src/screens/home.tsx");
    expect(app).toContain("<NearbyYours");
    expect(app).toContain("binders.filter((binder) => binder.forTrade)");
    const web = read("src/app/nearby/page.tsx");
    expect(web).toContain("tradeBinders.map((binder)");
    /* No "Yours" heading or "Players within N mi see these" line (2026-11-29). */
    expect(web).not.toContain("mi see these");
    expect(app).not.toContain("mi see these");
    expect(web).toContain("binders.filter((binder) => binder.forTrade)");
  });
});
