import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  POST_FIRST_UPDATE,
  PRINT_COUNTER_CODE,
  SHARE_YOUR_PAGE,
  YOURE_LIVE,
} from "@/lib/stores/store-start-copy";

/**
 * The setup wizard after the store signup pass (2026-12-25). The
 * founder: store signup must be "great, and sexy. seamless."
 *
 * The store page step carries the pin on the map and the @handle and
 * no longer asks for a banner the public page stopped drawing; the
 * preview is the public header; the last step is a finish line with
 * three actions in store-start-copy's words; and a free store walks it
 * all without a plan or a checkout session.
 */

const ROOT = resolve(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(resolve(ROOT, path), "utf8");

const PAGE = "src/app/store/setup/page.tsx";
const page = read(PAGE);
const wizard = read("src/components/stores/setup-wizard.tsx");

/** The source of one step's function, up to the next step's. */
function stepBody(name: string, next: string | null): string {
  const at = page.indexOf(`async function ${name}(`);
  expect(at, `${name} not found`).toBeGreaterThanOrEqual(0);
  const end = next ? page.indexOf(`async function ${next}(`) : page.length;
  return page.slice(at, end);
}

const pageStep = stepBody("PageStep", "ScreensStep");
const doneStep = stepBody("DoneStep", null);

/* No em dashes in anything a store owner reads. */
const EM_DASH = String.fromCharCode(0x2014);

describe("the store page step", () => {
  it("pins the shop on the map with the Settings button's own action", () => {
    expect(page).toContain(
      'import { StoreLocationButton } from "@/components/stores/store-location-button"',
    );
    expect(pageStep).toContain("<StoreLocationButton");
    expect(pageStep).toContain("I'm at the shop now");
    /* One short line on why it matters: the check-in and the distance. */
    expect(page).toMatch(/const PIN_WHY =\s*"[^"]*checked in[^"]*how far you are\."/);

    const button = read("src/components/stores/store-location-button.tsx");
    expect(button).toContain("saveStoreLocationAction(");
    /* Settings still draws it with its own words, no props needed. */
    expect(button).toContain('title = "Location"');
    expect(button).toContain("hint = STORE_LOCATION_HINT");
    expect(button).toContain("label = SET_STORE_LOCATION");
    expect(button).toContain("router.refresh()");
  });

  it("says whether the store already has a pin", () => {
    expect(page).toContain('import { setupFacts } from "./setup-facts"');
    const facts = read("src/app/store/setup/setup-facts.ts");
    expect(facts).toContain('import "server-only"');
    expect(facts).toContain('.select("verified_at, latitude, longitude")');
    expect(pageStep).toContain("facts.pinned ? PIN_AGAIN : PIN_WHY");
  });

  it("sets the @handle, prefilled, live, and only for the owner", () => {
    expect(page).toContain(
      'import { StoreHandleForm } from "@/components/stores/store-handle-form"',
    );
    expect(pageStep).toContain("storeHandleOf(storeId)");
    expect(pageStep).toContain(
      "{owner && hasHandle && (\n                <StoreHandleForm storeId={storeId} handle={handle} />",
    );
    /* Owner is the console's own answer, not a second lock. */
    expect(page).toContain('const owner = store.role === "owner"');
    expect(page).not.toContain('store.role !== "owner"');

    const form = read("src/components/stores/store-handle-form.tsx");
    /* Live availability, asked of the shared pool, saved by the owner-only action. */
    expect(form).toContain("checkStoreHandleAction(storeId, trimmed)");
    expect(form).toContain("setStoreHandleAction");
    expect(read("src/lib/stores/handle-actions.ts")).toContain(
      'viewer.storeRoles[storeId] === "owner"',
    );
    /* A save refreshes the wizard so the preview's @handle follows. */
    expect(form).toContain('if (state.status === "done") router.refresh()');
  });

  it("no longer asks for a banner the public page does not draw", () => {
    expect(page).not.toContain("StoreBannerForm");
    expect(page).not.toContain("store-banner-form");
    expect(page).not.toMatch(/\bbanner\b/i);
    /* The component and its data stay, for Settings. */
    expect(read("src/app/store/settings/page.tsx")).toContain("<StoreBannerForm");
  });

  it("previews the public header: top row with the @handle, logo circle, stats, bio", () => {
    expect(pageStep).toContain("<StoreTopRow");
    expect(pageStep).toContain("handle={handle}");
    expect(pageStep).toContain("verified={facts.verified}");
    expect(pageStep).toContain("<StorePageHeader");
    expect(pageStep).toContain("<StatRow items={stats} />");
    expect(pageStep).toContain("status={openStatus(page.hours, timeZone)}");
    expect(pageStep).toContain("storePath({ storeId, handle })");
    /* A brand-new store has no numbers: the preview says where they go. */
    expect(pageStep).toContain("stats.length > 0 ?");
    /* No logo is the monogram, drawn by the header itself. */
    const header = read("src/components/stores/store-page-header.tsx");
    expect(header).toContain("{monogram(name)}");
  });
});

describe("the finish line", () => {
  it("is titled with store-start-copy's words, in the dots too", () => {
    expect(doneStep).toContain("title={YOURE_LIVE}");
    expect(wizard).toContain("done: YOURE_LIVE");
    expect(YOURE_LIVE).toBe("You're live");
  });

  it("offers exactly the three actions, by their shared names", () => {
    for (const name of [
      "{PRINT_COUNTER_CODE}",
      "{SHARE_YOUR_PAGE}",
      "{POST_FIRST_UPDATE}",
    ]) {
      expect(doneStep).toContain(name);
    }
    expect(doneStep.match(/<FinishAction/g)).toHaveLength(3);
    for (const words of [PRINT_COUNTER_CODE, SHARE_YOUR_PAGE, POST_FIRST_UPDATE]) {
      expect(words.length).toBeGreaterThan(0);
      /* Imported, never retyped. */
      expect(page).not.toContain(`"${words}"`);
    }
  });

  it("prints the counter code large, with the print-ready PDF", () => {
    expect(doneStep).toContain("href={`/poster/${joinCode}`}");
    expect(doneStep).toContain('id="counter-code"');
    expect(doneStep).toContain("<JoinPoster");
    /* The poster brings Print and Download PDF of its own. */
    const poster = read("src/components/events/join-poster.tsx");
    expect(poster).toContain("<PrintButton />");
    expect(poster).toContain("Download PDF");
  });

  it("shares /s/<handle> with the share sheet, else the copied link", () => {
    expect(doneStep).toContain("storePath({ storeId, handle })");
    expect(doneStep).toContain("<SetupSharePage");
    const share = read("src/components/stores/setup-share-page.tsx");
    expect(share).toContain("navigator.share");
    expect(share).toContain("navigator.clipboard.writeText(url)");
  });

  it("posts from the Posts tab, which is the Ultra offer for a free store", () => {
    expect(doneStep).toContain("href={`/store/posts?as=${storeId}`}");
    expect(doneStep).toContain('tierHasFeature("storePosts", tier)');
    expect(doneStep).toMatch(/canPost\s*\?[\s\S]*?:\s*"Posts are part of Ultra/);
    /* That tab shows the trial card to a store without Ultra. */
    const posts = read("src/app/store/posts/page.tsx");
    expect(posts).toContain('if (!tierHasFeature("storePosts", store.tier))');
    expect(posts).toContain("<ConsoleLocked");
  });

  it("has a quiet way into the console", () => {
    expect(doneStep).toContain('consoleHref("/store", storeId)');
    expect(doneStep).toContain("Open your console");
  });
});

describe("a free store", () => {
  it("is never told it has Ultra by the URL alone", () => {
    expect(page).toContain(
      'const onUltra = await storeHasFeature(store.id, "flarecast")',
    );
    expect(page).not.toContain("justStarted ||");
  });

  it("only asks Stripe when there is a session to ask about", () => {
    expect(page).toMatch(
      /if \(justStarted && params\.session_id\) \{\s*await reconcileCheckoutSession\(params\.session_id, \{ storeId: store\.id \}\);\s*\}/,
    );
    expect(page.match(/reconcileCheckoutSession\(/g)).toHaveLength(1);
  });

  it("can walk every step: the Ultra-only ones offer the trial in place", () => {
    expect(page).toMatch(/step === "screens" &&\s*\(onUltra \?/);
    expect(page).toContain("<UltraLocked");
    /* Every step but the last has Skip and Next. */
    expect(wizard).toContain("Skip for now");
    expect(wizard).toContain("{next && (");
  });
});

describe("the words", () => {
  it("has no em dashes in the wizard", () => {
    for (const file of [
      PAGE,
      "src/components/stores/setup-wizard.tsx",
      "src/components/stores/setup-share-page.tsx",
      "src/components/stores/onboarding.tsx",
    ]) {
      expect(read(file), file).not.toContain(EM_DASH);
    }
  });

  it("keeps every lede short", () => {
    const ledes = [...page.matchAll(/lede=\{?[`"]([^`"]+)[`"]/g)].map((m) => m[1]);
    expect(ledes.length).toBeGreaterThanOrEqual(6);
    for (const lede of ledes) {
      /* The screens lede carries the one how-to; the rest are a line or two. */
      const cap = lede.includes("Enter Fullscreen") ? 240 : 140;
      expect(lede.length, lede).toBeLessThanOrEqual(cap);
    }
  });
});
