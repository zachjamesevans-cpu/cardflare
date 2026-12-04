import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * Demo mode's offers, alive offline (2026-12-03). The founder: "please
 * make it so i can see test offers in demo mode. when i send one in
 * here, it doesn't actually send a message ... this will be good to show
 * at vendor conventions." Every offer path lands in a conversation as
 * the server would write it, and the other side answers.
 */

const ROOT = resolve(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(resolve(ROOT, path), "utf8");

vi.mock("../../mobile/src/api", () => ({
  ApiError: class extends Error {},
  confirmAppleCosmetic: vi.fn(),
}));
vi.mock("../../mobile/node_modules/@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async () => null,
    setItem: async () => {},
    removeItem: async () => {},
  },
}));
vi.mock("../../mobile/src/demo/demo-mode", async (original) => ({
  ...((await original()) as object),
  demoOn: () => true,
}));

type Answer = (
  method: string,
  path: string,
  body: unknown,
) => { value: unknown } | null;
type Saw = (method: string, path: string, value: unknown) => unknown;

interface Message {
  body: string;
  yours: boolean;
  cards?: { name: string }[];
  giveCount?: number | null;
}
interface Thread {
  messages: Message[];
  withName: string | null;
  offers?: { id: string; status: string; yourTurn: boolean; youGet: unknown[] }[];
  trade?: { status: string; binder?: unknown } | null;
}

/* Loaded from paths TypeScript does not follow, as shop-app.test.ts does:
   the website's type check must never walk into React Native. */
const DEMO_SERVER = "../../mobile/src/demo/demo-server";
const DEMO_OFFERS = "../../mobile/src/demo/demo-offers";

