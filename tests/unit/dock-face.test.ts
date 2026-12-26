import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

/*
 * The Profile tab is you (2026-12-25): the founder, "always make that ur
 * profile pic and if u have an animated profile border", saved locally
 * "so that the second the app is opened that is the icon".
 */
describe("the app's Profile tab", () => {
  const app = read("mobile/App.tsx");
  const face = read("mobile/src/my-face.ts");

  it("draws your picture and worn border", () => {
    expect(app).toContain('if (route.name === "Profile" && face) {');
    expect(app).toMatch(
      /<PlayerAvatar[\s\S]{0,200}ring=\{face\.ring\}[\s\S]{0,40}ringArt=\{face\.ringArt\}/,
    );
  });

  it("reads the saved face before the first screen", () => {
    expect(app).toMatch(
      /Promise\.all\(\[\s*hasSeenWelcome\(\),\s*storedAccessToken\(\),[\s\S]{0,160}loadMyFace\(\),\s*\]\)/,
    );
    expect(face).toContain('const KEY = "cf_my_face";');
    expect(face).toContain("AsyncStorage.setItem(KEY, JSON.stringify(next))");
  });

  it("keeps it current and forgets it on sign-out", () => {
    expect(read("mobile/src/screens/profile.tsx")).toContain(
      "rememberMyFace(result.profile);",
    );
    expect(face).toContain('if (state === "active") void refresh();');
    const settings = read("mobile/src/screens/settings.tsx");
    expect(settings.match(/forgetMyFace\(\);/g)?.length).toBeGreaterThanOrEqual(2);
  });
});

describe("the website's Profile tab", () => {
  const tabs = read("src/components/players/player-tabs.tsx");
  const counted = read("src/components/players/counted-tabs.tsx");
  const bar = read("src/components/players/player-tab-bar.tsx");

  it("draws your picture and worn border", () => {
    expect(tabs).toContain('tab.label === "Profile" && face ? (');
    expect(tabs).toMatch(/ring=\{face\.ring\}\s*ringArt=\{face\.ringArt\}/);
  });

  it("gets it from the server with the count, and keeps it in the browser", () => {
    expect(bar).toContain("dockFaceFor(playerId)");
    expect(bar).toContain("avatarWearFor([playerId])");
    expect(counted).toContain('const FACE_KEY = "cf_dock_face";');
    expect(counted).toContain("useSyncExternalStore(noSubscribe, readFace, noFace)");
  });
});
