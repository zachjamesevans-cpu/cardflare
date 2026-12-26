import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

/*
 * Nearby matches in the app (2026-12-26): one ranked list, reached from a
 * row at the top of Nearby, the daily push and its inbox row. Agreed with
 * the founder after a design review. The server and website are held by
 * nearby-matches.test.ts.
 */
describe("the app's Nearby matches", () => {
  const screen = read("mobile/src/screens/wanted.tsx");
  const home = read("mobile/src/screens/home.tsx");
  const entry = read("mobile/src/wanted-near-you.tsx");

  it("shares its words with the website, byte for byte", () => {
    expect(read("mobile/src/nearby-shared.ts")).toBe(read("src/lib/nearby/shared.ts"));
  });

  it("is one list, New then Earlier, no tabs", () => {
    expect(screen).toContain("navigation.setOptions({ title: NEARBY_MATCHES })");
    expect(screen).toContain(
      "{fresh.length > 0 ? <Heading>{MATCHES_NEW}</Heading> : null}",
    );
    expect(screen).toContain("<Heading>{MATCHES_EARLIER}</Heading>");
    expect(screen).not.toContain("TabStrip");
    expect(screen).toContain("void markMatchesSeen()");
  });

  it("opens the conversation from the row, first line written with @ cards", () => {
    expect(screen).toContain("draft: matchDraft(first, hasLabel, wantsLabel)");
    expect(screen).toContain("draftMentions: mentions");
    expect(screen).toContain("openDirectThread(person.player.playerId)");
    expect(screen).not.toMatch(/MessageButton|MessageIcon|priceCents|marketPrice/);
  });

  it("shows at most two cards a row, one from each side for a two-way trade", () => {
    expect(screen).toContain(
      'person.kind === "mutual" && person.has[0] && person.wants[0]',
    );
    expect(screen).toContain(".slice(0, 2)");
  });

  it("has one home on Nearby, and the Feed card and duplicates are off", () => {
    expect(home).toContain(
      '<MatchesEntry onOpen={() => navigation.navigate("WantedNearYou")} />',
    );
    expect(entry).toContain("export const WANTED_SUMMARY_ON_FEED = false;");
    expect(read("mobile/src/lab/mutual-card.tsx")).toContain(
      "export const MUTUAL_ON_NEARBY = false;",
    );
    expect(home).toContain('listed.filter((item) => item.kind !== "nearbyMatch")');
  });

  it("gives demo mode a list and a digest notice that names the cards", () => {
    const world = read("mobile/src/demo/demo-world.ts");
    expect(world).toContain("export function demoNearbyMatches(");
    expect(world).toContain(
      '"Kaito has the Portgas.D.Ace you want and is looking for your Umbreon."',
    );
    expect(read("mobile/src/demo/demo-server.ts")).toContain(
      'route === "/api/v1/nearby/matches"',
    );
    /* The Notifications row (2026-12-26): three faces, the count, Kaito's line. */
    expect(world).toContain(
      'faces: [noticeFace("kaito"), noticeFace("maya"), noticeFace("jordan")]',
    );
    expect(world).toContain('line: "Kaito has Portgas.D.Ace and wants your Umbreon."');
    expect(world).toContain(
      '"Maya Chen offered on your Flare", "“Mint, can bring it Friday”"',
    );
  });
});