describe("demo mode's offers", async () => {
  beforeAll(() => vi.useFakeTimers());
  afterAll(() => vi.useRealTimers());

  const { demoAnswer, demoSaw } = (await import(/* @vite-ignore */ DEMO_SERVER)) as {
    demoAnswer: Answer;
    demoSaw: Saw;
  };
  const offers = (await import(/* @vite-ignore */ DEMO_OFFERS)) as {
    DEMO_REPLY_MS: number;
    DEMO_REACTIONS: readonly string[];
  };

  const thread = (id: string) =>
    demoAnswer("GET", `/api/v1/local/threads/${id}`, null)?.value as Thread;
  const threads = () =>
    (
      demoAnswer("GET", "/api/v1/local/threads", null)?.value as {
        threads: { threadId: string; withPlayerId: string; unread: number }[];
      }
    ).threads;
  const threadWith = (playerId: string) =>
    threads().find((row) => row.withPlayerId === playerId)?.threadId ?? null;

  /* A post in the demo Feed that is somebody else's, with its cards. */
  const feed = demoAnswer("GET", "/api/v1/feed", null)?.value as {
    items: { kind: string; postId?: string; playerId?: string; yours?: boolean }[];
  };
  const theirPost = feed.items.find(
    (item) => item.kind === "hunt" && item.postId?.startsWith("demo-") && !item.yours,
  )!;

  it("answers in a planned order: accept, counter, accept, decline", () => {
    expect(offers.DEMO_REACTIONS).toEqual(["accept", "counter", "accept", "decline"]);
    expect(offers.DEMO_REPLY_MS).toBeGreaterThanOrEqual(2000);
    expect(offers.DEMO_REPLY_MS).toBeLessThanOrEqual(4000);
  });

  it("sends an offer on a Flare to the poster's conversation, and they accept", () => {
    const post = (
      demoAnswer("GET", `/api/v1/posts/${theirPost.postId}`, null)?.value as {
        post: {
          author: { playerId: string };
          cards: { flareId: string; cardName: string }[];
        };
      }
    ).post;
    const card = post.cards[0];
    demoAnswer("POST", `/api/v1/posts/${theirPost.postId}`, {
      action: "offer-items",
      items: [{ flareId: card.flareId, quantity: 1 }],
      message: "Mint, can bring it",
    });
    const id = threadWith(post.author.playerId)!;
    expect(id).toBeTruthy();
    const sent = thread(id).messages.at(-1)!;
    expect(sent.yours).toBe(true);
    expect(sent.body).toBe(`I have it: ${card.cardName}.\n\nMint, can bring it`);
    expect(sent.cards?.[0]?.name).toBe(card.cardName);
    expect(thread(id).offers?.[0]).toMatchObject({ status: "open", yourTurn: false });

    vi.advanceTimersByTime(offers.DEMO_REPLY_MS);
    const after = thread(id);
    expect(after.offers?.[0]?.status).toBe("agreed");
    const replies = after.messages
      .filter((message) => !message.yours)
      .map((m) => m.body);
    expect(replies.some((line) => line.startsWith("Deal! I can bring"))).toBe(true);
    expect(replies.at(-1)).toMatch(/ accepted the trade\.$/);
  });

  it("then We swapped confirms, moves the binders and lands in the Trades tab", () => {
    const post = (
      demoAnswer("GET", `/api/v1/posts/${theirPost.postId}`, null)?.value as {
        post: { author: { playerId: string } };
      }
    ).post;
    const id = threadWith(post.author.playerId)!;
    const offer = thread(id).offers![0];
    demoAnswer("POST", `/api/v1/local/threads/${id}/trade`, {
      quantity: 1,
      got: false,
      offerId: offer.id,
    });
    vi.advanceTimersByTime(5000);
    const done = thread(id);
    expect(done.trade?.status).toBe("confirmed");
    expect(done.trade?.binder).toBeTruthy();
    expect(done.messages.at(-1)?.body.startsWith("✓ Traded ")).toBe(true);

    const history = demoSaw("GET", "/api/v1/trades/history", {
      history: {
        locked: true,
        totals: { trades: 0, got: 0, gave: 0, embers: 0 },
        trades: [],
      },
    }) as {
      history: {
        locked: boolean;
        trades: { status: string }[];
        totals: { trades: number };
      };
    };
    expect(history.history.locked).toBe(false);
    expect(history.history.trades.length).toBeGreaterThan(0);
    expect(history.history.totals.trades).toBe(history.history.trades.length);
  });

  it("counters the second offer by swapping one card of theirs", () => {
    const binder = (
      demoAnswer("GET", "/api/players/demo-kaito/binders", null)?.value as {
        binders: { id: string }[];
      }
    ).binders[0];
    const cards = (
      demoAnswer("GET", `/api/players/demo-kaito/binders/${binder.id}`, null)
        ?.value as { binder: { cards: { entryId: string; name: string }[] } }
    ).binder.cards;
    demoAnswer("POST", "/api/v1/offers", {
      binderId: binder.id,
      items: [{ entryId: cards[0].entryId, quantity: 1 }],
      attachBinderIds: [],
      note: null,
      nightId: null,
    });
    const id = threadWith("demo-kaito")!;
    expect(thread(id).messages.at(-1)).toMatchObject({ yours: true, giveCount: 0 });
    vi.advanceTimersByTime(offers.DEMO_REPLY_MS);
    const after = thread(id);
    const offer = after.offers![0];
    expect(offer).toMatchObject({ status: "countered", yourTurn: true });
    /* The line first, then the changed offer as the last card. */
    expect(after.messages.at(-2)?.body).toMatch(
      /^Close! Could you do my .+ instead of the /,
    );
    expect(after.messages.at(-1)?.body).toMatch(/ changed the offer/);
    /* Your answer goes back, and they move again: accept, the third. */
    demoAnswer("POST", `/api/v1/offers/${offer.id}`, { action: "accept" });
    expect(thread(id).offers![0].status).toBe("agreed");
  });

  it("opens a conversation with a real player met on a card page", () => {
    demoSaw("GET", "/api/v1/cards/card-1/page", {
      page: {
        holders: [
          {
            player: { playerId: "real-player-1", displayName: "Rae", avatarUrl: null },
            milesLabel: null,
          },
        ],
        hunters: [],
      },
    });
    const opened = demoAnswer("POST", "/api/v1/local/threads", {
      playerId: "real-player-1",
    })?.value as { threadId: string };
    expect(opened.threadId).not.toBe("demo-t-maya");
    expect(thread(opened.threadId).withName).toBe("Rae");
  });

  it("answers cards sent to the chat, and rings like a real reply", () => {
    const id = threadWith("demo-priya")!;
    demoAnswer("GET", `/api/v1/local/threads/${id}`, null);
    const before = (
      demoAnswer("GET", "/api/v1/notifications/unread", null)?.value as
        | {
            unread: number;
          }
        | undefined
    )?.unread;
    demoAnswer("POST", `/api/v1/local/threads/${id}/cards`, {
      cards: [{ cardId: "x", printingId: null }],
      note: null,
    });
    vi.advanceTimersByTime(offers.DEMO_REPLY_MS);
    expect(threads().find((row) => row.threadId === id)?.unread).toBeGreaterThan(0);
    expect(thread(id).messages.at(-1)?.yours).toBe(false);
    if (before !== undefined) {
      const after = (
        demoAnswer("GET", "/api/v1/notifications/unread", null)?.value as {
          unread: number;
        }
      ).unread;
      expect(after).toBeGreaterThan(before);
    }
  });

  it("covers every place an offer starts", () => {
    const server = read("mobile/src/demo/demo-server.ts");
    expect(server).toContain('input.action === "offer-items"');
    expect(server).toContain('parts[4] === "offers" && method === "POST"');
    expect(server).toContain(
      'parts[2] === "hunts" && parts[3] && input.action === "offer"',
    );
    expect(server).toContain("demoCreateThreadOffer(");
    expect(server).toContain("demoCreateOffer(");
    expect(server).toContain("demoReactToShare(");
    expect(read("mobile/src/demo/demo-offers.ts")).toContain("scheduleReaction(id);");
  });
});
