import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

/*
 * The founder (2026-12-26): "make it so the default mode for the app is
 * dark mode for all users". Dark mode is the Pure black backdrop; the
 * green-black look is only for somebody who turned it off in Settings.
 */
describe("Pure black is where everybody starts", () => {
  it("in the app", () => {
    const app = read("mobile/src/backdrop.ts");
    expect(app).toContain('export const DEFAULT_BACKDROP: Backdrop = "black";');
    expect(app).toContain('current = saved === "green" ? "green" : DEFAULT_BACKDROP;');
    expect(app).toContain("let current: Backdrop = DEFAULT_BACKDROP;");
  });

  it("on the website, before the first paint", () => {
    const lib = read("src/lib/players/backdrop.ts");
    expect(lib).toContain('export const DEFAULT_BACKDROP: Backdrop = "black";');
    expect(lib).toContain(
      ')})==="green")delete document.documentElement.dataset.backdrop}catch(e){}`;',
    );
    const layout = read("src/app/layout.tsx");
    expect(layout).toContain("data-backdrop={DEFAULT_BACKDROP}");
    expect(layout).toContain('themeColor: "#000000",');
  });

  it("keeps the whole app dark whatever the phone is set to", () => {
    expect(read("mobile/app.json")).toContain('"userInterfaceStyle": "dark"');
    expect(read("src/app/layout.tsx")).toContain('colorScheme: "dark"');
  });
});
