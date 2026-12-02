import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { HUNTS_ENABLED } from "@/lib/players/hunts-enabled";

/**
 * Hunts are hidden, not deleted (2026-12-02). The founder: "remove hunts
 * for now. we can bring it back in the future". One flag on each
 * platform, the two held byte for byte, and every player-facing hunts
 * surface asks it. These pin the GATE in each place, not the hunt UI
 * behind it, so flipping the flag back on restores what was there.
 */
const ROOT = resolve(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(resolve(ROOT, path), "utf8");

describe("the hunts flag", () => {
  it("is one file on both platforms", () => {
    expect(read("mobile/src/hunts-enabled.ts")).toBe(
      read("src/lib/players/hunts-enabled.ts"),
    );
  });

  it("is off", () => {
    expect(HUNTS_ENABLED).toBe(false);
  });

  it("gates the Feed's hunt name, link and 'started a hunt' on both platforms", () => {
    for (const path of [
      "src/components/feed/flare-feed-card.tsx",
      "mobile/src/flare-feed-card.tsx",
    ]) {
      const source = read(path);
      expect(source).toContain(
        'if (!HUNTS_ENABLED || !item.hunt) return "is looking for";',
      );
    }
    const web = read("src/components/feed/flare-feed-card.tsx");
    expect(web).toContain("hunt={HUNTS_ENABLED ? item.hunt : null}");
    expect(web).toMatch(/\{HUNTS_ENABLED &&\s+hunt &&/);
    const app = read("mobile/src/flare-feed-card.tsx");
    expect(app).toContain("const hunt = HUNTS_ENABLED ? huntProp : null;");
  });

  it("names a post after its hunt only while hunts show", () => {
    for (const path of ["src/lib/feed/card-copy.ts", "mobile/src/flare-copy.ts"]) {
      expect(read(path)).toContain(
        "(HUNTS_ENABLED ? post.hunt?.name?.trim() : undefined) || post.deckLabel?.trim()",
      );
    }
    expect(read("mobile/src/shared-post-bubble.tsx")).toContain(
      "(HUNTS_ENABLED ? post.hunt?.name : undefined)",
    );
  });

  it("never opens a hunt from the Feed or a post in the app", () => {
    expect(read("mobile/src/screens/home.tsx")).toContain(
      'HUNTS_ENABLED ? (huntId) => navigation.navigate("Hunt", { huntId }) : undefined',
    );
    const post = read("mobile/src/screens/flare-post.tsx");
    expect(post).toContain("hunt={HUNTS_ENABLED ? post.hunt : null}");
  });

  it("keeps the composer out of a hunt on both platforms", () => {
    const web = read("src/components/flares/flare-composer.tsx");
    expect(web).toMatch(/HUNTS_ENABLED &&\s+initialHuntId &&/);
    expect(web).toContain('{HUNTS_ENABLED && draft.hunt.kind === "existing" && (');
    expect(web).toContain("{HUNTS_ENABLED && posted.huntId && (");
    const app = read("mobile/src/screens/flare-composer.tsx");
    expect(app).toContain("if (!HUNTS_ENABLED || !initialHuntId) return;");
    expect(app).toContain('{HUNTS_ENABLED && draft.hunt?.kind === "existing" ? (');
  });

  it("drops 'On your hunt' from a card's page on both platforms", () => {
    const web = read("src/components/cards/card-page.tsx");
    expect(web).toContain(
      "const onHunt = HUNTS_ENABLED ? (you?.onHunt ?? null) : null;",
    );
    expect(web).toMatch(/HUNTS_ENABLED && row\.huntId\s+\? `\/hunts\//);
    const app = read("mobile/src/screens/card.tsx");
    expect(app).toContain("{HUNTS_ENABLED && you.onHunt ? (");
    expect(app).toMatch(/\? HUNTS_ENABLED\s+\? \(\) => navigation\.navigate\("Hunt"/);
  });

  it("sends the hunt pages to the profile while hunts are hidden", () => {
    expect(read("src/app/hunts/[huntId]/page.tsx")).toMatch(
      /if \(!HUNTS_ENABLED\) \{\s+redirect\(/,
    );
    expect(read("src/app/profile/hunts/page.tsx")).toContain(
      'redirect(HUNTS_ENABLED ? "/profile?tab=hunts" : "/profile");',
    );
    expect(read("src/app/p/[playerId]/hunts/page.tsx")).toContain(
      "redirect(HUNTS_ENABLED ? `/p/${playerId}?tab=hunts` : `/p/${playerId}`);",
    );
  });

  it("leaves the hunt milestones out while hunts are hidden", () => {
    expect(read("src/lib/players/milestone-rules.ts")).toContain(
      'MILESTONES.filter((milestone) => milestone.fact !== "huntsFinished")',
    );
  });

  it("drops the hunt shot from the app's demo shot list", () => {
    expect(read("mobile/src/screens/demo-shots.tsx")).toMatch(
      /\.\.\.\(HUNTS_ENABLED\s+\? \[\s+\{\s+title: "5\. A hunt"/,
    );
  });
});
