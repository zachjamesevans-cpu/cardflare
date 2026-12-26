import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it, vi } from "vitest";

vi.mock("next/font/google", () => ({}));

import robots from "@/app/robots";
import { keepTyped } from "@/lib/forms/keep-typed";
import { pageMeta } from "@/lib/page-meta";

/**
 * The website holding together when something goes wrong, and saying what
 * it is to the outside: dropped requests, forms that keep what was typed,
 * link previews, and the privacy page's facts against the code they are
 * about.
 */
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
/** Prettier wraps where it likes: compared on one line. */
const flat = (path: string) => read(path).replace(/\s+/g, " ");

describe("a dropped request", () => {
  it("never swaps the whole page for a dead end: there is one with a way on", () => {
    for (const path of ["src/app/error.tsx", "src/app/global-error.tsx"]) {
      expect(read(path)).toContain('"use client"');
      expect(read(path)).toContain("Sentry.captureException(error)");
      expect(read(path)).toContain("Try again");
    }
  });

  it.each([
    "feed/post-social",
    "feed/flare-message",
    "feed/flare-cards-sheet",
    "feed/undo-toast",
    "feed/post-actions",
    "feed/flare-progress-sheet",
    "feed/feed-view-picker",
    "feed/postal-ask",
    "shop/item-sheet",
    "shop/bundle-sheet",
    "shop/buy-buttons",
    "shop/bought-banner",
    "shop/shop-floor",
    "nearby/nearby-card",
    "nearby/nearby-matches",
    "nearby/new-message-composer",
    "events/auto-join",
    "lists/remove-entry",
    "auth/signup-form",
    "auth/sign-in-form",
    "auth/password-sign-in-form",
    "auth/reset-request-form",
    "auth/new-password-form",
    "stores/store-page-form",
    "stores/store-post-composer",
    "event-hub/add-timer-form",
  ])("%s asks the server through safeAction", (name) => {
    const source = read(`src/components/${name}.tsx`);
    expect(source).toContain('from "@/lib/safe-action"');
    expect(source).toMatch(/safeAction\(/);
  });
});

describe("a form that was turned away", () => {
  it("keeps what was typed", () => {
    for (const name of [
      "stores/store-page-form",
      "stores/store-post-composer",
      "event-hub/add-timer-form",
    ]) {
      expect(read(`src/components/${name}.tsx`)).toMatch(/onSubmit=\{keepTyped\(/);
    }
    /* Sign-up holds every field itself, the password too. */
    const signup = read("src/components/auth/signup-form.tsx");
    for (const field of ["password", "displayName", "email", "handle"]) {
      expect(signup).toContain(`value={${field}}`);
    }
  });

  it("submits by hand, so React never empties the fields", () => {
    const run = vi.fn();
    const preventDefault = vi.fn();
    vi.stubGlobal(
      "FormData",
      class {
        constructor(public form: unknown) {}
      },
    );
    keepTyped(run)({ preventDefault, currentTarget: "the form" } as never);
    vi.unstubAllGlobals();
    expect(preventDefault).toHaveBeenCalled();
    expect(run).toHaveBeenCalledWith({ form: "the form" });
  });

  it("says a picture is too big before sending it", () => {
    const composer = flat("src/components/stores/store-post-composer.tsx");
    expect(composer).toContain("file.size > STORE_IMAGE_MAX_BYTES");
    expect(composer).toContain("over 2MB. Pick a smaller one.");
  });
});

describe("what a page says about itself", () => {
  it("is its own address and its own words, with a picture", () => {
    const meta = pageMeta("/ultra", "Ultra", "For stores", {
      previewTitle: "Try Ultra",
    });
    expect(meta.alternates).toEqual({ canonical: "/ultra" });
    expect(meta.openGraph).toMatchObject({ url: "/ultra", title: "Try Ultra" });
    expect(meta.openGraph?.images).toHaveLength(1);
    expect(meta.robots).toBeUndefined();
    expect(pageMeta("/p/x", "X", "", { noindex: true }).robots).toEqual({
      index: false,
      follow: false,
    });
  });

  it("the layout claims no address for everybody", () => {
    const layout = read("src/app/layout.tsx");
    expect(layout).not.toMatch(/canonical: |url: "\/"/);
  });

  it("the pages people share say what they are", () => {
    for (const page of [
      "page",
      "ultra/page",
      "max/page",
      "signup/page",
      "tournaments/page",
      "games/[game]/page",
      "b/[binderId]/page",
      "p/[playerId]/page",
      "s/[storeId]/page",
    ]) {
      expect(read(`src/app/${page}.tsx`)).toContain("pageMeta(");
    }
    /* Shared, never searched. */
    expect(flat("src/app/p/[playerId]/page.tsx")).toContain("noindex: true");
  });

  it("robots lets a chat app read a profile, and a crawler never costs a price", () => {
    const rules = robots().rules;
    const closed = [Array.isArray(rules) ? rules : [rules]].flat()[0]?.disallow ?? [];
    expect(closed).not.toContain("/p/");
    expect(closed).toEqual(expect.arrayContaining(["/api/"]));
  });
});

/** Each of these is a sentence about code that can change under it. */
describe("the privacy page tells the truth", () => {
  const page = flat("src/app/privacy/page.tsx");

  it("card photos: who gets them, and for how long they are kept", () => {
    expect(page).toContain("we send the photo to Scrydex");
    expect(read("src/lib/cards/scrydex-vision.ts")).toContain("form.append(");
    expect(page).toContain("after 7 days if you do neither");
    const jobs = read("src/lib/cards/page-jobs.ts");
    expect(jobs).toContain("const KEEP_MS = 7 * DAY_MS;");
    expect(page).toContain("for about 30 days, so the same photo is not");
    expect(jobs).toContain("const KEEP_READS_MS = 30 * DAY_MS;");
    /* The AI readers are the admin's test bench only, so they are not named. */
    expect(read("src/lib/cards/page-reader.ts")).toContain(
      "if (!options.mode && visionConfigured()) return readWithScrydex(crops);",
    );
  });

  it("names every company that is sent something", () => {
    for (const company of [
      "Supabase",
      "Vercel",
      "Stripe",
      "Apple",
      "Resend",
      "Expo",
      "Scrydex",
      "Sentry",
    ]) {
      expect(page).toContain(company);
    }
    expect(page).not.toContain("All three providers");
  });

  it("lists the three kinds of cookie the site sets", () => {
    expect(page).toContain("three kinds of cookie");
    expect(page).not.toContain("sets one cookie");
    expect(existsSync("src/app/i/[handle]/join/route.ts")).toBe(true);
    expect(read("src/lib/players/session.ts")).toContain("PLAYER_COOKIE");
  });

  it("claims no analytics service, because there is none", () => {
    expect(page).toContain("an outside analytics service");
    expect(read("src/app/layout.tsx")).not.toMatch(/plausible|googletagmanager/i);
    expect(read("package.json")).not.toContain("@vercel/analytics");
  });
});

describe("Create account", () => {
  /* Trades pay nothing (founder, 2026-12-03); being at a store does. */
  it("says what really earns Embers", () => {
    const page = read("src/app/signup/page.tsx");
    expect(page).not.toMatch(/Embers for every confirmed trade/);
    expect(page).toContain("Check in at your game store to earn Embers");
  });
});
