import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  TILT_LEAN_DEG,
  clampTilt,
  glareAt,
  settleToward,
  tiltFromLean,
  tiltFromPoint,
  tiltStrength,
} from "@/lib/players/tilt-rules";
import { SHOWCASE_WORDS } from "@/lib/players/showcase-dress";

/**
 * A showcase card you can tilt, with the gyro and a finger, and a tap
 * that opens the card as everyone sees it with a small Edit
 * (founder, 2026-12-11).
 */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

describe("the tilt's numbers", () => {
  it("are byte for byte the same on both platforms", () => {
    expect(read("mobile/src/tilt-rules.ts")).toBe(
      read("src/lib/players/tilt-rules.ts"),
    );
  });

  it("keep a tilt between -1 and 1", () => {
    expect(clampTilt(3)).toBe(1);
    expect(clampTilt(-3)).toBe(-1);
    expect(clampTilt(Number.NaN)).toBe(0);
  });

  it("tilt the card toward a finger", () => {
    expect(tiltFromPoint(50, 70, 100, 140)).toEqual({ x: 0, y: 0 });
    expect(tiltFromPoint(100, 0, 100, 140)).toEqual({ x: 1, y: -1 });
    expect(tiltFromPoint(0, 140, 100, 140)).toEqual({ x: -1, y: 1 });
    expect(tiltFromPoint(10, 10, 0, 0)).toEqual({ x: 0, y: 0 });
  });

  it("read the phone's lean, all the way at the full lean", () => {
    expect(tiltFromLean(0)).toBe(0);
    expect(tiltFromLean(TILT_LEAN_DEG)).toBe(1);
    expect(tiltFromLean(-TILT_LEAN_DEG * 2)).toBe(-1);
  });

  it("let straight catch up with however the phone is held", () => {
    let straight = 0;
    for (let i = 0; i < 600; i += 1) straight = settleToward(straight, 30);
    expect(straight).toBeGreaterThan(29.9);
    expect(settleToward(0, 30)).toBeLessThan(1);
  });

  it("light the card where it leans", () => {
    expect(glareAt(0, 0)).toEqual({ x: 0.5, y: 0.5 });
    expect(glareAt(1, -1).x).toBeCloseTo(0.95);
    expect(glareAt(1, -1).y).toBeCloseTo(0.05);
    expect(tiltStrength(0, 0)).toBe(0);
    expect(tiltStrength(1, 1)).toBe(1);
  });
});

describe("the showcase viewer", () => {
  it("drops the dress-it hint and says Edit, on both platforms", () => {
    expect(SHOWCASE_WORDS).not.toHaveProperty("hint");
    expect(SHOWCASE_WORDS.edit).toBe("Edit");
    expect(read("mobile/src/showcase-dress.ts")).toBe(
      read("src/lib/players/showcase-dress.ts"),
    );
  });

  it("opens your own card in the viewer, with Edit to dress it", () => {
    const app = read("mobile/src/showcase-grid.tsx");
    expect(app).toContain("setViewingId(card.id)");
    expect(app).toContain("onEdit={(card) => {");
    const web = read("src/components/players/showcase-dress.tsx");
    expect(web).toContain("setViewingId(card.id)");
    expect(web).toContain("<ShowcaseViewer");
  });

  it("tilts the card it shows, gyro and finger, on both platforms", () => {
    const app = read("mobile/src/showcase-zoom.tsx");
    expect(app).toContain("useTiltSource()");
    expect(app).toContain("<TiltCard");
    expect(read("mobile/src/tilt.tsx")).toContain("SensorType.GRAVITY");
    const web = read("src/components/players/showcase-viewer.tsx");
    expect(web).toContain("<TiltCard");
    expect(read("src/components/players/tilt-card.tsx")).toContain("deviceorientation");
    /* Somebody else's showcase opens the same dressed viewer. */
    expect(read("src/components/players/showcase-shelf.tsx")).toContain(
      "<TheirShowcaseGrid",
    );
  });

  it("slides a worn holo with the tilt in the app", () => {
    const paint = read("mobile/src/cosmetic-paint.tsx");
    expect(paint).toContain("const tilt = useTilt();");
    expect(paint).toMatch(/inset=\{null\}\s+leans\s+\/>/);
  });
});
