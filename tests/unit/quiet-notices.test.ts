import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { FakeDb } from "../helpers/fake-supabase";

/**
 * The notices that were missing or wrong (2026-12-21): a night called off
 * or moved, a gift, "Did you two trade?", a reminder that said "today"
 * for tomorrow, and one tap that sent two.
 */

const db = new FakeDb();
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({
  isSupabaseConfigured: () => true,
  getSupabaseAdmin: () => ({ from: db.from }),
}));
vi.mock("@/lib/notifications/inbox", () => ({ unreadCount: async () => 1 }));
vi.mock("@/lib/events/night-matches", () => ({
  nightMatches: async () => ({ summary: { total: 1 }, bring: [] }),
}));
vi.mock("@/lib/players/profile", () => ({ roomIdentitiesFor: async () => new Map() }));

const notify = await import("@/lib/notifications/notify");
const { nightDay } = await import("@/lib/notifications/night-day");
const { askAboutAgreedOffers } = await import("@/lib/notifications/trade-check");
const { updateEvent } = await import("@/lib/events/repository");
const reminders = await import("@/app/api/cron/night-reminder/route");

const push = vi.fn();
const notices = () => db.tables.notifications ?? [];
const NOW = Date.parse("2026-12-21T18:30:00Z");
const hoursAgo = (hours: number) => new Date(NOW - hours * 3_600_000).toISOString();

