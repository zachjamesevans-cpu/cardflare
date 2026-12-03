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
    expect(sheet).toContain("await sendOfferExtras(to, extras);");
    expect(sheet).toContain("selectionSummary(total, copies)");
    const plus = read("mobile/src/offer-plus.tsx");
    expect(plus).toContain('borderStyle: "dashed"');
    expect(plus).toContain("<BinderShelves theirs={false}");
    for (const path of ["mobile/src/hunts-panel.tsx", "mobile/src/send-offer.tsx"]) {
      expect(read(path)).toContain("<PlusTile");
      expect(read(path)).toContain("<OwnBinderPicker");
    }
  });

  it("pass whom the offer is to from every place it starts", () => {
    expect(read("mobile/src/flare-feed-card.tsx")).toContain(
      'to={{ kind: "post", id: post.postId }}',
    );
    expect(read("mobile/src/flare-cards-sheet.tsx")).toContain(
      'to={{ kind: "post", id: open.postId }}',
    );
    expect(read("mobile/src/ui.tsx")).toContain(
      'kind: door.verb === "want" ? "binder" : "post"',
    );
    expect(read("src/components/feed/post-actions.tsx")).toContain(
      'to={{ kind: "post", id: post.postId }}',
    );
    expect(read("src/components/feed/flare-cards-sheet.tsx")).toContain(
      'to={{ kind: "post", id: postId }}',
    );
    expect(read("src/components/players/hunt-binder.tsx")).toContain(
      'to={{ kind: "hunt", id: hunt.id }}',
    );
    expect(read("src/components/binder/binder-page.tsx")).toContain(
      "to={offerToBinder(binder.id)}",
    );
  });

  it("do the same on the website", () => {
    const web = read("src/components/flares/offer-review.tsx");
    expect(web).toContain("aria-label={CHAT_CARDS_COPY.addFromBinders}");
    expect(web).toContain("border-dashed");
    expect(web).toContain('sources={["yours"]}');
    expect(web).toContain("createOfferToAction(to, {");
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

  it("checks the extra cards as every You give is: your own binders only", () => {
    expect(server).toContain("export async function createOfferTo(");
    expect(server).toMatch(/return createThreadOffer\(\{\s*viewerId: input\.viewerId,/);
    expect(server).toContain(
      "const giveCheck = checkGive(input.give ?? [], quantities(owned), []);",
    );
    expect(server).toContain(
      "if (!giveCheck.ok) return { ok: false, reason: giveCheck.reason };",
    );
  });

  it("finds whom a post, a binder or a hunt is", () => {
    expect(server).toContain('.from("flare_posts")');
    expect(server).toContain('.from("hunts")');
    expect(server).toContain('if (to.kind === "binder") return binderOwner(to.id);');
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
    const sent = demoAnswer("POST", "/api/v1/offers", {
      to: { kind: "post", id: post.postId },
      give: [{ entryId: "entry-1", quantity: 1 }],
      get: [],
      note: null,
    })?.value as { ok: boolean; threadId: string };
    expect(sent.ok).toBe(true);
    const thread = () =>
      demoAnswer("GET", `/api/v1/local/threads/${sent.threadId}`, null)?.value as {
        withPlayerId: string;
        messages: { body: string; yours: boolean; giveCount?: number | null }[];
      };
    expect(thread().withPlayerId).toBe(author);
    expect(thread().messages.at(-1)).toMatchObject({
      body: "You sent a trade offer: Neheb.",
      yours: true,
      giveCount: 1,
    });
    vi.advanceTimersByTime(4000);
    expect(thread().messages.at(-1)?.yours).toBe(false);
  });
});
