import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/*
 * Loaded at run time from a path TypeScript does not follow. The demo
 * server's world borrows its shapes from the app's api.ts with type-only
 * imports - nothing at run time, so Vitest loads it happily - but the
 * website's type check walks every import it can see, and from api.ts
 * reached React Native, which the website does not install. Vercel's
 * build failed on exactly that. The app's own tsc still checks these
 * files in full.
 */
type DemoAnswerFn = (
  method: string,
  path: string,
  body: unknown,
) => { value: unknown } | null;
type DemoSawFn = (method: string, path: string, value: unknown) => unknown;
const DEMO_SERVER = "../../mobile/src/demo/demo-server";
const { demoAnswer, demoSaw } = (await import(/* @vite-ignore */ DEMO_SERVER)) as {
  demoAnswer: DemoAnswerFn;
  demoSaw: DemoSawFn;
};

/**
 * Demo mode: the app answering itself for screenshots. The founder
 * (2026-10-11): "surely there is an 'inspect element' way of doing this
 * so that the changes don't actually hit a server", then "use made up
 * people. make sure they have profile pictures though. app needs to
 * look activated on all fronts."
 *
 * Two promises are pinned here: nothing written in demo mode leaves the
 * phone, and demo mode cannot exist outside a development build.
 */

const ROOT = resolve(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(resolve(ROOT, path), "utf8");

type Feed = {
  items: {
    kind: string;
    postId?: string;
    liked?: boolean;
    likes?: number;
    avatarUrl?: string | null;
    hunt?: { name: string } | null;
    cards?: { cardName: string; match: string | null }[];
    tab?: string;
    yours?: boolean;
  }[];
};
const feed = () => (demoAnswer("GET", "/api/v1/feed", undefined)?.value as Feed).items;

describe("demo mode never writes to the server", () => {
  it("answers every write itself, scripted or not", () => {
    const writes: [string, string, unknown][] = [
      ["POST", "/api/v1/flares/publish", { intent: "want", items: [] }],
      ["POST", "/api/v1/posts/demo-post-maya-crew", { action: "like" }],
      ["POST", "/api/v1/posts/some-real-post", { action: "comment", body: "hi" }],
      ["POST", "/api/v1/local/threads/demo-t-maya", { body: "hello" }],
      [
        "PATCH",
        "/api/v1/local/threads/demo-t-leo/trade",
        { tradeId: "x", answer: "yes" },
      ],
      ["POST", "/api/v1/profile", { action: "rename", displayName: "x" }],
      ["POST", "/api/v1/binders", { name: "x" }],
      ["PATCH", "/api/v1/binders/b1/cards", {}],
      ["DELETE", "/api/v1/wants/w1", {}],
      ["PUT", "/api/v1/me/location", { postalCode: "10001" }],
      ["POST", "/api/v1/devices", { pushToken: "t" }],
      ["POST", "/api/v1/billing/apple", {}],
      ["POST", "/api/v1/me/delete", {}],
      ["POST", "/api/players/real-player", { action: "follow" }],
    ];
    for (const [method, path, body] of writes) {
      expect(demoAnswer(method, path, body), `${method} ${path}`).not.toBeNull();
    }
  });

  it("lets an unscripted read go to the real server, where it changes nothing", () => {
    expect(demoAnswer("GET", "/api/v1/me", undefined)).toBeNull();
    expect(demoAnswer("GET", "/api/v1/binders", undefined)).toBeNull();
    expect(demoAnswer("GET", "/api/v1/cards?q=luffy", undefined)).toBeNull();
    expect(demoAnswer("GET", "/api/v1/posts/a-real-post", undefined)).toBeNull();
  });

  it("puts the check before the network, in the one function every call goes through", () => {
    const api = read("mobile/src/api.ts");
    const call = api.slice(api.indexOf("async function call<T>("));
    expect(call.indexOf("demoAnswer(method, path, body)")).toBeGreaterThan(-1);
    expect(call.indexOf("demoAnswer(method, path, body)")).toBeLessThan(
      call.indexOf("await fetch("),
    );
  });
});

describe("demo mode exists in development builds and for admins only", () => {
  it("is off whatever is stored unless __DEV__ or the server said admin", () => {
    const mode = read("mobile/src/demo/demo-mode.ts");
    expect(mode).toContain('const DEV = typeof __DEV__ !== "undefined" && __DEV__;');
    expect(mode).toContain("return DEV || admin;");
    expect(mode).toContain("return demoAllowed() && on;");
    expect(mode).toMatch(
      /export async function setDemoMode[\s\S]*?if \(!demoAllowed\(\)\) return;/,
    );
  });

  it("learns admin only from a real /me, and forgets it on sign-out", () => {
    const api = read("mobile/src/api.ts");
    /* After the demo answer has had its chance: a scripted /me never
       reaches this line, so demo mode cannot grant itself. */
    expect(api.indexOf("noteAdmin(player.isAdmin === true)")).toBeGreaterThan(
      api.indexOf("const answer = demoAnswer(method, path, body);"),
    );
    expect(api).toMatch(
      /async function forgetAccountLocals[\s\S]{0,200}await forgetDemo\(\);/,
    );
    expect(read("src/app/api/v1/me/route.ts")).toContain('.from("admin_users")');
  });

  it("puts the switch in Settings for a development build or an admin", () => {
    const settings = read("mobile/src/screens/settings.tsx");
    expect(settings).toMatch(
      /\{__DEV__ \|\| demoAllowed\(\) \? \([\s\S]*?label="Demo mode"[\s\S]*?\) : null\}/,
    );
    /* The Design lab stays a development build's. */
    expect(settings).toMatch(
      /\{__DEV__ \? \(\s*<View style=\{\{ flex: 1 \}\}>\s*<Button\s*label="Design lab"/,
    );
  });
});

describe("demo mode looks activated", () => {
  it("fills the Feed and Nearby with made-up people who have pictures", () => {
    const items = feed();
    const posts = items.filter((item) => item.kind === "hunt" && !item.yours);
    expect(posts.length).toBeGreaterThanOrEqual(10);
    expect(posts.filter((p) => p.tab === "following").length).toBeGreaterThanOrEqual(5);
    expect(posts.filter((p) => p.tab === "nearby").length).toBeGreaterThanOrEqual(3);
    expect(items.some((item) => item.kind === "nearbyMatch")).toBe(true);
    for (const post of posts) {
      expect(post.avatarUrl).toMatch(/^https:\/\/api\.dicebear\.com\/9\.x\//);
    }
    expect(posts.some((p) => p.hunt)).toBe(true);
    expect(posts.some((p) => p.cards?.some((c) => c.match === "exact"))).toBe(true);
  });

  /* No claim waits on anybody since one tap confirms a trade
     (2026-12-03); Jordan's offer is the trade waiting in Messages. */
  it("has a trade offer waiting in Messages and unread notices", () => {
    const thread = demoAnswer("GET", "/api/v1/local/threads/demo-t-maya", undefined)
      ?.value as { trade: unknown };
    expect(thread.trade ?? null).toBeNull();
    const unread = demoAnswer("GET", "/api/v1/notifications/unread", undefined)
      ?.value as {
      unread: number;
    };
    expect(unread.unread).toBeGreaterThan(0);
    const people = demoAnswer("GET", "/api/v1/followers", undefined)?.value as {
      followers: { avatarUrl: string }[];
    };
    expect(people.followers.length).toBeGreaterThanOrEqual(50);
  });

  it("counts the Messages dot from its own conversations, not the real account's", () => {
    /* The count's route sits under the conversations', where "unread"
       would read as a conversation's id and the request would go out. */
    const answer = demoAnswer("GET", "/api/v1/local/threads/unread", undefined);
    expect(answer).not.toBeNull();
    const list = demoAnswer("GET", "/api/v1/local/threads", undefined)?.value as {
      threads: { unread: number }[];
    };
    expect((answer?.value as { unread: number }).unread).toBe(
      list.threads.reduce((sum, thread) => sum + thread.unread, 0),
    );
  });

  it("lands a like, a message and a new post the way the real thing would", () => {
    const before = feed().find((p) => p.postId === "demo-post-leo-law");
    demoAnswer("POST", "/api/v1/posts/demo-post-leo-law", { action: "like" });
    const after = feed().find((p) => p.postId === "demo-post-leo-law");
    expect(after?.liked).toBe(true);
    expect(after?.likes).toBe((before?.likes ?? 0) + 1);

    demoAnswer("POST", "/api/v1/local/threads/demo-t-priya", {
      body: "See you Friday",
    });
    const thread = demoAnswer("GET", "/api/v1/local/threads/demo-t-priya", undefined)
      ?.value as { messages: { body: string; yours: boolean }[] };
    expect(thread.messages.at(-1)).toMatchObject({
      body: "See you Friday",
      yours: true,
    });

    /* The composer's card came from the real catalogue; the post that
       goes up names it and lands on top, in the hunt you chose. */
    demoSaw("GET", "/api/v1/cards?q=nami", {
      cards: [
        {
          id: "card-nami",
          name: "Nami",
          cardNumber: "OP01-016",
          basePrintingId: "pr-1",
          printings: [
            { id: "pr-1", label: "OP-01 · R", imageUrl: "https://x/nami.jpg" },
          ],
        },
      ],
    });
    demoSaw("GET", "/api/v1/hunts", {
      hunts: [{ id: "hunt-real", name: "Navigators" }],
    });
    demoAnswer("POST", "/api/v1/flares/publish", {
      intent: "want",
      items: [{ cardId: "card-nami", printingId: "pr-1", quantity: 1 }],
      hunt: { id: "hunt-real" },
    });
    const top = feed()[0];
    expect(top).toMatchObject({ yours: true, hunt: { name: "Navigators" } });
    expect(top.cards?.[0].cardName).toBe("Nami");
  });
});

describe("a Flare posted in demo mode (2026-12-22)", () => {
  /*
   * The founder: a demo post "just says card and card", and demo mode
   * "should just show on my account and the feed ... if i close the
   * app, it deletes the temporary flares".
   */
  const DEMO = "../../mobile/src/demo/demo-server";
  it("names cards the demo never read, keeps the terms, and shows on your list and profile", async () => {
    const server = (await import(/* @vite-ignore */ DEMO)) as {
      demoAnswer: DemoAnswerFn;
      demoSaw: DemoSawFn;
      demoRememberCards: (cards: unknown[]) => void;
    };
    server.demoRememberCards([
      {
        cardId: "card-unseen",
        printingId: null,
        name: "Yamato",
        cardNumber: "OP01-121",
        imageUrl: "https://x/yamato.jpg",
      },
    ]);
    server.demoAnswer("POST", "/api/v1/flares/publish", {
      intent: "showcase",
      items: [{ cardId: "card-unseen", printingId: null, quantity: 1 }],
      acceptsTrade: true,
      acceptsCash: true,
    });
    const top = (server.demoAnswer("GET", "/api/v1/feed", undefined)?.value as Feed)
      .items[0] as {
      yours?: boolean;
      direction?: string;
      acceptsCash?: boolean;
      cards?: { cardName: string; imageUrl: string | null }[];
    };
    expect(top).toMatchObject({
      yours: true,
      direction: "showcase",
      acceptsCash: true,
    });
    expect(top.cards?.[0]).toMatchObject({
      cardName: "Yamato",
      imageUrl: "https://x/yamato.jpg",
    });

    const me = server.demoSaw("GET", "/api/v1/me", {
      wants: [],
      player: { id: "p", displayName: "Zach" },
    }) as {
      wants: { cardName: string; direction: string }[];
    };
    expect(me.wants[0]).toMatchObject({ cardName: "Yamato", direction: "offering" });

    const profile = server.demoSaw("GET", "/api/v1/profile", {
      profile: { flares: [] },
    }) as {
      profile: { flares: { cardName: string }[] };
    };
    expect(profile.profile.flares[0]).toMatchObject({ cardName: "Yamato" });
  });

  it("never writes a demo post to the phone's disk, so closing the app clears it", () => {
    const whole = read("mobile/src/cache.ts");
    const cache = whole.slice(whole.indexOf("export async function writeCache"));
    expect(cache).toContain('text.includes("demo-post-mine")');
    expect(cache.indexOf("if (demoOn())")).toBeLessThan(
      cache.indexOf("await AsyncStorage.setItem("),
    );
  });
});