beforeEach(() => {
  db.tables = {};
  db.unique = { ...db.unique, notifications: [["dedupe_key"]] };
  for (const [id, name] of [
    ["maya", "Maya"],
    ["sam", "Sam"],
    ["alex", "Alex"],
  ]) {
    db.add("players", { id, display_name: name, avatar_url: null });
    db.add("player_sessions", { id: `${id}-s`, player_id: id, display_name: name });
    db.add("player_devices", { id: `${id}-d`, player_id: id, push_token: `${id}-t` });
  }
  push.mockReset();
  push.mockResolvedValue({ json: async () => ({ data: [] }) });
  vi.stubGlobal("fetch", push);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("nightDay", () => {
  it("is the day in the store's zone, whatever UTC says", () => {
    const noon = Date.parse("2026-12-21T17:00:00Z");
    expect(nightDay("2026-12-22T00:00:00Z", "America/New_York", noon)).toBe("today");
    expect(nightDay("2026-12-22T15:00:00Z", "America/New_York", noon)).toBe("tomorrow");
    expect(nightDay("2026-12-26T00:00:00Z", "America/New_York", noon)).toBe(
      "on Friday",
    );
  });
});

describe("a night called off or moved", () => {
  const night = {
    eventId: "e1",
    eventName: "Friday Locals",
    storeId: "store-1",
    storeName: "Card Cavern",
    code: "K3M9PZ",
    was: "Fri, Dec 25, 6:00 PM EST",
  };

  beforeEach(() => {
    db.add("event_participants", { event_id: "e1", player_session_id: "maya-s" });
    db.add("event_participants", { event_id: "e1", player_session_id: "sam-s" });
    /* A second phone, and a guest with no account to tell. */
    db.add("player_sessions", { id: "maya-2", player_id: "maya" });
    db.add("event_participants", { event_id: "e1", player_session_id: "maya-2" });
    db.add("player_sessions", { id: "guest", player_id: null });
    db.add("event_participants", { event_id: "e1", player_session_id: "guest" });
  });

  it("tells everyone going, once each, that it is cancelled", async () => {
    await notify.notifyNightChanged({ ...night, now: null });
    await notify.notifyNightChanged({ ...night, now: null });
    expect(
      notices()
        .map((row) => row.player_id)
        .sort(),
    ).toEqual(["maya", "sam"]);
    expect(notices()[0]).toMatchObject({
      title: "Friday Locals at Card Cavern is cancelled",
      url: "/s/store-1",
    });
    expect(push).toHaveBeenCalledTimes(2);
  });

  it("says the new time and the old one", async () => {
    await notify.notifyNightChanged({ ...night, now: "Fri, Dec 25, 7:00 PM EST" });
    expect(notices()[0]).toMatchObject({
      title: "Friday Locals at Card Cavern has a new time",
      body: "Now Fri, Dec 25, 7:00 PM EST. It was Fri, Dec 25, 6:00 PM EST.",
      url: "/e/K3M9PZ",
    });
  });

  it("keeps the phone quiet for somebody who turned events off", async () => {
    Object.assign(db.tables.players[0], { push_nights: false });
    await notify.notifyNightChanged({ ...night, now: null });
    expect(notices()).toHaveLength(2);
    const sent = push.mock.calls.map(([, init]) => JSON.parse(init.body)[0].to);
    expect(sent).toEqual(["sam-t"]);
  });

  it("counts one move however many times Save was tapped", async () => {
    db.add("events", { id: "e1", starts_at: "2026-12-25T23:00:00.000Z" });
    const input = {
      name: "Friday Locals",
      startsAt: new Date("2026-12-26T00:00:00Z"),
      endsAt: new Date("2026-12-26T04:00:00Z"),
      repeatWeekly: false,
    };
    const from = "2026-12-25T23:00:00.000Z";
    expect(await updateEvent("e1", input, from)).toEqual({ moved: true });
    expect(await updateEvent("e1", input, from)).toEqual({ moved: false });
    expect(db.tables.events[0].starts_at).toBe("2026-12-26T00:00:00.000Z");
  });

  it("is told only on a real change to a night still ahead", () => {
    const actions = readFileSync("src/lib/events/actions.ts", "utf8");
    expect(actions).toContain("if (moved && nightAhead(event) && ");
    expect(actions).toContain(
      "const store = nightAhead(event) ? await findStoreById(event.store_id) : null;",
    );
  });
});

describe("the reminder's sent-marker", () => {
  const run = () =>
    reminders.GET(
      new Request("https://x/api/cron/night-reminder", {
        headers: { authorization: "Bearer s" },
      }),
    );
  const start = () => new Date(Date.now() + 6 * 3_600_000).toISOString();

  beforeEach(() => {
    vi.stubEnv("CRON_SECRET", "s");
    db.add("stores", {
      id: "store-1",
      name: "Card Cavern",
      join_code: "STORE",
      early_board_hours: 48,
      timezone: "America/New_York",
    });
    db.add("event_participants", {
      event_id: "e1",
      player_session_id: "maya-s",
      joined_at: hoursAgo(1),
      last_seen_at: hoursAgo(1),
    });
    db.add("events", {
      id: "e1",
      name: "Locals",
      store_id: "store-1",
      kind: "scheduled",
      status: "draft",
      starts_at: start(),
      ends_at: null,
      join_code: "K3M9PZ",
      cancelled_at: null,
    });
  });

  it("reminds once, and again when the night has moved", async () => {
    await run();
    await run();
    expect(notices()).toHaveLength(1);
    db.tables.events[0].starts_at = new Date(Date.now() + 20 * 3_600_000).toISOString();
    await run();
    expect(notices()).toHaveLength(2);
  });

  it("does not repeat a reminder sent under the older key", async () => {
    db.add("notifications", {
      player_id: "maya",
      dedupe_key: "reminder:e1:maya",
      created_at: new Date(Date.now() - 3_600_000).toISOString(),
    });
    await run();
    expect(notices()).toHaveLength(1);
  });

  it("does remind when the older one was for a time long gone", async () => {
    db.add("notifications", {
      player_id: "maya",
      dedupe_key: "reminder:e1:maya",
      created_at: new Date(Date.now() - 5 * 86_400_000).toISOString(),
    });
    await run();
    expect(notices()).toHaveLength(2);
  });
});

describe("a gift", () => {
  it("is announced once, with the note, linking to the Shop", async () => {
    const item = { slug: "ember", name: "Ember" };
    await notify.notifyGift("sam", "maya", item, " thanks for the trade ");
    await notify.notifyGift("sam", "maya", item, null);
    expect(notices()).toHaveLength(1);
    expect(notices()[0]).toMatchObject({
      player_id: "maya",
      kind: "gift-received",
      title: "Sam sent you Ember",
      body: "They said: “thanks for the trade”",
      url: "/shop",
      actor_id: "sam",
    });
    expect(push).toHaveBeenCalledTimes(1);
  });

  it("still lands before the database knows the kind", async () => {
    db.fail("notifications", "insert", 1, "23514");
    await notify.notifyGift("sam", "maya", { slug: "ember", name: "Ember" }, null);
    expect(notices()[0]).toMatchObject({ kind: "referral-reward", url: "/shop" });
  });

  it("never crosses a block", async () => {
    db.add("player_blocks", { blocker_id: "maya", blocked_id: "sam" });
    await notify.notifyGift("sam", "maya", { slug: "ember", name: "Ember" }, null);
    expect(notices()).toHaveLength(0);
  });
});

describe("did you two trade?", () => {
  const offer = (over: Record<string, unknown> = {}) =>
    db.add("trade_offers", {
      id: "o1",
      thread_id: "t1",
      proposer_id: "maya",
      receiver_id: "sam",
      status: "agreed",
      updated_at: hoursAgo(20),
      trade_id: null,
      ...over,
    });

  beforeEach(() => {
    db.add("flare_threads", {
      id: "t1",
      flare_id: null,
      want_id: null,
      author_player_id: "maya",
      responder_player_id: "sam",
    });
  });

  it("asks both sides, once, in their chat", async () => {
    offer();
    expect((await askAboutAgreedOffers(NOW)).asked).toBe(2);
    expect((await askAboutAgreedOffers(NOW)).asked).toBe(0);
    const maya = notices().find((row) => row.player_id === "maya");
    expect(maya).toMatchObject({
      title: "Did you and Sam trade?",
      body: "Confirm it in your chat.",
      url: "/local?thread=t1",
      actor_id: "sam",
    });
  });

  it.each([
    ["declined", { status: "declined" }],
    ["already confirmed", { trade_id: "x" }],
    ["agreed an hour ago", { updated_at: hoursAgo(1) }],
    ["older than a week", { updated_at: hoursAgo(24 * 8) }],
  ])("stays quiet about an offer %s", async (_name, over) => {
    offer(over);
    expect((await askAboutAgreedOffers(NOW)).asked).toBe(0);
  });

  it("stays quiet across a block", async () => {
    offer();
    db.add("player_blocks", { blocker_id: "sam", blocked_id: "maya" });
    expect((await askAboutAgreedOffers(NOW)).asked).toBe(0);
  });

  it("stays quiet once the pair recorded a trade, in the chat or in a room", async () => {
    offer();
    db.add("trades", {
      id: "tr",
      requester_player_id: null,
      holder_player_id: null,
      requester_session_id: "sam-s",
      holder_session_id: "maya-s",
      confirmed_at: hoursAgo(5),
    });
    expect((await askAboutAgreedOffers(NOW)).asked).toBe(0);
    /* A trade with somebody else is not theirs. */
    db.tables.trades[0].holder_session_id = "alex-s";
    expect((await askAboutAgreedOffers(NOW)).asked).toBe(2);
  });

  it("asks a pair about one offer, the newest", async () => {
    offer();
    offer({ id: "o2", updated_at: hoursAgo(30) });
    expect((await askAboutAgreedOffers(NOW)).asked).toBe(2);
    expect(notices().every((row) => String(row.dedupe_key).includes("o1"))).toBe(true);
  });
});

describe("one confirmed trade", () => {
  it("is one notice, opening the chat", async () => {
    db.add("trades", { id: "tr", card_id: "c1" });
    db.add("cards", { id: "c1", exact_name: "Luffy" });
    await notify.notifyMessageReceived("t1", "sam", "maya", "✓ Traded Luffy", {
      flareCardId: "c1",
    });
    await notify.notifyThreadTrade("t1", "tr", "sam", "maya", "confirmed");
    expect(notices()).toHaveLength(1);
    expect(notices()[0]).toMatchObject({
      title: "Sam confirmed your Luffy trade",
      url: "/local?thread=t1",
    });
    await notify.notifyMessageReceived("t1", "sam", "maya", "see you Friday");
    expect(notices()).toHaveLength(2);
  });
});
