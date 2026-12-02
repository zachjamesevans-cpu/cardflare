import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The words a Flare's direction wears, and the chrome around the Feed.
 *
 * Decided in one round and pinned here so a later edit cannot bring
 * one of the old words back on one platform: a card is "Looking for"
 * or "Offering", never hunted or let go of; the crosshair is the Flare
 * status mark and nothing else's; Follow is one button whoever is
 * being followed; and a tab-bar page's logo goes to the Feed.
 */

const ROOT = resolve(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(resolve(ROOT, path), "utf8");

describe("which way a Flare points", () => {
  it("says Looking for and Offering on the post", () => {
    const card = read("src/components/feed/flare-feed-card.tsx");
    expect(card).toContain('"is looking for"');
    expect(card).toContain('"is offering"');
    /* A post in a hunt says what it did to the hunt, with the name after
       it. The founder (2026-10-15): "in the feed it'll say 'so and so
       updated their hunt' or 'so and so added a new hunt'." */
    /* Hunts hidden (hunts-enabled.ts): the flag is asked first. */
    expect(card).toContain(
      'if (!HUNTS_ENABLED || !item.hunt) return "is looking for";',
    );
    expect(card).toContain('if (item.hunt.started) return "started a hunt:";');
    expect(card).toContain(
      '`added ${item.total} ${item.total === 1 ? "card" : "cards"} to`',
    );
    /* Never the old direction words: a want is not "hunting for" a card. */
    expect(card).not.toMatch(/hunting for|"Hunting"|is hunted/i);
    expect(card).not.toContain("View hunt</");
    expect(card).not.toContain('"Want"');
  });

  it("names the hunt in the status line, on both platforms", () => {
    const app = read("mobile/src/flare-feed-card.tsx");
    expect(app).toContain('if (!HUNTS_ENABLED || !item.hunt) return "is looking for";');
    expect(app).toContain('if (item.hunt.started) return "started a hunt:";');
    expect(app).toContain('`added ${count} ${count === 1 ? "card" : "cards"} to`');
    /* A hunt's first post started it: one reader for the Feed and the
       post page alike. */
    for (const file of ["src/lib/feed/repository.ts", "src/lib/feed/posts.ts"]) {
      expect(read(file), file).toContain("huntStartPosts(");
    }
    expect(read("src/lib/feed/hunt-starts.ts")).toContain(
      '.order("published_at", { ascending: true })',
    );
    /* The tiny row under the cards is gone from both. */
    expect(app).not.toContain("· View hunt");
    expect(read("mobile/src/screens/flare-post.tsx")).not.toContain("· View hunt");
    expect(app).toContain("hunt={item.hunt}");
    expect(read("src/components/feed/flare-feed-card.tsx")).toContain(
      "hunt={HUNTS_ENABLED ? item.hunt : null}",
    );
  });

  it("says it once, in the status line, on both platforms", () => {
    /*
     * The founder, on the post as it was: "site is still showing
     * 'looking for' twice per flare, with the looking for text and
     * looking for button. Delete the 'looking for' and trade/cash
     * buttons... It's redundant when it already says it at the top in
     * bright green." So the chip row under the cards is gone: no
     * Looking for, no Trade, no Cash ok. The header's status line is
     * the one place the direction is said.
     */
    for (const path of [
      "src/components/feed/flare-feed-card.tsx",
      "mobile/src/flare-feed-card.tsx",
      "mobile/src/screens/flare-post.tsx",
    ]) {
      const source = read(path);
      expect(source).not.toContain("FlareTypeChip");
      expect(source).not.toContain('"Cash ok"');
      expect(source).not.toContain('label="Trade"');
    }
    const status = read("src/components/feed/flare-feed-card.tsx");
    expect(status).toContain("<FlareStatus");
    expect(status).toContain("label={statusLabel(item)}");
    /* A finished post changes the line's tense and its glyph; it never
       grows a second line (see found-everywhere.test.ts). */
    expect(status).toContain("done={item.completed}");
  });

  it("keeps a post's extras behind the three dots, on both platforms", () => {
    /*
     * The founder, on a post wearing "Update progress", "2 copies still
     * needed" and "View all 2" under its cards: "Delete... nest all of
     * this in a 3 dot menu in top right. Similar to how instagram does
     * it." So the card carries none of them, the menu carries the list
     * and the progress ticks, and the one button left under the cards
     * is "Offer cards" on somebody else's want.
     */
    const webCard = read("src/components/feed/flare-feed-card.tsx");
    const webMenu = read("src/components/feed/post-actions.tsx");
    const appCard = read("mobile/src/flare-feed-card.tsx");
    const appPager = read("mobile/src/flare-deck-pager.tsx");

    for (const source of [webCard, appCard, appPager]) {
      expect(source).not.toContain("still needed");
      expect(source).not.toContain("copies available");
    }
    /* No buttons for them under the cards: the pager lost "View all",
       and the card lost the progress button that named itself twice. */
    expect(appPager).not.toMatch(/View all \$\{/);
    expect(appCard).not.toContain('label={completed ? "All found');
    expect(webCard).not.toContain("Update progress");
    expect(webCard).not.toMatch(/View all/);
    expect(webCard).toContain("<PostMenu");
    expect(webCard).toContain("<OfferCardsButton");
    expect(webMenu).toContain("<DotsMenu");
    expect(webMenu).toContain("View all ${post.total} cards");
    expect(webMenu).toContain('label: "Update progress"');
    expect(appCard).toContain("<DotsButton");
    expect(appCard).toContain("<ActionSheet");
    expect(appCard).toContain("View all ${total} cards");
    expect(appCard).toContain('label: "Update progress"');
    expect(read("mobile/src/screens/flare-post.tsx")).toContain("<DotsButton");
    /* The dots say where you are; the "1 / 2" beside them said it twice. */
    expect(read("src/components/feed/flare-carousel.tsx")).not.toContain("{at + 1} /");
    expect(appPager).not.toContain("${at + 1} /");
  });

  it("says the same on the older row", () => {
    const items = read("src/components/feed/feed-items.tsx");
    /* Only an offer names its direction; a want is what a Flare is. */
    expect(items).toContain('item.direction === "showcase" ? "Offering" : null');
    expect(items).not.toContain('"Looking for"');
    expect(items).not.toContain("Letting go");
    expect(items).not.toMatch(/\bhunting\b/i);
  });

  it("draws the crosshair on the Flare status mark and on the hunts alike", () => {
    /* The hunts-as-binders round: the crosshair is the hunts icon
       everywhere, the tab's included, and the list with ticks is gone
       from every hunt surface. */
    expect(read("src/components/feed/flare-feed-card.tsx")).toContain("<Crosshair");
    expect(read("src/components/players/hunts-panel.tsx")).toContain("<Crosshair");
    expect(read("src/components/players/hunts-panel.tsx")).not.toContain("ListChecks");
  });

  it("says offer, never pledge, to a person", () => {
    /* The tile's handshake button is gone (see board-tile-offer.test.ts);
       the offer now lives in the zoom, and the words a person reads
       there say offer. */
    const zoom = read("src/components/cards/card-image-zoom.tsx");
    expect(zoom).toContain("You offered.");
    /* `pledges` stays as a prop name; no label or sentence says it. */
    expect(zoom).not.toMatch(/\bPledge\b|your pledge|pledge back|"pledge/);
    expect(read("src/app/p/[playerId]/page.tsx")).not.toContain("pledge");
  });
});

describe("the Feed page", () => {
  const page = read("src/app/feed/page.tsx");
  const nearby = read("src/app/nearby/page.tsx");
  const list = read("src/components/feed/feed-list.tsx");
  const items = read("src/components/feed/feed-items.tsx");

  it("has one empty state per tab and no unreachable extra", () => {
    /* A page per tab now: Following's on the Feed, the empty room on
       Nearby. My Flares went with its tab, and so did its empty state. */
    expect(page.match(/shown\.length === 0/g)).toHaveLength(1);
    expect(page).toContain("Nothing from people yet");
    expect(nearby.match(/plan\.posts === 0/g)).toHaveLength(1);
    expect(nearby).toContain("No other players nearby yet");
    for (const source of [page, nearby]) {
      expect(source).not.toContain("No Flares of yours yet");
      expect(source).not.toContain("You have not posted yet");
    }
  });

  it("draws no reason line under a post, a store's included", () => {
    expect(list).toContain('item.kind !== "hunt" && item.kind !== "storePost"');
  });

  it("defines agoFrom once, on the post, and the row borrows it", () => {
    expect(items).not.toContain("function agoFrom");
    expect(items).toContain(
      'import { agoFrom, FlareFeedCard } from "@/components/feed/flare-feed-card"',
    );
    expect(read("src/components/feed/flare-feed-card.tsx")).toContain(
      "export function agoFrom(",
    );
  });

  it("shows Wanted near you whatever Local's switch says, as the app does", () => {
    /* A reply opens in Messages, which stays on with Local off; the old
       gate hid the card on the website while the app showed it. */
    const block = items.slice(items.indexOf('item.kind === "nearbyMatch"'));
    expect(block.slice(0, 400)).toContain(
      "<WantedSummaryCard summary={item.summary} />",
    );
    expect(block.slice(0, 400)).not.toContain("LOCAL_ENABLED");
  });

  it("offers a guest the account first, and a way in second", () => {
    /* One door for both tabs, each coming back to itself. */
    expect(list).toContain("Create account");
    expect(list).toMatch(/>\s*Sign in\s*</);
    expect(list).not.toContain("Join free");
    expect(page).toContain('<GuestDoor next="/feed" />');
    expect(nearby).toContain('<GuestDoor next="/nearby" />');
    expect(read("src/components/players/account-pitch.tsx")).toContain(
      "Create account",
    );
  });
});

describe("the chrome of a tab-bar page", () => {
  it("is one shell for the Feed and a player's page, with the logo on the Feed", () => {
    const shell = read("src/components/players/tab-page-shell.tsx");
    expect(shell).toContain('<Link href="/feed"');
    expect(shell).toContain("<PlayerTabBar />");
    expect(shell).toContain("<TabBarSpacer />");

    for (const path of ["src/app/feed/page.tsx", "src/app/p/[playerId]/page.tsx"]) {
      expect(read(path)).toContain("<TabPageShell");
      expect(read(path)).not.toContain("AppShell");
    }
    /* The name is ProfileHeader's alone: no console title above it. */
    const profile = read("src/app/p/[playerId]/page.tsx");
    expect(profile).not.toContain("What this player has traded for");
    expect(profile).toContain("description: `${name} on cardflare`");
  });

  it("sends a hunt page's logo to the Feed too", () => {
    expect(read("src/app/hunts/[huntId]/page.tsx")).toContain('<Link href="/feed"');
  });

  it("takes Back on the tournaments page to the room it came from", () => {
    const page = read("src/app/tournaments/page.tsx");
    expect(page).toContain("function backHref(");
    expect(page).toContain('"/feed"');
  });
});

describe("Follow, one look for players and stores", () => {
  it("shares one class between the two buttons", () => {
    const shared = 'from "@/components/players/follow-styles"';
    expect(read("src/components/players/follow-button.tsx")).toContain(shared);
    expect(read("src/components/stores/follow-store-button.tsx")).toContain(shared);
    expect(read("src/components/stores/follow-store-button.tsx")).not.toContain(
      "buttonStyles(",
    );
  });

  it("gives a guest a Follow that starts sign-up and comes back, on both pages", () => {
    const player = read("src/app/p/[playerId]/page.tsx");
    const store = read("src/app/s/[storeId]/page.tsx");
    expect(player).toContain(
      "href={`/signup?next=${encodeURIComponent(`/p/${playerId}`)}`}",
    );
    expect(store).toContain(
      "href={`/signup?next=${encodeURIComponent(`/s/${store.storeId}`)}`}",
    );
    for (const source of [player, store]) {
      expect(source).not.toContain("Sign in to follow");
      expect(source).not.toMatch(/your locals/i);
    }
  });
});
