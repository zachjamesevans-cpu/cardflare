import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

/*
 * The store inbox in the app (2026-12-25): the founder, "directions
 * should just be message". The website's half and the server are held
 * by store-inbox.test.ts.
 */
describe("the app's store inbox", () => {
  const api = read("mobile/src/api.ts");
  const chat = read("mobile/src/screens/store-chat.tsx");
  const app = read("mobile/App.tsx");

  it("speaks the server's contract", () => {
    expect(api).toMatch(
      /"GET", `\/api\/v1\/stores\/\$\{encodeURIComponent\(storeId\)\}\/messages`/,
    );
    expect(api).toMatch(
      /"POST",\s*`\/api\/v1\/stores\/\$\{encodeURIComponent\(storeId\)\}\/messages`,\s*\{ body \}/,
    );
    expect(api).toMatch(/"GET", "\/api\/v1\/store-messages"/);
    for (const field of ["fromStore: boolean", "canWrite: boolean", "unread: number"]) {
      expect(api).toContain(field);
    }
  });

  it("opens from the store page, from Messages and from a reply notice", () => {
    expect(read("mobile/src/screens/store-profile.tsx")).toMatch(
      /navigation\.navigate\("StoreChat", \{ storeId: store\.storeId \}\)/,
    );
    expect(read("mobile/src/store-conversations.tsx")).toMatch(
      /navigation\.navigate\("StoreChat", \{ storeId: row\.storeId \}\)/,
    );
    expect(read("mobile/src/screens/local.tsx")).toMatch(
      /<StoreConversationRows rows=\{storeRows\} \/>/,
    );
    expect(app).toContain('StoreChat: "s/:storeId/message"');
    expect(read("mobile/src/follow-href.ts")).toMatch(/navigate\("StoreChat"/);
  });

  it("uses the shared words and writes only where the store can answer", () => {
    for (const word of [
      "messagePlaceholder(",
      "STORE_CHAT_EMPTY",
      "storeChatEmptyHint(",
      "COULD_NOT_SEND",
      "SEND",
    ]) {
      expect(chat).toContain(word);
    }
    expect(chat).toMatch(/\{chat\?\.canWrite \? \(/);
  });

  it("keeps the demo's conversation in demo mode, on the phone", () => {
    const demo = read("mobile/src/demo/demo-store-chat.ts");
    expect(demo).not.toMatch(/fetch\(|getSupabase/);
    expect(read("mobile/src/demo/demo-server.ts")).toMatch(/demoStoreChat\(\)/);
  });
});
