import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { WELCOME_WALL_ROWS } from "@/lib/onboarding/welcome-wall";
import { WALL_ROW_SECONDS as WEB_SECONDS } from "@/components/onboarding/welcome-wall";
// A plain .mjs script (allowJs); ROWS is its list.
import { ROWS } from "../../scripts/welcome-cards.mjs";

/*
 * The front door's wall of cards. The founder (2026-12-02): "a carousel
 * of all the TCG's most popular cards ... this needs to load instantly
 * and shouldn't 'pop in'. delete the 'at a store, scan the code' text
 * ... once you click create account, the background should blur but
 * still have that card carousel."
 */
const ROOT = resolve(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(resolve(ROOT, path), "utf8");

type Row = [string, string, string][];
const files = (ROWS as Row[]).flatMap((row) =>
  row.map(([game, id]) => `${game}-${id}`.toLowerCase() + ".jpg"),
);

describe("the welcome wall's pictures", () => {
  it("is four rows of six famous cards, all different", () => {
    expect(ROWS).toHaveLength(4);
    for (const row of ROWS as Row[]) expect(row).toHaveLength(6);
    expect(new Set(files).size).toBe(files.length);
  });

  it("ships every card in the app and on the website, the same small file", () => {
    let total = 0;
    for (const file of files) {
      const app = resolve(ROOT, "mobile/assets/welcome-cards", file);
      const web = resolve(ROOT, "public/welcome-cards", file);
      expect(existsSync(app), app).toBe(true);
      expect(existsSync(web), web).toBe(true);
      expect(readFileSync(app).equals(readFileSync(web))).toBe(true);
      const size = statSync(app).size;
      expect(size).toBeLessThan(80 * 1024);
      total += size;
    }
    /* Nothing left over that the wall does not draw. */
    expect(readdirSync(resolve(ROOT, "mobile/assets/welcome-cards")).sort()).toEqual(
      [...files].sort(),
    );
    expect(total).toBeLessThan(2 * 1024 * 1024);
  });

  it("is bundled in the app: a literal require per card, no network", () => {
    const table = read("mobile/src/welcome-wall-cards.ts");
    for (const file of files) {
      expect(table).toContain(`require("../assets/welcome-cards/${file}")`);
    }
    const wall = read("mobile/src/welcome-wall.tsx");
    expect(wall).not.toMatch(/https?:\/\//);
    expect(wall).not.toContain("uri:");
    /* Decoded into memory before it shows, then shown whole. */
    expect(wall).toContain("Image.loadAsync(card.source)");
    expect(wall).toContain("useNativeDriver: true");
    expect(wall).toContain("isReduceMotionEnabled");
    /* The launch path loads neither (welcome.tsx). */
    expect(wall).not.toContain("react-native-reanimated");
    expect(wall).not.toContain("@shopify/react-native-skia");
  });

  it("lists the same cards in the same order on both platforms", () => {
    const appNames = [
      ...read("mobile/src/welcome-wall-cards.ts").matchAll(/name: ("[^"]+")/g),
    ].map((m) => JSON.parse(m[1]) as string);
    const webCards = WELCOME_WALL_ROWS.flat();
    expect(webCards.map((card) => card.name)).toEqual(appNames);
    expect(webCards.map((card) => card.src)).toEqual(
      files.map((file) => `/welcome-cards/${file}`),
    );
  });

  it("drifts at the same speeds on both platforms", () => {
    const app = read("mobile/src/welcome-wall.tsx");
    expect(app).toContain(
      `export const WALL_ROW_SECONDS = [${WEB_SECONDS.join(", ")}] as const;`,
    );
  });
});

describe("the app's front door", () => {
  const welcome = read("mobile/src/screens/welcome.tsx");

  it("draws the wall behind every step, sharp on the splash and blurred on the forms", () => {
    expect(welcome).toContain(
      '{step !== "intro" && <WelcomeWall blurred={step !== "splash"} />}',
    );
    const wall = read("mobile/src/welcome-wall.tsx");
    expect(wall).toMatch(/<BlurView intensity=\{\d+\} tint="dark"/);
    expect(wall).toMatch(/toValue: blurred \? 1 : 0/);
  });

  it("decodes the wall while the launch screen is still up", () => {
    const app = read("mobile/App.tsx");
    expect(app).toMatch(
      /if \(!token && !seen\) \{\s*await Promise\.race\(\[\s*preloadWelcomeWall\(\),/,
    );
  });

  it("has no 'At a store? Scan the code' any more", () => {
    expect(welcome).not.toContain("At a store? Scan the code");
    expect(welcome).not.toContain('done("scan")');
  });
});

describe("the website's front door", () => {
  it("draws the wall, frosted, behind sign-up and sign-in", () => {
    for (const page of ["src/app/signup/page.tsx", "src/app/login/page.tsx"]) {
      expect(read(page)).toContain("<WelcomeWall />");
    }
    const css = read("src/app/globals.css");
    expect(css).toMatch(
      /\.cf-wall\[data-ready\] \.cf-wall-frost \{[^}]*backdrop-filter: blur/,
    );
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{\s*\.cf-wall-track \{\s*animation: none;/,
    );
  });

  it("preloads every picture and shows the wall only once all have decoded", () => {
    const wall = read("src/components/onboarding/welcome-wall.tsx");
    expect(wall).toContain('preload(card.src, { as: "image", fetchPriority: "high" })');
    expect(wall).toContain("image.decode()");
    expect(wall).toContain('data-ready={ready ? "" : undefined}');
    expect(wall).not.toContain('loading="lazy"');
  });

  it("drops the scan-the-code line from the create-account page", () => {
    const signup = read("src/app/signup/page.tsx");
    expect(signup).not.toContain("Scan the code at the counter");
  });
});
