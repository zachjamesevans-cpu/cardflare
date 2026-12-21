import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { meetAtLine } from "@/lib/trades/trade-meet-copy";

const read = (path: string) => readFileSync(path, "utf8");
const now = Date.parse("2026-12-21T18:00:00Z");
const meet = {
  storeName: "Card Cavern",
  /* 1am Saturday in London, still Friday at the store. */
  nextEventAt: "2026-12-26T01:00:00Z",
  timeZone: "America/New_York",
  shared: true,
};

describe("where to meet, on an agreed trade", () => {
  it("names the store and its next night, on the store's own calendar", () => {
    expect(meetAtLine(meet, now)).toBe(
      "You both go to Card Cavern. Next night: Friday.",
    );
    expect(meetAtLine({ ...meet, nextEventAt: "2027-01-08T23:00:00Z" }, now)).toBe(
      "You both go to Card Cavern. Next night: Fri, Jan 8.",
    );
  });

  it("leaves the night out when there is none ahead", () => {
    for (const nextEventAt of [null, "2026-12-20T18:00:00Z", "soon"])
      expect(meetAtLine({ ...meet, nextEventAt }, now)).toBe(
        "You both go to Card Cavern.",
      );
  });

  it("says nothing about a store only one of them goes to", () => {
    expect(meetAtLine({ ...meet, shared: false }, now)).toBeNull();
    expect(meetAtLine(null, now)).toBeNull();
  });

  it("is on the agreed trade's card and nowhere else, on both platforms", () => {
    expect(read("mobile/src/trade-meet-copy.ts")).toBe(
      read("src/lib/trades/trade-meet-copy.ts"),
    );
    for (const file of [
      "src/components/local/local-screen.tsx",
      "mobile/src/screens/thread.tsx",
    ])
      expect(read(file).match(/meetAtLine\(meetAt\)/g), file).toHaveLength(1);
  });
});
