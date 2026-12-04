import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The Feed, on both platforms, in the same round.
 *
 * The founder's standing instruction: "all design changes and anything I
 * say should also be programmed exactly the same for the app as well,
 * unless I explicitly say otherwise." The app is the same product, not a
 * companion.
 *
 * This exists because the first cut of the Feed's round two failed it
 * quietly. The four new ITEM kinds were shared - the server derives them
 * once and both clients render them - so the gap was invisible from the
 * server: the app got a new home header and a row of call to actions,
 * and the website's /feed kept an <h1> and a list. Nothing typechecked
 * differently and no test noticed.
 *
 * Read off the source, because that is what a parity rule is about: the
 * same sections, the same wording, in the same order. Whether either one
 * looks right is the visual pass in mobile/VISUAL-PASS.md.
 */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

const web = read("src/app/feed/page.tsx");
const app = read("mobile/src/screens/home.tsx");
const items = read("src/components/feed/feed-items.tsx");
const webPage = read("src/app/feed/page.tsx");
/* The list both the Feed page and the Nearby page draw. */
const webList = read("src/components/feed/feed-list.tsx");
const appRoot = read("mobile/App.tsx");

/** Every item kind the server can produce, from the union itself. */
const KINDS = [
  "wanted",
  "nearbyMatch",
  "nearbyStores",
  "announcement",
  "storePost",
  "board",
  "hunt",
  "upcoming",
  "recent",
  "traded",
  "added",
  /* "pack" left with the shop's Packs tab (2026-12-03). */
  "shop",
  "suggest",
  "start",
];

describe("the Feed's items", () => {
  it.each(KINDS)("%s is drawn on the website", (kind) => {
    /* `board` is the fallthrough on both, so it is asserted by the union
       check below rather than by a branch of its own. */
    if (kind === "board") return;
    expect(items).toContain(`item.kind === "${kind}"`);
  });

  it.each(KINDS)("%s is drawn in the app", (kind) => {
    if (kind === "board") return;
    expect(app).toContain(`item.kind === "${kind}"`);
  });

  it("has no kind the server sends and a client ignores", () => {
    const union = read("src/lib/feed/repository.ts");
    /* camelCase allowed: `nearbyStores` is one kind, not two words. */
    const declared = [...union.matchAll(/^\s*kind: "([a-zA-Z]+)";$/gm)].map(
      (m) => m[1],
    );

    expect([...new Set(declared)].sort()).toEqual([...KINDS].sort());
  });
});

