import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

/*
 * Store @handles in the app (2026-12-25): one pool with players'. The
 * founder: "shared username pool. thats the cleanest way to do it".
 * The server and website are held by store-handles.test.ts.
 */
describe("store handles in the app", () => {
  const screen = read("mobile/src/screens/store-profile.tsx");

  it("puts the @handle in the bar and keeps the name in the bio", () => {
    expect(screen).toMatch(
      /const storeHandle = store\?\.handle \? `@\$\{store\.handle\}` : storeName;/,
    );
    expect(screen).toMatch(/<StoreTitle name=\{storeHandle \?\? storeName\}/);
    expect(screen).toMatch(/<StoreBio\s+name=\{store\.name\}/);
  });

  it("shares the handle's link, the id's while a server has none", () => {
    expect(screen).toContain("url: `${API_BASE}/s/${store.handle ?? store.storeId}`");
  });

  it("finds a store by its handle and says it in the results", () => {
    const search = read("mobile/src/screens/search.tsx");
    expect(search).toMatch(
      /matchScore\(text, \[store\.name, store\.handle \?\? ""\]\)/,
    );
    expect(search).toMatch(/store\.handle \? `@\$\{store\.handle\}` : null/);
  });

  it("gives the demo store a handle", () => {
    expect(read("mobile/src/demo/demo-events.ts")).toContain('handle: "dragonslair"');
  });
});
