import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * The "+" on an offer sheet (2026-12-03). The founder, on the "Your
 * offer" sheet of a Flare: "the + button should also exist on this
 * screen - like you should be able to add cards from your binders here
 * to offer."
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

/* Loaded from paths TypeScript does not follow (see shop-app.test.ts). */
const DEMO_SERVER = "../../mobile/src/demo/demo-server";
const CHAT_PICK = "../../mobile/src/chat-pick";

describe("the sheets", () => {
  it("end the app's card row in a + that opens your binders", () => {
    const sheet = read("mobile/src/offer-review-sheet.tsx");
    expect(sheet).toContain("<PlusTile width={STRIP_TILE}");
    expect(sheet).toContain("<OwnBinderPicker");
    expect(sheet).toContain("selectionSummary(total, copies)");
    const plus = read("mobile/src/offer-plus.tsx");
    expect(plus).toContain('borderStyle: "dashed"');
    expect(plus).toContain("<BinderShelves theirs={false}");
    expect(read("mobile/src/send-offer.tsx")).toContain("<PlusTile");
    expect(read("mobile/src/send-offer.tsx")).toContain("<OwnBinderPicker");
  });

  it("send the + cards on the SAME offer, never a second one", () => {
    const sheet = read("mobile/src/offer-review-sheet.tsx");
    expect(sheet).toContain("await send(items, message.trim(), give)");
    expect(read("mobile/src/send-offer.tsx")).toContain(
      "give: more.extras.map(lineOf),",
    );
    const web = read("src/components/flares/offer-review.tsx");
    expect(web).toContain("const outcome = await onSubmit(message, extraLines());");
    for (const path of [
      "mobile/src/offer-plus.tsx",
      "mobile/src/offer-review-sheet.tsx",
      "src/components/flares/offer-review.tsx",
      "mobile/src/api.ts",
    ]) {
      expect(read(path)).not.toContain("createOfferTo");
    }
  });

  it("show the + on a binder offer only", () => {
    expect(read("src/components/binder/binder-page.tsx")).toContain("addFromBinders");
    expect(read("mobile/src/ui.tsx")).toContain(
      'addFromBinders={door.verb === "want"}',
    );
  });

  /*
   * Never on a Flare or a hunt (founder, 2026-12-03): "it looks like ur
   * adding another card that u can answer... i think we shoudl remove
   * the plus altogether". "I have it" names only the cards asked for.
   */
  it("never show the + on a Flare's or a hunt's I have it", () => {
    for (const path of [
      "mobile/src/flare-feed-card.tsx",
      "mobile/src/flare-cards-sheet.tsx",
      "mobile/src/hunts-panel.tsx",
      "src/components/feed/post-actions.tsx",
      "src/components/feed/flare-cards-sheet.tsx",
      "src/components/players/hunt-binder.tsx",
      "src/components/cards/card-image-zoom.tsx",
    ]) {
      const source = read(path);
      expect(source, path).not.toContain("addFromBinders");
      expect(source, path).not.toContain("<PlusTile");
    }
  });

  it("do the same on the website", () => {
    const web = read("src/components/flares/offer-review.tsx");
    expect(web).toContain("aria-label={CHAT_CARDS_COPY.addFromBinders}");
    expect(web).toContain("border-dashed");
    expect(web).toContain('sources={["yours"]}');
  });

  it("share the binder picker with the conversation's +", () => {
    expect(read("mobile/src/screens/chat-pick.tsx")).toContain("<BinderShelves");
    /* Yours: every binder, private included. */
    expect(read("mobile/src/binder-shelves.tsx")).toContain(
      "const { binders } = await listBinders();",
    );
  });
});