describe("the home screen's furniture", () => {
  it("keeps the shortcut row off the Feed on both", () => {
    /*
     * There were three tiles here — Your wants, Embers store, Customize —
     * and the founder cut them: "the top three things at top can be
     * removed since they're already elsewhere in the app... which will
     * open up more room for people's posts." Every one of them was a
     * second door to a screen that already has one, sitting above the
     * thing the Feed is actually for.
     *
     * Asserted on both platforms rather than deleted, because the row's
     * whole history is one platform growing furniture the other did not.
     */
    /*
     * The row itself, not the words. "Embers store" appeared on the
     * pack item (gone with the Packs tab) and "Customize" is still a route the cosmetics item
     * navigates to — both are Feed posts rather than shortcuts, and
     * asserting on the strings alone would fail on those.
     */
    expect(app).not.toContain("Your wants");
    expect(web).not.toContain("Your wants");
    expect(app).not.toMatch(/const ACTIONS = \[/);
    expect(web).not.toMatch(/const ACTIONS = \[/);
  });

  it("keeps scanning out of the Feed on both", () => {
    /* The founder moved it once already: "move the qr code scanner/code
       entry to Room. No need to have that in the feed." Room holds the
       scanner and the code form on both platforms. */
    expect(app).not.toContain("Scan a code");
    expect(web).not.toContain("Scan a code");
  });

  it("draws nothing for a kind the client has never heard of", () => {
    /*
     * The server ships on Vercel's clock and the app on TestFlight's, so
     * a phone meets kinds newer than itself routinely. Both chains used to
     * END in the board branch, which rendered an unknown kind AS a board -
     * an undefined title over a button to an undefined room. That is how
     * the two platforms came to show different feeds the week the new
     * kinds landed, reported by the founder rather than caught here.
     */
    expect(items).toContain('if (item.kind !== "board") return null;');
    expect(app).toContain('item.kind !== "board" ? null : (');
  });

  it("says why every item is on the screen, and where it belongs", () => {
    /*
     * The founder: "seeing a bunch of random cards posted just doesn't
     * feel great." A feed that explains itself stops feeling arbitrary
     * even when it is thin, and the ordering was always an argument
     * about what is worth a tap - this is that argument said out loud.
     *
     * Both live on the server so the two platforms cannot word them
     * differently, which is what a shared SECTION_TITLES is for.
     */
    const repo = read("src/lib/feed/repository.ts");

    expect(repo).toContain("function reasonFor(item: FeedItem): string");
    expect(repo).toContain("function sectionFor(item: FeedItem): FeedSection");
    expect(repo).toContain("export const SECTION_TITLES");

    /* Headings go through `sectionHeading`, which returns null for a
       section that should not be drawn AND for one this build has no
       title for. Reading the record straight into the markup is what
       put an empty <Text> on the app, and an empty Text still takes a
       line box - 43 points of black above the first card. */
    expect(webList).toContain("sectionHeading(item.section)");
    expect(app).toContain("sectionHeading(item.section)");
    expect(webList).toContain("{item.reason}");
    expect(app).toContain("{item.reason}");
    /* One list for both tabs on the website, as the app's one screen is. */
    expect(webPage).toContain("<FeedList shown={shown} view={view} />");
    expect(read("src/app/nearby/page.tsx")).toContain(
      "<FeedList shown={plan.items} view={view} headings={!showsYours} />",
    );
  });

  it("makes every picture in the answer absolute for a phone", () => {
    /*
     * A relative /api/avatars/... is meaningless to a device with no
     * origin to resolve it against, so it draws as initials. The rule
     * used to name ONE kind and every other face was quietly broken on
     * the phone - the founder: "will has a profile pic but it's not
     * visible". Keyed on the FIELD now, so the next item carrying a face
     * cannot forget it.
     */
    const route = read("src/app/api/v1/feed/route.ts");

    /* Shared now, because the post screen's route forgot the rule and
       the founder saw "A player" with no face. */
    const shared = read("src/lib/api/absolute-avatars.ts");
    expect(shared).toContain("function absoluteAvatars");
    expect(route).toContain("absoluteAvatars");
    expect(read("src/app/api/v1/posts/[postId]/route.ts")).toContain(
      "absoluteAvatars(",
    );
    expect(route).not.toContain('item.kind === "hunt" && item.avatarUrl');
  });

  it("dresses every face in the feed", () => {
    /*
     * PRODUCT.md names "it gives the cosmetics somewhere to be seen" as
     * a reason the Feed earns its place, and it showed bare circles.
     * The founder: "steven b should show his gif he has selected and his
     * avatar and ring effects."
     */
    const repo = read("src/lib/feed/repository.ts");

    /* Through avatarPathFor, which is the one place that knows a GIF is
       shown only while the tier allows it. */
    expect(repo).toContain("avatarSrc(avatarPathFor(row))");
    expect(repo).toContain("async function facesFor");

    for (const source of [items, app]) {
      expect(source).toMatch(/ring=\{(item|person|entry)\.ring\}/);
      expect(source).toMatch(/aura=\{(item|person|entry)\.aura\}/);
    }
  });

  it("draws Verified on a nearby row and never Ultra", () => {
    /*
     * Verified is trust - "cardflare has confirmed this profile is
     * controlled by the listed business" - and it is never for sale.
     * Ultra is the product tier, and a Feed row is not where a shop's
     * plan is anybody's business: the store page's eyebrow is the one
     * place it is said. The server still sends both, separately, so
     * neither client can infer one from the other.
     */
    for (const source of [items, app]) {
      expect(source).toContain("store.verified");
      expect(source).not.toContain("store.ultra");
    }

    const repo = read("src/lib/feed/repository.ts");
    expect(repo).toContain('ultra: store.tier === "ultra"');
    expect(repo).toContain("verified: store.verified");
  });

  it("never carries a coordinate to a client", () => {
    /* The privacy rule as a type: NearbyStore has no latitude and no
       longitude, so a payload cannot leak one by omission. */
    const nearby = read("src/lib/stores/nearby.ts");
    const shape = nearby.slice(
      nearby.indexOf("export interface NearbyStore"),
      nearby.indexOf("const EARTH_MILES"),
    );

    expect(shape).not.toMatch(/\blatitude\b/);
    expect(shape).not.toMatch(/\blongitude\b/);

    for (const source of [items, app]) {
      expect(source).not.toMatch(/store\.latitude/);
      expect(source).not.toMatch(/store\.longitude/);
    }
  });

  it("names the tabs the same on both: Feed is Feed, and the second slot follows the flag", () => {
    /* The founder's fourth pass on the bar: the second slot is Nights
       (rooms open the moment a night is posted, and Going puts you on
       the roster), with Local still built and switched off behind the
       one constant (src/lib/local/enabled.ts). The Room screen stays,
       reachable from Nights, as the code door. */
    expect(appRoot).toContain('tabBarLabel: "Feed"');
    expect(appRoot).toContain('<Tab.Screen name="Local"');
    expect(appRoot).toMatch(/<Tab\.Screen\s+name="Nights"/);
    expect(appRoot).not.toContain('<Tab.Screen name="Room"');
    expect(appRoot).toMatch(/LOCAL_ENABLED \? \(\s*<Tab\.Screen name="Local"/);

    /* Then (2026-10-11) Nearby took that slot on both, and the Nights
       route kept its name with no slot in the bar. */
    expect(appRoot).toContain('tabBarLabel: "Nearby"');

    const webTabs = read("src/components/players/player-tabs.tsx");
    expect(webTabs).toContain('label: "Feed"');
    expect(webTabs).toContain('label: "Local"');
    expect(webTabs).toContain('label: "Nearby"');
    expect(webTabs).not.toContain('label: "Rooms"');
    expect(webTabs).not.toContain('label: "Room"');
    expect(webTabs).toMatch(/LOCAL_ENABLED\s*\?\s*\[\{ href: "\/local"/);
  });

  it("lets the feed be asked for again, with a spinner that actually draws", () => {
    /*
     * The most-reopened screen in the app had no pull to refresh, which
     * quietly teaches that reopening is pointless. It then had one that
     * DID NOT WORK for longer, and this test is why nobody noticed: it
     * asserted the string "<RefreshControl" was in the file.
     *
     * It was. React Native's RefreshControl does not render in this app
     * at all - not here and not on Room, which asks for one too. Pinning
     * `refreshing` true produced no spinner and did not even displace
     * the content, at any offset, on a plain ScrollView as well as the
     * animated one. Measured on the simulator.
     *
     * So the Feed draws its own, off the scroll it already follows for
     * the header. Asserted on the MECHANISM now rather than a component
     * name, because a name is exactly what fooled this file.
     */
    expect(app).not.toContain("<RefreshControl");
    expect(app).toContain("function PullSpinner");
    expect(app).toContain("const PULL_TRIGGER");
    expect(app).toMatch(
      /pull\.value = Math\.max\(0, -\(event\.contentOffset\.y \+ headerRoom\)\)/,
    );
    expect(app).toMatch(
      /if \(pull\.value >= PULL_TRIGGER\) runOnJS\(askForRefresh\)\(\)/,
    );
  });

  it("gives the header its room as an inset, so the spinner has somewhere to sit", () => {
    /*
     * The room used to be padding INSIDE the content, which is why even
     * a working spinner would have been hidden: iOS draws it against the
     * scroll view's own top edge, above the content rather than above
     * the content's padding, and that edge sits under the floating
     * header. An inset moves the edge itself.
     */
    expect(app).toContain("const headerRoom = insets.top + HEADER_CONTENT_HEIGHT;");
    expect(app).toContain("contentInset={{ top: headerRoom }}");
    expect(app).toContain("contentOffset={{ x: 0, y: -headerRoom }}");
    expect(app).toContain("automaticallyAdjustContentInsets={false}");
  });

  it("hides the explainer once the screen has filled up", () => {
    expect(web).toContain("items.length < 3");
    expect(app).toContain("feed.length < 3");
  });

  it("sizes a card by how many are in the row, the same way on both", () => {
    /*
     * "It looks a little silly to have one single card on a thing." One
     * card gets a picture, a row of them gets a rail, and the thresholds
     * are one product's, not two.
     *
     * TWO sizes now, not three. There was a third step - "sm" on the web,
     * 48 in the app - that a row fell to once it held four or more,
     * because the row wrapped and four small tiles were what fitted on
     * one line. The rows scroll sideways now, so nothing has to fit, and
     * a 48px card is too small to recognise on the one row about which
     * cards somebody is chasing.
     */
    const web = readFileSync(
      resolve(import.meta.dirname, "../../src/components/feed/feed-items.tsx"),
      "utf8",
    );

    /* The tiles moved out of the item files into modules of their own
       when the Flare post got its card (feed-tile.tsx, card-rail.tsx). */
    expect(read("src/components/feed/feed-tile.tsx")).toContain(
      "if (count <= 1) return",
    );
    expect(read("mobile/src/card-rail.tsx")).toContain("if (count <= 1) return 160;");

    /* The dropped step stays dropped, on both. */
    expect(web).not.toContain("if (count <= 3) return");
    expect(app).not.toContain("if (count <= 3) return 96;");
  });

  it("draws a card row as a rail you can scroll, on both", () => {
    /*
     * The founder, on a friend's hunt reading "+4 more": "it should be a
     * carousel for these types of things... so you can see all the
     * cards." A count told you what you were missing without showing you
     * any of it.
     *
     * Asserted on both platforms because this is exactly the shape of
     * drift this file exists for: the server sends the same cards to
     * both, so a rail on one and a wrapped row on the other would
     * typecheck, pass every other test, and look like two products.
     */
    expect(read("src/components/feed/feed-tile.tsx")).toContain("function CardRail");
    expect(read("mobile/src/card-rail.tsx")).toContain("function CardRail");

    /* The mechanism, so neither platform quietly goes back to wrapping. */
    const tile = read("src/components/feed/feed-tile.tsx");
    const rail = read("mobile/src/card-rail.tsx");
    expect(tile).toContain("overflow-x-auto");
    expect(tile).not.toContain("flex flex-wrap gap-2");
    expect(rail).toMatch(/<ScrollView\s+horizontal/);
    expect(rail).not.toContain('flexWrap: "wrap"');

    /* And the server has to actually send enough cards to be worth a
       rail - four was the wrapped row's number. */
    const repo = read("src/lib/feed/repository.ts");
    expect(repo).toContain("const CARD_RAIL_CAP");
    expect(repo).not.toContain("const HUNT_SAMPLE");
    expect(repo).not.toContain("const RECENT_SAMPLE");
  });

  it("puts finding a player one tap from the feed, on both", () => {
    /* "Let's make a search icon in the top right of the main feed" was
       the first answer; Search is a tab of its own now, on both bars
       (Feed, Nearby, Messages, Search, Profile), and the Feed's empty
       Following list sends people there, with the same button on both. */
    expect(read("src/components/players/player-tabs.tsx")).toContain(
      '{ href: "/search", label: "Search", icon: Search }',
    );
    expect(read("mobile/App.tsx")).toMatch(
      /name="Search"\s*(\/\*[^*]*\*\/\s*)?component=\{(UI_EXPERIMENT \? SearchLabScreen : )?SearchScreen\}/,
    );
    expect(read("mobile/src/screens/home.tsx")).toContain(
      'toTab(navigation, "Search")',
    );
    expect(read("mobile/src/screens/home.tsx")).not.toContain("FindPlayer");
    expect(read("mobile/src/screens/home.tsx")).toContain('label="Find a player"');
    expect(webPage).toMatch(/<Link href="\/search"[^>]*>\s*Find a player\s*<\/Link>/);
  });

  it("keeps one wants list, and lets it say which state a card is in", () => {
    /* "The 'saved wants' section in the settings is kinda redundant." */
    const settings = read("mobile/src/screens/settings.tsx");
    const row = read("mobile/src/want-row.tsx");
    const entries = read("src/components/players/want-entries.tsx");

    /* The rendered heading, not the word: the file may well explain in a
       comment why the list is no longer here. */
    expect(settings).not.toContain("<Title>Your saved wants</Title>");
    /* The website's settings page is the same housekeeping-only page:
       no wants list (the Flare tab's "Flares" is the one list)
       and no followed-store list (the Room tab's "Following" is). */
    const webSettings = read("src/app/profile/settings/settings-content.tsx");
    expect(webSettings).not.toContain("Your saved wants");
    expect(webSettings).not.toContain("Your locals");
    /* The paste box and the collection import left settings (founder,
       2026-12-03: "old code that we dont use anymore"). */
    expect(webSettings).not.toContain("Paste a deck list");
    expect(webSettings).not.toContain("Your collection");
    /* Both platforms say where a saved card is live, and on both the
       label is the way into that room - the founder: "make label
       tappable so it opens the rooms." A flat, dead label on either side
       is the regression this guards. */
    expect(row).toContain("Live at ");
    expect(entries).toContain("Live at ");
    expect(row).toContain("onOpenRoom");
    expect(entries).toContain("/e/${where.code}");
  });

  it("opens on the Feed, with no header about the viewer, on both", () => {
    /*
     * The founder: "it's not necessary to show my username, flare
     * points, or anything like that. remove those from the top of the
     * main feed to allow the feed to have more vertical space. and also,
     * make sure that this change follows to the website."
     *
     * Both platforms opened with the same row - face, name, want count,
     * Embers - above the first post. All four are facts about the person
     * reading, and all four are still on Profile.
     *
     * This replaces a rule about never drawing "0 Embers" from a missing
     * balance. That rule was about THIS header, which is gone on both, and
     * the app no longer reads a balance out of /me at all.
     */
    expect(app).not.toContain("EmberBadge");
    expect(app).not.toContain("me.player.embersBalance");
    expect(items).not.toContain("embersBalance");

    expect(web).not.toContain("function Header(");
    expect(web).not.toContain("embers_balance");

    /*
     * The want count went with it, on both, and so did the read that
     * served it: the Feed page asks for the feed and the locals now.
     *
     * Keyed on the header's own empty state rather than on "want list",
     * which several ITEMS say for their own reasons - "3 of these are on
     * your want list" is a fact about a post, not about the viewer.
     */
    for (const source of [app, web]) {
      expect(source).not.toContain("No wants saved yet");
    }
    expect(web).not.toContain("listWants");
  });
});

describe("a card in the Feed opens larger", () => {
  /*
   * The founder, on the phone: "I can't click the images in the feed to
   * open the bigger view." The app had it; the website drew the same
   * art as a plain picture. Both open the one zoom now, and a rail hands
   * it the whole shelf so the viewer pages along it without closing.
   */
  it("on the website, through the same zoom as every board", () => {
    const tile = read("src/components/feed/feed-tile.tsx");
    expect(tile).toContain("<CardImageZoom");
    expect(tile).toContain("siblings={shelf}");
  });

  it("in the app, with the rail to swipe along", () => {
    expect(read("mobile/src/card-rail.tsx")).toContain("siblings={shelf}");
    /* Every Feed post is the strip now, one card or many, and the strip
       hands each card its post's shelf. */
    expect(read("mobile/src/flare-feed-card.tsx")).toContain("<FlareStrip");
    expect(read("mobile/src/flare-deck-pager.tsx")).toContain("siblings={shelf}");
  });
});

describe("posting a Flare wakes the Feed", () => {
  /*
   * The founder: "make sure that when I post a flare, it immediately
   * begins a refresh on the main feed so i can click feed instantly and
   * itll already be there."
   *
   * The Feed already reloaded on arrival, which is why a post did
   * eventually appear. But a tab screen stays MOUNTED behind the tab you
   * are looking at, so that reload only began at the tap and you watched
   * it happen. Starting it at the moment of posting means the answer is
   * usually already in hand.
   */
  const refresh = read("mobile/src/feed-refresh.ts");
  const composer = read("mobile/src/screens/flare-composer.tsx");

  it("has one place that says the Feed is out of date", () => {
    expect(refresh).toContain("export function onFeedStale");
    expect(refresh).toContain("export function markFeedStale");
  });

  it("fires it when a Flare lands, whichever way it was posted", () => {
    /* Both branches of the composer - a room's board and an area Flare -
       run through the same success path, so one call covers both. */
    expect(composer).toContain("markFeedStale()");
  });

  it("makes the Feed listen while it is mounted", () => {
    expect(app).toContain("onFeedStale(() => void load(() => true))");
  });

  it("does not raise the pull-to-refresh spinner for it", () => {
    /*
     * `refresh()` is the pull handler and sets `refreshing`. The wake-up
     * calls `load` directly instead, because a spinner for something the
     * viewer did not ask to watch is a screen twitching on its own.
     */
    expect(app).not.toMatch(/onFeedStale\(\(\) => void refresh\(\)\)/);
  });
});

describe("the Feed is Following, Nearby is its own tab, and your own Flares are in the main one", () => {
  /*
   * The founder cut My Flares as "a second door" and then asked for it
   * back: "bring back the my flares tab so everything is equally split
   * into 3 tabs at the top."
   *
   * It came back as a VIEW, not a destination. Your posts are still
   * filed under Following with everyone else's - the Instagram
   * behaviour the founder asked for before it, and what the cut was
   * really about - so the filter reads a post's own `yours` rather than
   * its `tab`. Both halves are pinned, because losing either quietly
   * undoes a round of work.
   *
   * Then it went for good (2026-10-11). The founder: "is my flares even
   * useful anymore now that they're displaying in your own profile?"
   * The same day Nearby took the Rooms slot in the bar, so the Feed has
   * no filter row at all: the Feed tab is Following and the Nearby tab
   * is Nearby, on both platforms. The server still names all three, for
   * the builds and the links that came before.
   */
  const repo = read("src/lib/feed/repository.ts");
  const appApi = read("mobile/src/api.ts");
  const webNearby = read("src/app/nearby/page.tsx");

  it("still knows Following, Nearby and My Flares on the server, in that order", () => {
    expect(repo).toContain('export type FeedTab = "following" | "nearby" | "mine";');
    expect(repo).toContain('mine: "My Flares"');
    for (const source of [repo, appApi]) {
      expect(source).toContain(
        'FEED_TAB_VALUES: FeedTab[] = ["following", "nearby", "mine"]',
      );
    }
  });

  it("draws no filter row on either Feed: one tab, one half of the list", () => {
    /* The app: one screen, told which half to draw by the tab it is on. */
    expect(app).toContain(
      'export function HomeScreen({ mode = "following" }: { mode?: "following" | "nearby" })',
    );
    expect(app).toContain("const tab: FeedTab = mode;");
    expect(app).not.toContain("<FeedFilterTabs");
    expect(appRoot).toContain('{() => <HomeScreen mode="nearby" />}');

    /* The website: a page per tab, over the same remembered list. */
    expect(webPage).not.toContain("FeedFilterTabs");
    expect(webPage).toContain(
      'items.filter((item) => belongsToTab(item, "following"))',
    );
    expect(webNearby).toContain(
      'planNearby(items.filter((item) => belongsToTab(item, "nearby")))',
    );
    for (const source of [webPage, webNearby]) {
      expect(source).toContain(
        "rememberFeed(playerId, () => listFeed(playerId, session?.id ?? null))",
      );
    }
    expect(
      existsSync(
        resolve(
          import.meta.dirname,
          "../..",
          "src/components/feed/feed-filter-tabs.tsx",
        ),
      ),
    ).toBe(false);
  });

  it("keeps the old filter links alive on the website", () => {
    /* `/feed?tab=nearby` is still written by the Rooms page, and
       `/feed?tab=mine` by the composer's "see it" button: the first is
       sent on to Nearby, the second is the plain Feed. Neither is a 404. */
    expect(webPage).toContain('if (tab === "nearby") redirect("/nearby");');
    expect(webPage).not.toContain("notFound");
    expect(webPage).not.toContain('"mine"');
  });

  it("files your own Flares into the main feed, not behind the new tab", () => {
    expect(repo).toContain('if (section === "yours") return "following";');
    /* My Flares selects on the POST, so one item sits under two filters.
       If this ever reads `item.tab === "mine"`, posting has stopped
       changing the feed you are looking at. */
    for (const source of [repo, appApi]) {
      expect(source).toContain('if (tab === "mine") return item.yours === true;');
    }
  });

  it("gives your own Flares no heading, since every one is badged", () => {
    /* "See how under 'following' there's a big gap? close that gap."
       The heading said what each post's own badge already said, and
       what the tab now says a third time. */
    for (const source of [repo, appApi]) {
      expect(source).toContain('if (section === "yours") return null;');
    }
  });

  it("knows every section the server can file an item under", () => {
    /*
     * THE BUG THIS ROUND FOUND. The app's FeedSection was missing
     * "yours" while the server was already sending it, so the heading
     * looked up an undefined title and drew an EMPTY Text - which still
     * takes a line box. Forty-three points of black above the first
     * card, with nothing in it to see or to blame.
     *
     * Read off the server's own record, so a section added there without
     * one in the app fails here rather than on somebody's phone.
     */
    const titles = repo.slice(repo.indexOf("export const SECTION_TITLES"));
    const declared = [
      ...titles.slice(0, titles.indexOf("};")).matchAll(/(\w+): "/g),
    ].map((m) => m[1]);

    expect(declared.length).toBeGreaterThan(3);
    for (const section of declared) {
      expect(appApi, `the app is missing the "${section}" section`).toContain(
        `${section}: "`,
      );
    }
  });

  it("shows an item whose tab it does not recognise, rather than hiding it", () => {
    /*
     * Version skew, and why this one is worth a test. The app ships on
     * TestFlight's clock and the server on Vercel's, so an old build
     * meets tabs newer than itself as a matter of routine. Matching only
     * the known tabs is how a new server silently empties an old phone.
     */
    for (const source of [repo, appApi]) {
      expect(source).toContain("return !FEED_TAB_VALUES.includes(item.tab);");
      expect(source).toContain("if (!item.tab) return true;");
    }
  });
});
