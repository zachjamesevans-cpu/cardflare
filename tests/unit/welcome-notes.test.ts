import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  GIFT_MIN_ACCOUNT_DAYS,
  mayGift,
  tradeAwardRef,
  tradeReversalRef,
} from "@/lib/players/ember-rules";
import {
  FOUNDER_NOTE_BODY,
  FOUNDER_NOTE_GO,
  FOUNDER_NOTE_LABEL,
  FOUNDER_NOTE_ROLE,
  FOUNDER_NOTE_SIGN,
  FOUNDER_NOTE_TITLE,
} from "@/lib/onboarding/intro";
import {
  GIFT_LOCKED,
  WELCOME_START,
  WELCOME_TITLE,
  welcomeAmountLine,
  welcomeBody,
} from "@/lib/shop/shop-rules";

/**
 * Three things from 2026-12-05, after the 150-Ember welcome gift:
 *
 * - gifting opens only to an account two weeks old with a paid trade,
 *   so a farm of new accounts cannot pour their welcome gifts into one;
 * - the shop's welcome popup, once, for a player the gift was paid to;
 * - the founder's note on the Feed, once, for the same new player, and
 *   again from Settings -> Help.
 */

const ROOT = resolve(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(resolve(ROOT, path), "utf8");

/* --- A small stand-in for the database ----------------------------- */

const DAY = 24 * 60 * 60 * 1000;
const db = {
  createdAt: new Date(Date.now() - 30 * DAY).toISOString(),
  awards: [] as { ref: string }[],
  reversals: [] as { ref: string }[],
  welcome: null as { balance_delta: number } | null,
  seen: { welcome_shop_seen_at: null, founder_note_seen_at: null } as Record<
    string,
    string | null
  >,
  updates: [] as Record<string, unknown>[],
};
const rpc = vi.fn(async () => ({ data: true, error: null }));

function query(table: string) {
  const filters: Record<string, unknown> = {};
  const answer = () => {
    if (table === "players") {
      return { data: { created_at: db.createdAt, id: "p1", ...db.seen }, error: null };
    }
    if (table === "ember_ledger") {
      if (filters.ref) return { data: db.welcome, error: null };
      if (filters.reason === "trade") return { data: db.awards, error: null };
      if (filters.reason === "reversal") return { data: db.reversals, error: null };
    }
    if (table === "cosmetics") {
      return {
        data: { slug: "border-ice", kind: "border", name: "Ice", cost_embers: 150 },
        error: null,
      };
    }
    return { data: null, error: null };
  };
  const q: Record<string, unknown> = {
    select: () => q,
    eq: (column: string, value: unknown) => {
      filters[column] = value;
      return q;
    },
    gt: () => q,
    like: () => q,
    limit: () => q,
    is: () => q,
    update: (values: Record<string, unknown>) => {
      db.updates.push(values);
      return q;
    },
    insert: async () => ({ error: null }),
    upsert: async () => ({ error: null }),
    maybeSingle: async () => answer(),
    then: (resolve: (value: unknown) => unknown) => resolve(answer()),
  };
  return q;
}

vi.mock("@/lib/supabase/admin", () => ({
  isSupabaseConfigured: () => true,
  getSupabaseAdmin: () => ({ from: query, rpc }),
}));
vi.mock("@/lib/players/safety", () => ({ blockedBetween: async () => false }));
vi.mock("@/lib/players/cosmetics", () => ({
  ownedCosmetics: async () => [],
  ownsCosmetic: () => false,
}));

const { mayGiftNow } = await import("@/lib/players/embers");
const { giftShopItem } = await import("@/lib/shop/shop");
const { welcomeNotesFor, markWelcomeNoteSeen } =
  await import("@/lib/players/welcome-notes");

beforeEach(() => {
  db.createdAt = new Date(Date.now() - 30 * DAY).toISOString();
  db.awards = [];
  db.reversals = [];
  db.welcome = null;
  db.seen = { welcome_shop_seen_at: null, founder_note_seen_at: null };
  db.updates = [];
  rpc.mockClear();
});

describe("who may gift", () => {
  const paid = tradeAwardRef("t1", "p1");

  it("needs two weeks AND a paid trade", () => {
    expect(GIFT_MIN_ACCOUNT_DAYS).toBe(14);
    const old = { accountAgeDays: 14, reversalRefs: [] };
    expect(mayGift({ ...old, tradeAwardRefs: [paid] })).toBe(true);
    expect(mayGift({ ...old, tradeAwardRefs: [] })).toBe(false);
    expect(
      mayGift({ accountAgeDays: 13, tradeAwardRefs: [paid], reversalRefs: [] }),
    ).toBe(false);
  });

  /* Trades stopped paying (2026-12-03): a store check-in is the bar. */
  it("lets two weeks AND a store check-in gift", () => {
    const old = { accountAgeDays: 14, tradeAwardRefs: [], reversalRefs: [] };
    expect(mayGift({ ...old, checkIns: 1 })).toBe(true);
    expect(mayGift({ ...old, checkIns: 0 })).toBe(false);
    expect(mayGift({ ...old, accountAgeDays: 13, checkIns: 5 })).toBe(false);
  });

  it("does not count a trade a dispute took back", () => {
    expect(
      mayGift({
        accountAgeDays: 40,
        tradeAwardRefs: [paid],
        reversalRefs: [tradeReversalRef("t1", "p1")],
      }),
    ).toBe(false);
    expect(
      mayGift({
        accountAgeDays: 40,
        tradeAwardRefs: [paid, tradeAwardRef("t2", "p1")],
        reversalRefs: [tradeReversalRef("t1", "p1")],
      }),
    ).toBe(true);
  });

  it("reads the account's age and its trade awards", async () => {
    expect(await mayGiftNow("p1")).toBe(false);
    db.awards = [{ ref: paid }];
    expect(await mayGiftNow("p1")).toBe(true);
    db.createdAt = new Date(Date.now() - 3 * DAY).toISOString();
    expect(await mayGiftNow("p1")).toBe(false);
  });

  it("answers too-new before a single Ember moves", async () => {
    db.createdAt = new Date(Date.now() - 2 * DAY).toISOString();
    db.awards = [{ ref: paid }];
    expect(await giftShopItem("p1", "p2", "border-ice", null)).toBe("too-new");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("still sends for an account that qualifies", async () => {
    db.awards = [{ ref: paid }];
    expect(await giftShopItem("p1", "p2", "border-ice", null)).toBe("sent");
    expect(rpc).toHaveBeenCalledWith(
      "spend_embers",
      expect.objectContaining({ target_player: "p1", cost: 150 }),
    );
  });

  it("says why, the same words on both platforms", () => {
    expect(GIFT_LOCKED).toBe(
      "Gifting opens once your account is 2 weeks old and you've checked in at a card store.",
    );
    const sheet = read("src/components/shop/item-sheet.tsx");
    expect(sheet).toContain('outcome === "too-new"');
    expect(sheet).toContain("disabled={!canGift}");
    expect(sheet).toContain("{GIFT_LOCKED}");
    const app = read("mobile/src/shop-sheets.tsx");
    expect(app).toContain('case "too-new":');
    expect(app).toContain("disabled={!actions.canGift}");
    expect(app).toContain("{GIFT_LOCKED}");
    expect(read("mobile/src/api.ts")).toContain('| "too-new"');
  });

  it("is the same rule behind the app's door", () => {
    /* The route calls giftShopItem, which holds the rule itself. */
    expect(read("src/app/api/v1/shop/route.ts")).toContain("await giftShopItem(");
    const shop = read("src/lib/shop/shop.ts");
    expect(shop).toContain('if (!(await mayGiftNow(playerId))) return "too-new";');
    expect(shop).toContain("canGift,");
  });
});

describe("the welcome notes, server side", () => {
  it("owe nothing to a player the welcome gift was never paid to", async () => {
    expect(await welcomeNotesFor("p1")).toEqual({ shop: null, founderNote: false });
  });

  it("owe both to a new player, until each is closed", async () => {
    db.welcome = { balance_delta: 150 };
    expect(await welcomeNotesFor("p1")).toEqual({ shop: 150, founderNote: true });
    db.seen.welcome_shop_seen_at = "2026-12-05T00:00:00Z";
    expect(await welcomeNotesFor("p1")).toEqual({ shop: null, founderNote: true });
    db.seen.founder_note_seen_at = "2026-12-05T00:00:00Z";
    expect(await welcomeNotesFor("p1")).toEqual({ shop: null, founderNote: false });
  });

  it("closes one note at a time, on the account", async () => {
    await markWelcomeNoteSeen("p1", "founder-note");
    await markWelcomeNoteSeen("p1", "shop");
    expect(Object.keys(db.updates[0])).toEqual(["founder_note_seen_at"]);
    expect(Object.keys(db.updates[1])).toEqual(["welcome_shop_seen_at"]);
  });

  it("are the columns the migration adds", () => {
    const sql = read("supabase/migrations/20261205150000_welcome_notes.sql");
    expect(sql).toContain("add column if not exists welcome_shop_seen_at timestamptz");
    expect(sql).toContain("add column if not exists founder_note_seen_at timestamptz");
  });

  it("ride on the shop's floor and on /me, and close through one route", () => {
    expect(read("src/lib/shop/shop.ts")).toContain("welcome: welcome.shop,");
    expect(read("src/app/api/v1/me/route.ts")).toContain(
      "founderNote: welcome.founderNote,",
    );
    expect(read("src/app/api/v1/welcome/route.ts")).toContain(
      'z.enum(["shop", "founder-note"])',
    );
  });
});

describe("the words", () => {
  it("are the founder's, exactly", () => {
    expect(WELCOME_TITLE).toBe("Welcome to CardFlare");
    expect(welcomeAmountLine(150)).toBe("+150 Embers");
    expect(welcomeBody(150)).toBe(
      "Here's 150 Embers on us, enough for your first border. Earn more by trading.",
    );
    expect(WELCOME_START).toBe("Start shopping");
    expect(FOUNDER_NOTE_TITLE).toBe("Thanks for being here");
    expect(FOUNDER_NOTE_BODY).toBe(
      "People we met across a table became some of our closest friends. CardFlare exists to connect people the same way, and we hope it helps these communities grow even further",
    );
    /* No full stop at the end, and the heart is drawn in brand green, not
       an emoji (the founder, 2026-12-06). */
    expect(FOUNDER_NOTE_BODY.endsWith(".")).toBe(false);
    expect(FOUNDER_NOTE_BODY).not.toContain("💚");
    expect(FOUNDER_NOTE_SIGN).toBe("Love, Zach & Savannah");
    expect(FOUNDER_NOTE_ROLE).toBe("CardFlare Cofounders");
    expect(FOUNDER_NOTE_GO).toBe("Let's go");
    expect(FOUNDER_NOTE_LABEL).toBe("A note from Zach & Savannah");
  });

  it("carry no em dash (the founder: they 'make things clearly look AI')", () => {
    for (const line of [
      GIFT_LOCKED,
      WELCOME_TITLE,
      welcomeBody(150),
      WELCOME_START,
      FOUNDER_NOTE_TITLE,
      FOUNDER_NOTE_BODY,
      FOUNDER_NOTE_SIGN,
      FOUNDER_NOTE_ROLE,
      FOUNDER_NOTE_GO,
      FOUNDER_NOTE_LABEL,
    ]) {
      expect(line).not.toContain("—");
    }
  });

  it("are byte-identical on both platforms", () => {
    expect(read("mobile/src/shop-rules.ts")).toBe(read("src/lib/shop/shop-rules.ts"));
    expect(read("mobile/src/intro-copy.ts")).toBe(read("src/lib/onboarding/intro.ts"));
  });

  it("replace the welcome line, which is gone from both", () => {
    for (const path of [
      "src/app/shop/page.tsx",
      "mobile/src/screens/shop.tsx",
      "src/lib/shop/shop-rules.ts",
    ]) {
      expect(read(path)).not.toContain("welcomeGiftLine");
    }
    expect(read("src/app/shop/page.tsx")).toContain(
      "<WelcomeShopPopup amount={front.welcome} />",
    );
    expect(read("mobile/src/screens/shop.tsx")).toContain(
      "<WelcomeShopPopup amount={shop.welcome}",
    );
  });
});

describe("where the notes show", () => {
  it("the founder's note goes first on the Feed; the spotlight waits", () => {
    const web = read("src/app/feed/page.tsx");
    /* The invite card (referrals.ts) queues after the note as well. */
    expect(web.replace(/\s+/g, " ")).toContain(
      "<FounderNoteOnFeed after={ tour ? <PostSpotlight /> : referralPopup ? <ReferralPopup /> : null } />",
    );
    const app = read("mobile/src/screens/home.tsx");
    expect(app).toContain("hold={founderNoteOwed}");
    /* Only from this visit's own answer: a kept account may be out of date. */
    expect(app).toMatch(
      /const founderNoteOwed =\s*mode === "following" &&\s*!guest &&\s*meFresh &&/,
    );
    expect(app).toContain("focused={focused}");
    expect(read("mobile/src/spotlight.tsx")).toContain(
      "if (!hole || hold) return null;",
    );
  });

  it("is in Settings -> Help on both platforms", () => {
    expect(read("src/app/profile/settings/settings-content.tsx")).toContain(
      "<FounderNoteAgain label={FOUNDER_NOTE_LABEL} />",
    );
    expect(read("mobile/src/screens/settings.tsx")).toContain(
      "<Row label={FOUNDER_NOTE_LABEL} onPress={() => setNote(true)} />",
    );
  });
});

describe("demo mode", async () => {
  const DEMO_SERVER = "../../mobile/src/demo/demo-server";
  const { demoAnswer, demoSaw } = (await import(/* @vite-ignore */ DEMO_SERVER)) as {
    demoAnswer: (m: string, p: string, b: unknown) => { value: unknown } | null;
    demoSaw: (m: string, p: string, v: unknown) => unknown;
  };
  const front = () =>
    (
      demoAnswer("GET", "/api/v1/shop", null)?.value as {
        shop: { welcome?: number | null; canGift?: boolean };
      }
    ).shop;

  it("lets the demo player gift", () => {
    expect(front().canGift).toBe(true);
  });

  it("shows the shop popup once a session, until closed", () => {
    expect(front().welcome).toBe(150);
    demoAnswer("POST", "/api/v1/shop", { action: "buy", slug: "border-ice" });
    expect(front().welcome).toBe(150);
    demoAnswer("POST", "/api/v1/welcome", { seen: "shop" });
    expect(front().welcome ?? null).toBeNull();
  });

  it("shows the founder's note once a session, until closed", () => {
    const me = () =>
      (
        demoSaw("GET", "/api/v1/me", { player: { id: "p1", displayName: "Zach" } }) as {
          player: { founderNote?: boolean };
        }
      ).player.founderNote;
    expect(me()).toBe(true);
    demoAnswer("POST", "/api/v1/welcome", { seen: "founder-note" });
    expect(me()).toBe(false);
  });
});