describe("the server", () => {
  const server = read("src/lib/trades/trade-offers.ts");
  const posts = read("src/lib/feed/posts.ts");
  const hunts = read("src/lib/players/hunt-offers.ts");

  it("checks the + cards as every You give is: your own binders only", () => {
    expect(server).toMatch(
      /const checked = checkGive\(\s*\[\.\.\.askedLines, \.\.\.input\.give\],\s*quantities\(owned\),\s*askedLines,?\s*\);/,
    );
    expect(server).toContain(
      "if (!checked.ok) return { ok: false, reason: checked.reason };",
    );
    expect(posts).toContain(
      "if (give.length > 0 && !(await checkOwnGive(playerId, give))) {",
    );
    expect(hunts).toContain(
      "if (give.length > 0 && !(await checkOwnGive(player.id, give))) {",
    );
    expect(server).toContain(
      "const giveCheck = checkGive(input.give ?? [], quantities(owned), []);",
    );
  });

  it("makes a Flare or hunt offer with + cards ONE offer and ONE message", () => {
    /* createCardsOffer: one trade offer row, one message. */
    const combined = server.slice(
      server.indexOf("export async function createCardsOffer("),
    );
    expect(combined.match(/\.from\("trade_offers"\)\s*\.insert\(/g)?.length).toBe(1);
    expect(combined.match(/await sendCardsMessage\(/g)?.length).toBe(1);
    expect(combined).toContain("receiver_gets: give,");
    /* The Flare's offer hands over to it before its own message. */
    const flare = posts.slice(posts.indexOf("export async function offerItems("));
    expect(flare.indexOf("await createCardsOffer({")).toBeGreaterThan(0);
    expect(flare.indexOf("await createCardsOffer({")).toBeLessThan(
      flare.indexOf("? await sendCardsMessage("),
    );
    /* A hunt writes its posts' offers quietly, then the one offer. */
    expect(hunts).toContain("{ quiet: give.length > 0 },");
    expect(hunts).toContain("const combined = await createCardsOffer({");
  });
});

describe("demo mode", async () => {
  beforeAll(() => vi.useFakeTimers());
  afterAll(() => vi.useRealTimers());

  const { demoAnswer } = (await import(/* @vite-ignore */ DEMO_SERVER)) as {
    demoAnswer: (m: string, p: string, b: unknown) => { value: unknown } | null;
  };
  const { noteFaces } = (await import(/* @vite-ignore */ CHAT_PICK)) as {
    noteFaces: (cards: unknown[]) => void;
  };

  it("sends the extra cards to the poster's chat, and they answer", () => {
    const feed = demoAnswer("GET", "/api/v1/feed", null)?.value as {
      items: { kind: string; postId?: string; yours?: boolean }[];
    };
    const post = feed.items.find(
      (item) => item.kind === "hunt" && item.postId?.startsWith("demo-") && !item.yours,
    )!;
    const author = (
      demoAnswer("GET", `/api/v1/posts/${post.postId}`, null)?.value as {
        post: { author: { playerId: string } };
      }
    ).post.author.playerId;
    noteFaces([
      {
        key: "entry-1",
        entryId: "entry-1",
        cardId: "card-1",
        printingId: null,
        name: "Neheb",
        number: "DMC-125",
        imageUrl: null,
        from: "you",
        quantity: 1,
        max: 1,
      },
    ]);
    const detail = (
      demoAnswer("GET", `/api/v1/posts/${post.postId}`, null)?.value as {
        post: { cards: { flareId: string; cardName: string }[] };
      }
    ).post;
    const flare = detail.cards[0];
    const threads = () =>
      (
        demoAnswer("GET", "/api/v1/local/threads", null)?.value as {
          threads: { threadId: string; withPlayerId: string }[];
        }
      ).threads;
    const before = threads().find((row) => row.withPlayerId === author);
    /* Counted now: the demo store hands back its live arrays. */
    const read0 = before
      ? (demoAnswer("GET", `/api/v1/local/threads/${before.threadId}`, null)?.value as {
          messages: unknown[];
          offers?: unknown[];
        })
      : null;
    const messagesBefore = read0?.messages.length ?? 0;
    const offersBefore = read0?.offers?.length ?? 0;
    demoAnswer("POST", `/api/v1/posts/${post.postId}`, {
      action: "offer-items",
      items: [{ flareId: flare.flareId, quantity: 1 }],
      message: "",
      give: [{ entryId: "entry-1", quantity: 1 }],
    });
    const id = threads().find((row) => row.withPlayerId === author)!.threadId;
    const thread = () =>
      demoAnswer("GET", `/api/v1/local/threads/${id}`, null)?.value as {
        messages: { body: string; yours: boolean; cards?: { name: string }[] }[];
        offers?: { youGive: { name: string }[] }[];
      };
    /* Exactly one new message and one new offer, carrying every card. */
    expect(thread().messages.length - messagesBefore).toBe(1);
    expect((thread().offers?.length ?? 0) - offersBefore).toBe(1);
    const sent = thread().messages.at(-1)!;
    expect(sent.yours).toBe(true);
    expect(sent.body).toBe(`I have it: ${flare.cardName}. Also: Neheb.`);
    expect(sent.cards?.map((card) => card.name)).toEqual([flare.cardName, "Neheb"]);
    expect(thread().offers?.[0]?.youGive.map((card) => card.name)).toEqual([
      flare.cardName,
      "Neheb",
    ]);
    /* And one answer. */
    vi.advanceTimersByTime(4000);
    const replies = thread().messages.slice(messagesBefore + 1);
    expect(replies.every((message) => !message.yours)).toBe(true);
    expect(replies.filter((message) => / the trade\.$/.test(message.body)).length).toBe(
      1,
    );
  });
});
