import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  ACTIVE_DAYS_NEEDED,
  ACTIVE_WINDOW_DAYS,
  ADD_INVITER_DAYS,
  APP_STORE_URL,
  BINDER_CARDS_NEEDED,
  EXPIRED_LINE,
  INVITEE_WAITING_LINE,
  INVITER_REWARDED,
  MONTHLY_REFERRAL_CAP,
  POPUP_ACTIVE_DAYS,
  POPUP_BODY,
  POPUP_GO,
  POPUP_TITLE,
  REFERRAL_EMBERS,
  REWARD_LINE,
  STATUS_CHIPS,
  WAITING_LINE,
  activeDaysInWindow,
  activeWindowClosed,
  daysLeftToAddInviter,
  handleFromInviteUrl,
  inviteEnterLine,
  inviteHandle,
  inviteLink,
  inviteShareMessage,
  inviteSignupPath,
  inviteTitle,
  inviterRefusal,
  inviterRefusalLine,
  joinedLabel,
  ownReferralLines,
  referralPopupOwed,
  referralProgress,
  referralRef,
  rewardNoticeTitle,
  utcDay,
  type ReferralFacts,
} from "@/lib/players/referral-rules";

/**
 * Referrals (2026-12-08): every rule the founder approved, the copy
 * twin, the migration, the links that open the app, and the payout's
 * idempotency, monthly limit and inviter-trade exclusion against a small
 * stand-in database.
 */

const ROOT = resolve(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(resolve(ROOT, path), "utf8");
const flat = (text: string) => text.replace(/\s+/g, " ");

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-12-10T15:00:00.000Z");
const ago = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString();
const dayOf = (iso: string) => iso.slice(0, 10);

/* --- The words and the rules, on both platforms -------------------- */

describe("the shared rules and copy", () => {
  it("are the same file, byte for byte, in the app", () => {
    expect(read("mobile/src/referral-rules.ts")).toBe(
      read("src/lib/players/referral-rules.ts"),
    );
  });

  it("import nothing, so the app can carry them", () => {
    expect(read("src/lib/players/referral-rules.ts")).not.toMatch(/^import /m);
  });

  it("are the approved numbers", () => {
    expect(REFERRAL_EMBERS).toBe(50);
    expect(ADD_INVITER_DAYS).toBe(7);
    expect(ACTIVE_WINDOW_DAYS).toBe(14);
    expect(ACTIVE_DAYS_NEEDED).toBe(3);
    expect(BINDER_CARDS_NEEDED).toBe(10);
    expect(MONTHLY_REFERRAL_CAP).toBe(10);
    expect(POPUP_ACTIVE_DAYS).toBe(3);
    expect(APP_STORE_URL).toBe("https://apps.apple.com/app/id6801574406");
  });

  it("say what the founder approved", () => {
    expect(REWARD_LINE).toBe("You'll both get 50 Embers once you're set up.");
    expect(inviteTitle("Maya")).toBe("Maya invited you to cardflare");
    expect(inviteEnterLine("maya")).toBe("When you sign up, enter @maya");
    expect(POPUP_TITLE).toBe("Know other collectors?");
    expect(POPUP_BODY).toBe(
      "Invite a friend. You both get 50 Embers once they're set up.",
    );
    expect(POPUP_GO).toBe("Invite friends");
    expect(WAITING_LINE).toBe("Monthly limit reached, counts next month");
    expect(STATUS_CHIPS).toEqual({
      joined: "Joined",
      "setting-up": "Getting set up",
      waiting: "Counts next month",
      rewarded: "Rewarded +50",
      expired: "Expired",
    });
    expect(rewardNoticeTitle("Maya")).toBe("You and Maya each got 50 Embers");
    expect(inviteShareMessage("zach")).toContain("https://cardflare.gg/i/zach");
  });

  it("never write an em dash, and always write cardflare in lowercase", () => {
    const files = [
      "src/lib/players/referral-rules.ts",
      "src/lib/players/referrals.ts",
      "src/lib/players/referral-actions.ts",
      "src/components/players/referral-controls.tsx",
      "src/components/players/referrals-panel.tsx",
      "src/app/i/[handle]/page.tsx",
      "src/app/i/[handle]/join/route.ts",
      "src/app/api/v1/referrals/route.ts",
      "src/app/api/v1/invite/[handle]/route.ts",
      "mobile/src/referrals.tsx",
      "mobile/src/invite-link.ts",
      "mobile/src/screens/invite.tsx",
      "mobile/src/demo/demo-referrals.ts",
      "supabase/migrations/20261208090000_referrals.sql",
      "tests/unit/referrals.test.ts",
    ];
    const emDash = String.fromCharCode(0x2014);
    for (const file of files) {
      expect(read(file), file).not.toContain(emDash);
    }
    const rules = read("src/lib/players/referral-rules.ts");
    /* Every user-facing string: no capitalised brand name. */
    for (const [, text] of rules.matchAll(/["`]([^"`\n]*)["`]/g)) {
      expect(text, text).not.toContain("CardFlare");
    }
  });
});

describe("links and handles", () => {
  it("normalises what is typed into a handle, or refuses it", () => {
    expect(inviteHandle("@Zach_B ")).toBe("zach_b");
    expect(inviteHandle("zach")).toBe("zach");
    expect(inviteHandle("@@zach")).toBe("zach");
    expect(inviteHandle("zz")).toBeNull();
    expect(inviteHandle("no spaces")).toBeNull();
    expect(inviteHandle("a".repeat(21))).toBeNull();
    expect(inviteHandle(null)).toBeNull();
    expect(inviteHandle(undefined)).toBeNull();
  });

  it("builds the shared link and the web sign-up door", () => {
    expect(inviteLink("zach")).toBe("https://cardflare.gg/i/zach");
    expect(inviteSignupPath("zach")).toBe("/i/zach/join");
  });

  it("reads the inviter out of every link that can open the app", () => {
    expect(handleFromInviteUrl("https://cardflare.gg/i/zach")).toBe("zach");
    expect(handleFromInviteUrl("https://www.cardflare.gg/i/Zach")).toBe("zach");
    expect(handleFromInviteUrl("https://cardflare.gg/i/zach/")).toBe("zach");
    expect(handleFromInviteUrl("https://cardflare.gg/i/zach?utm=imessage")).toBe(
      "zach",
    );
    expect(handleFromInviteUrl("cardflare://i/zach_b")).toBe("zach_b");
    /* Not an invite. */
    expect(handleFromInviteUrl("https://cardflare.gg/b/k7q2m9xa")).toBeNull();
    expect(handleFromInviteUrl("https://cardflare.gg/i/zach/join")).toBeNull();
    expect(handleFromInviteUrl("https://evil.example/i/zach")).toBeNull();
    expect(handleFromInviteUrl("https://cardflare.gg/i/%E0%A4%A")).toBeNull();
    expect(handleFromInviteUrl(null)).toBeNull();
  });
});

describe("adding an inviter", () => {
  const base = {
    inviteeId: "me",
    inviteeCreatedAt: ago(2),
    inviterId: "friend",
    hasInviter: false,
    invitedThem: false,
    now: NOW,
  };

  it("is allowed for a new account with no inviter", () => {
    expect(inviterRefusal(base)).toBeNull();
  });

  it("refuses a handle nobody has", () => {
    expect(inviterRefusal({ ...base, inviterId: null })).toBe("not-found");
  });

  it("refuses yourself", () => {
    expect(inviterRefusal({ ...base, inviterId: "me" })).toBe("self");
  });

  it("refuses a second inviter: one, ever", () => {
    expect(inviterRefusal({ ...base, hasInviter: true })).toBe("has-inviter");
  });

  it("refuses somebody you invited (no swapping)", () => {
    expect(inviterRefusal({ ...base, invitedThem: true })).toBe("invited-them");
  });

  it("closes 7 days after the account was made", () => {
    expect(inviterRefusal({ ...base, inviteeCreatedAt: ago(6.9) })).toBeNull();
    expect(inviterRefusal({ ...base, inviteeCreatedAt: ago(7) })).toBe("too-late");
    expect(inviterRefusal({ ...base, inviteeCreatedAt: ago(30) })).toBe("too-late");
    expect(daysLeftToAddInviter(ago(0), NOW)).toBe(7);
    expect(daysLeftToAddInviter(ago(6.5), NOW)).toBe(1);
    expect(daysLeftToAddInviter(ago(7), NOW)).toBe(0);
  });

  it("explains every refusal in plain words", () => {
    expect(inviterRefusalLine("not-found", "zahc")).toBe(
      "Nobody on cardflare is @zahc. Check the handle, or leave it empty.",
    );
    expect(inviterRefusalLine("self")).toContain("That's you");
    expect(inviterRefusalLine("has-inviter")).toContain("already have an inviter");
    expect(inviterRefusalLine("too-late")).toContain("first 7 days");
    expect(inviterRefusalLine("invited-them")).toContain("You invited them");
  });
});

/* --- Set up: the three rules --------------------------------------- */

const facts = (over: Partial<ReferralFacts> = {}): ReferralFacts => ({
  inviteeCreatedAt: ago(5),
  hasPicture: true,
  games: 1,
  tradesWithOthers: 1,
  binderCards: 0,
  activeDays: [dayOf(ago(5)), dayOf(ago(4)), dayOf(ago(2))],
  qualifiedAt: null,
  rewardedAt: null,
  ...over,
});

describe("active days", () => {
  it("count different days inside the first 14, sign-up day included", () => {
    const created = "2026-12-01T22:00:00.000Z";
    expect(
      activeDaysInWindow(created, ["2026-12-01", "2026-12-01", "2026-12-05"]),
    ).toBe(2);
    /* Day 14 is the 13th after sign-up; the day after is outside. */
    expect(activeDaysInWindow(created, ["2026-12-14"])).toBe(1);
    expect(activeDaysInWindow(created, ["2026-12-15"])).toBe(0);
    expect(activeDaysInWindow(created, ["2026-11-30"])).toBe(0);
    expect(activeDaysInWindow(created, ["not a day"])).toBe(0);
  });

  it("close their window 14 days after the sign-up day", () => {
    const created = "2026-12-01T22:00:00.000Z";
    expect(activeWindowClosed(created, new Date("2026-12-14T23:59:00Z"))).toBe(false);
    expect(activeWindowClosed(created, new Date("2026-12-15T00:00:00Z"))).toBe(true);
  });

  it("file under the UTC day", () => {
    expect(utcDay(new Date("2026-12-08T23:30:00-05:00"))).toBe("2026-12-09");
  });
});

describe("where a referral stands", () => {
  it("qualifies with a picture, a game, a trade and 3 days", () => {
    const progress = referralProgress(facts(), NOW);
    expect(progress.qualifies).toBe(true);
    expect(progress.status).toBe("waiting");
  });

  it("takes 10 binder cards instead of a trade, and not 9", () => {
    expect(
      referralProgress(facts({ tradesWithOthers: 0, binderCards: 10 }), NOW).qualifies,
    ).toBe(true);
    const nine = referralProgress(facts({ tradesWithOthers: 0, binderCards: 9 }), NOW);
    expect(nine.qualifies).toBe(false);
    expect(nine.left).toBe("Needs a trade or 10 binder cards");
  });

  it("needs a profile: a picture and a game", () => {
    expect(referralProgress(facts({ hasPicture: false }), NOW).left).toBe(
      "Needs a profile picture",
    );
    expect(referralProgress(facts({ games: 0 }), NOW).left).toBe(
      "Needs to pick a game",
    );
    expect(referralProgress(facts({ hasPicture: false, games: 0 }), NOW).left).toBe(
      "Needs a profile picture and a game",
    );
  });

  it("says what is left in one line, with the days", () => {
    const progress = referralProgress(
      facts({ tradesWithOthers: 0, activeDays: [dayOf(ago(5)), dayOf(ago(3))] }),
      NOW,
    );
    expect(progress.status).toBe("setting-up");
    expect(progress.left).toBe("Needs a trade or 10 binder cards · 2 of 3 days");
  });

  it("is Joined until anything has happened", () => {
    const progress = referralProgress(
      facts({
        inviteeCreatedAt: ago(0.5),
        hasPicture: false,
        games: 0,
        tradesWithOthers: 0,
        activeDays: [dayOf(ago(0.5))],
      }),
      NOW,
    );
    expect(progress.status).toBe("joined");
    expect(progress.left).toBe(
      "Needs a profile picture and a game · Needs a trade or 10 binder cards · 1 of 3 days",
    );
  });

  it("expires when 3 days did not happen in the first 14", () => {
    const late = facts({
      inviteeCreatedAt: ago(20),
      activeDays: [dayOf(ago(20)), dayOf(ago(19)), dayOf(ago(2))],
    });
    const progress = referralProgress(late, NOW);
    expect(progress.status).toBe("expired");
    expect(progress.left).toBe(EXPIRED_LINE);
    expect(progress.qualifies).toBe(false);
  });

  it("does not expire once the days were met, however late the rest comes", () => {
    const slow = facts({
      inviteeCreatedAt: ago(30),
      tradesWithOthers: 0,
      activeDays: [dayOf(ago(30)), dayOf(ago(29)), dayOf(ago(28))],
    });
    expect(referralProgress(slow, NOW).status).toBe("setting-up");
    expect(referralProgress({ ...slow, binderCards: 12 }, NOW).qualifies).toBe(true);
  });

  it("is still counting inside the window", () => {
    const early = facts({ inviteeCreatedAt: ago(10), activeDays: [dayOf(ago(10))] });
    expect(referralProgress(early, NOW).status).toBe("setting-up");
  });

  it("stays qualified once stamped, and rewarded once paid", () => {
    expect(
      referralProgress(facts({ hasPicture: false, qualifiedAt: ago(1) }), NOW).status,
    ).toBe("waiting");
    const paid = referralProgress(facts({ rewardedAt: ago(1) }), NOW);
    expect(paid.status).toBe("rewarded");
    expect(paid.left).toBeNull();
  });

  it("tells the invitee their own side in plain words", () => {
    expect(ownReferralLines("rewarded", null)).toEqual([INVITER_REWARDED]);
    expect(ownReferralLines("waiting", WAITING_LINE)).toEqual([INVITEE_WAITING_LINE]);
    expect(ownReferralLines("expired", EXPIRED_LINE)).toEqual([EXPIRED_LINE]);
    expect(ownReferralLines("setting-up", "1 of 3 days")).toEqual([
      REWARD_LINE,
      "1 of 3 days",
    ]);
  });

  it("labels the joined date the same on both platforms", () => {
    expect(joinedLabel("2026-12-08T12:00:00Z")).toBe("Joined Dec 8");
    expect(joinedLabel("nonsense")).toBe("Joined");
  });
});

describe("the Feed's invite card", () => {
  it("is owed after 3 active days, until it is closed", () => {
    expect(referralPopupOwed({ activeDays: 2, seenAt: null })).toBe(false);
    expect(referralPopupOwed({ activeDays: 3, seenAt: null })).toBe(true);
    expect(referralPopupOwed({ activeDays: 9, seenAt: ago(1) })).toBe(false);
  });

  it("queues behind the founder's note and the spotlight, on the website", () => {
    const feed = flat(read("src/app/feed/page.tsx"));
    expect(feed).toContain(
      "<FounderNoteOnFeed after={ tour ? <PostSpotlight /> : referralPopup ? <ReferralPopup /> : null } />",
    );
    expect(feed).toContain(
      ") : tour ? ( <PostSpotlight /> ) : ( referralPopup && <ReferralPopup /> )",
    );
    expect(feed).toContain("referralPopupFor(playerId)");
  });

  it("queues behind them in the app too, and is remembered per account on the phone", () => {
    const home = flat(read("mobile/src/screens/home.tsx"));
    expect(home).toContain(
      "Boolean(me?.player.referralPopup) && !founderNoteOwed && !spotlightUp;",
    );
    expect(home).toContain('navigation.navigate("Settings", { section: "referrals" })');
    const app = read("mobile/src/referrals.tsx");
    expect(app).toContain("`cf.referral-popup-seen.${playerId}`");
    expect(app).toContain("await markReferralPopupSeen()");
    /* Demo mode never writes the phone's real memory. */
    expect(app).toMatch(
      /async function popupSeenHere[\s\S]*?if \(demoOn\(\)\) return false;/,
    );
  });

  it("keeps seen on the account, from both doors", () => {
    expect(read("src/app/api/v1/me/route.ts")).toContain("referralPopup,");
    expect(read("src/app/api/v1/referrals/route.ts")).toContain(
      'z.object({ action: z.literal("popup-seen") })',
    );
    expect(read("src/lib/players/referral-actions.ts")).toContain(
      "export async function markReferralPopupSeenAction",
    );
  });
});

/* --- The database: the migration ----------------------------------- */

describe("the migration", () => {
  const sql = read("supabase/migrations/20261208090000_referrals.sql");
  const oneLine = flat(sql);

  it("gives each invitee one inviter, never themselves", () => {
    expect(oneLine).toContain(
      "create unique index if not exists referrals_invitee_idx on public.referrals (invitee_id);",
    );
    expect(oneLine).toContain(
      "constraint referrals_not_self check (inviter_id <> invitee_id)",
    );
  });

  it("cascades both ends with the account and leaves paid Embers alone", () => {
    expect(oneLine).toContain(
      "inviter_id uuid not null references public.players (id) on delete cascade",
    );
    expect(oneLine).toContain(
      "invitee_id uuid not null references public.players (id) on delete cascade",
    );
    expect(sql).not.toMatch(/delete from public\.ember_ledger/i);
  });

  it("records active days once per player per day", () => {
    expect(oneLine).toContain("primary key (player_id, day)");
  });

  it("is service-role only and safe to run twice", () => {
    expect(oneLine).toContain(
      "alter table public.referrals enable row level security;",
    );
    expect(oneLine).toContain(
      "alter table public.player_active_days enable row level security;",
    );
    expect(sql).not.toMatch(/create policy/i);
    expect(sql).toContain("create table if not exists public.referrals");
    expect(sql).toContain("create table if not exists public.player_active_days");
    expect(sql).toContain(
      "add column if not exists referral_popup_seen_at timestamptz",
    );
    expect(sql).toContain("create or replace function public.pay_referral");
    expect(sql).toMatch(
      /revoke all on function public\.pay_referral\(uuid, integer, integer\) from public;/,
    );
    /* Additive only: nothing dropped but constraints it re-adds. */
    for (const [statement] of sql.matchAll(/drop [a-z]+[^;]*;/gi)) {
      expect(statement).toMatch(/drop constraint if exists/);
    }
  });

  it("keeps every earlier notice kind and adds the reward's", () => {
    const before = flat(read("supabase/migrations/20261130090000_support_inbox.sql"));
    const kinds = (text: string) =>
      [
        ...(
          /notifications_kind_check check \(kind in \(([^)]*)\)/.exec(text)?.[1] ?? ""
        ).matchAll(/'([a-z-]+)'/g),
      ].map((match) => match[1]);
    expect(kinds(oneLine)).toEqual([...kinds(before), "referral-reward"]);
  });

  it("pays through grant_embers: spendable, never the badge", () => {
    expect(oneLine).toContain(
      "perform public.grant_embers( r.inviter_id, amount, 'referral:' || r.invitee_id::text || ':inviter', 'Referral' );",
    );
    expect(oneLine).toContain(
      "perform public.grant_embers( r.invitee_id, amount, 'referral:' || r.invitee_id::text || ':invitee', 'Referral' );",
    );
    expect(sql).not.toContain("award_embers");
    expect(referralRef("p2", "inviter")).toBe("referral:p2:inviter");
    expect(referralRef("p2", "invitee")).toBe("referral:p2:invitee");
  });

  it("pays once, and holds the monthly limit under a lock", () => {
    expect(oneLine).toContain("if r.rewarded_at is not null then return 'already';");
    expect(oneLine).toContain("if r.qualified_at is null then return 'not-qualified';");
    expect(oneLine).toContain(
      "perform 1 from public.players where id = r.inviter_id for update;",
    );
    expect(oneLine).toContain("and ref like 'referral:%:inviter'");
    expect(oneLine).toContain("date_trunc('month', now() at time zone 'utc')");
    expect(oneLine).toContain(
      "if paid_this_month >= monthly_cap then return 'capped';",
    );
  });
});

/* --- Links that open the app --------------------------------------- */

describe("the invite link opens the app", () => {
  it("is claimed in apple-app-site-association, its web sign-up door is not", () => {
    const aasa = flat(read("src/app/.well-known/apple-app-site-association/route.ts"));
    expect(aasa).toContain('paths: ["/b/*", "NOT /i/*/join", "/i/*"]');
    const exclude = aasa.indexOf('{ "/": "/i/*/join", exclude: true');
    const claim = aasa.indexOf('{ "/": "/i/*", comment');
    expect(exclude).toBeGreaterThan(-1);
    expect(claim).toBeGreaterThan(exclude);
  });

  it("routes to the Invite screen when signed in", () => {
    const app = flat(read("mobile/App.tsx"));
    expect(app).toContain('Invite: "i/:handle",');
    expect(app).toContain("Invite: { handle: string };");
    expect(app).toContain(
      '<Stack.Screen name="Invite" options={{ title: "Invite" }}> {({ route }) => <InviteScreen handle={route.params.handle} />} </Stack.Screen>',
    );
  });

  it("is noted for sign-up while the welcome gate is up", () => {
    const app = flat(read("mobile/App.tsx"));
    expect(app).toContain('if (gate !== "welcome") return;');
    /* The launching link once per launch, so a later sign-out cannot
       bring back an invite that was already used. */
    expect(app).toContain(
      "if (!launchUrlRead) { launchUrlRead = true; void Linking.getInitialURL()",
    );
    expect(app).toContain('if (gateNow.current === "welcome") noteInviteUrl(url);');
    const welcome = read("mobile/src/screens/welcome.tsx");
    expect(welcome).toContain("const pending = usePendingInvite();");
    expect(welcome).toContain("inviter.trim() || undefined,");
    expect(welcome).toContain("clearPendingInvite();");
  });

  it("lands a reward notice on Referrals in the app", () => {
    const follow = read("mobile/src/follow-href.ts");
    expect(follow).toContain('if (href.startsWith("/profile/settings/")) {');
    expect(read("src/lib/players/referral-rules.ts")).toContain(
      'export const REFERRALS_PATH = "/profile/settings/referrals";',
    );
  });

  it("carries the inviter through web sign-up in a cookie", () => {
    const join = read("src/app/i/[handle]/join/route.ts");
    expect(join).toContain("(await cookies()).set(INVITE_COOKIE, handle, {");
    expect(join).toContain("httpOnly: true");
    const signup = read("src/app/signup/page.tsx");
    expect(signup).toContain("(await cookies()).get(INVITE_COOKIE)?.value");
    expect(read("src/lib/auth/actions.ts")).toContain(
      "(await cookies()).delete(INVITE_COOKIE);",
    );
  });
});

describe("sign-up asks, on both platforms", () => {
  it("has the optional field in the same words", () => {
    const web = read("src/components/auth/signup-form.tsx");
    /* No hint line under it since 2026-12-22 ("make it cleaner"). */
    expect(web).toContain('<Field name="inviter" label={SIGNUP_INVITE_LABEL}>');
    expect(web).toContain('name="inviter"');
    const app = read("mobile/src/screens/welcome.tsx");
    expect(app).toContain("{SIGNUP_INVITE_LABEL}");
    expect(app).not.toContain("SIGNUP_INVITE_HINT");
  });

  it("checks the inviter before the account exists, on the server", () => {
    const signup = read("src/lib/auth/signup.ts");
    expect(signup.indexOf("inviter-not-found")).toBeGreaterThan(-1);
    expect(signup.indexOf("inviter-not-found")).toBeLessThan(
      signup.indexOf("createUser("),
    );
    expect(signup.indexOf("inviterAtSignup(")).toBeGreaterThan(
      signup.indexOf("createUser("),
    );
    expect(read("src/app/api/v1/auth/route.ts")).toContain(
      'return Response.json({ error: "inviter-not-found" }, { status: 400 });',
    );
    expect(read("mobile/src/api.ts")).toContain(
      'if (result.errorCode === "inviter-not-found") {',
    );
  });
});

describe("Settings -> Referrals, on both platforms", () => {
  it("is a category on both, opened as its own page", () => {
    const web = read("src/app/profile/settings/settings-content.tsx");
    expect(web).toContain("referrals: [referralsBlock],");
    const app = read("mobile/src/screens/settings.tsx");
    expect(app).toContain('case "referrals":');
    expect(app).toContain("return page(<ReferralsSection />);");
  });

  it("draws the same cards in the same order", () => {
    const order = [
      "REFERRALS_LINK_HEADING",
      "REFERRALS_HOW_HEADING",
      "REFERRALS_TOTALS.invited",
      "REFERRALS_LIST_HEADING",
      "inviterHeading(",
      "ADD_INVITER_TITLE",
    ];
    for (const file of [
      "src/components/players/referrals-panel.tsx",
      "mobile/src/referrals.tsx",
    ]) {
      const source = read(file);
      const body = source.slice(
        source.indexOf("return (", source.indexOf("Referrals")),
      );
      const at = order.map((marker) => body.indexOf(marker));
      for (const [index, position] of at.entries()) {
        expect(position, `${file}: ${order[index]}`).toBeGreaterThan(-1);
        if (index > 0)
          expect(position, `${file}: ${order[index]}`).toBeGreaterThan(at[index - 1]);
      }
    }
  });

  it("shares with the native sheet in the app and Share or Copy on the website", () => {
    expect(read("mobile/src/referrals.tsx")).toContain(
      "Share.share({ message: inviteShareMessage(handle) })",
    );
    const web = read("src/components/players/referral-controls.tsx");
    expect(web).toContain(
      "navigator.share({ text: inviteShareMessage(handle), url: link })",
    );
    expect(web).toContain("navigator.clipboard.writeText(link)");
  });
});

/* --- Demo mode ------------------------------------------------------- */

describe("demo mode", () => {
  it("shows a friend at every stage, worked out by the real rules", async () => {
    const demo = await import("../../mobile/src/demo/demo-referrals");
    const page = demo.demoReferrals("you");
    expect(page.link).toBe("https://cardflare.gg/i/you");
    expect(page.friends.map((friend) => friend.status)).toEqual([
      "joined",
      "setting-up",
      "rewarded",
      "rewarded",
      "expired",
    ]);
    expect(page.totals).toEqual({ invited: 5, rewarded: 2, embers: 100 });
    expect(page.inviter).toBeNull();
    expect(page.addInviterDays).toBeGreaterThan(0);

    /* The invite link, then adding Maya, then the page with her on it. */
    expect(demo.demoInvite("maya").viewer).toEqual({
      refusal: null,
      alreadyTheirs: false,
    });
    expect(demo.demoInvite("nobody_here").inviter).toBeNull();
    expect(demo.demoAddInviter("nobody_here").ok).toBe(false);
    expect(demo.demoAddInviter("@maya").ok).toBe(true);
    expect(demo.demoAddInviter("sam")).toMatchObject({
      ok: false,
      refusal: "has-inviter",
    });
    expect(demo.demoInvite("maya").viewer?.alreadyTheirs).toBe(true);
    const after = demo.demoReferrals("you");
    expect(after.inviter?.displayName).toBe("Maya Chen");
    expect(after.inviter?.status).toBe("setting-up");
    expect(after.addInviterDays).toBe(0);

    expect(demo.demoReferralPopupOwed()).toBe(true);
    demo.demoReferralPopupSeen();
    expect(demo.demoReferralPopupOwed()).toBe(false);
    demo.demoReferralPopupAgain();
    expect(demo.demoReferralPopupOwed()).toBe(true);
  });

  it("answers every referral call on the phone, and has shots for each screen", () => {
    const server = read("mobile/src/demo/demo-server.ts");
    expect(server).toContain(
      'if (route === "/api/v1/referrals") return { value: demoReferrals(me.handle) };',
    );
    expect(server).toContain('if (parts.length === 4 && parts[2] === "invite") {');
    expect(server).toContain('if (input.action === "add-inviter") {');
    expect(server).toContain(
      "if (player) player.referralPopup = demoReferralPopupOwed();",
    );
    const shots = read("mobile/src/screens/demo-shots.tsx");
    expect(shots).toContain('nav.navigate("Settings", { section: "referrals" })');
    expect(shots).toContain('nav.navigate("Invite", { handle: PEOPLE.maya.handle })');
    expect(shots).toContain("demoReferralPopupAgain();");
  });
});

/* --- The server, against a stand-in database ------------------------ */

type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};
const notices: { inviter: string; invitee: string }[] = [];

function reset() {
  for (const key of Object.keys(tables)) delete tables[key];
  Object.assign(tables, {
    players: [] as Row[],
    referrals: [] as Row[],
    player_active_days: [] as Row[],
    player_games: [] as Row[],
    binders: [] as Row[],
    binder_cards: [] as Row[],
    trades: [] as Row[],
    player_sessions: [] as Row[],
    ember_ledger: [] as Row[],
  });
  notices.length = 0;
}

function orMatch(row: Row, expression: string): boolean {
  /* "a.eq.x,b.eq.y" and "a.in.(x,y),b.in.(x,y)". */
  const parts = expression.match(/[a-z_]+\.(?:eq\.[^,]+|in\.\([^)]*\))/g) ?? [];
  return parts.some((part) => {
    const [column, op, ...rest] = part.split(".");
    const value = rest.join(".");
    if (op === "eq") return row[column] === value;
    return value.slice(1, -1).split(",").includes(String(row[column]));
  });
}

function query(table: string) {
  const filters: ((row: Row) => boolean)[] = [];
  let mode: "select" | "update" = "select";
  let patch: Row = {};
  let head = false;
  let limit = Infinity;
  const rows = () =>
    (tables[table] ?? []).filter((row) => filters.every((f) => f(row)));
  const result = () => {
    const found = rows();
    if (mode === "update") {
      for (const row of found) Object.assign(row, patch);
      return { data: null, error: null };
    }
    const data = found.slice(0, limit);
    return { data: head ? null : data, count: found.length, error: null };
  };
  const q: Record<string, unknown> = {
    select: (_columns?: string, options?: { head?: boolean }) => {
      head = Boolean(options?.head);
      return q;
    },
    eq: (column: string, value: unknown) => {
      filters.push((row) => row[column] === value);
      return q;
    },
    in: (column: string, values: unknown[]) => {
      filters.push((row) => values.includes(row[column]));
      return q;
    },
    is: (column: string, value: null) => {
      filters.push((row) => (row[column] ?? null) === value);
      return q;
    },
    not: (column: string, _op: string, value: null) => {
      filters.push((row) => (row[column] ?? null) !== value);
      return q;
    },
    like: (column: string, pattern: string) => {
      const regex = new RegExp(`^${pattern.replace(/%/g, ".*")}$`);
      filters.push((row) => regex.test(String(row[column])));
      return q;
    },
    or: (expression: string) => {
      filters.push((row) => orMatch(row, expression));
      return q;
    },
    order: () => q,
    limit: (count: number) => {
      limit = count;
      return q;
    },
    update: (values: Row) => {
      mode = "update";
      patch = values;
      return q;
    },
    insert: async (values: Row) => {
      const list = tables[table];
      if (
        table === "referrals" &&
        list.some((row) => row.invitee_id === values.invitee_id)
      ) {
        return { error: { code: "23505", message: "duplicate" } };
      }
      if (
        table === "player_active_days" &&
        list.some((row) => row.player_id === values.player_id && row.day === values.day)
      ) {
        return { error: { code: "23505", message: "duplicate" } };
      }
      list.push({
        id: `${table}-${list.length + 1}`,
        created_at: NOW.toISOString(),
        qualified_at: null,
        rewarded_at: null,
        ...values,
      });
      return { error: null };
    },
    maybeSingle: async () => {
      const { data } = result() as { data: Row[] | null };
      return { data: data?.[0] ?? null, error: null };
    },
    then: (resolve: (value: unknown) => unknown) => resolve(result()),
  };
  return q;
}

/* pay_referral, as the migration writes it. */
const rpc = vi.fn(async (name: string, args: Row) => {
  if (name !== "pay_referral") return { data: null, error: { message: "unknown" } };
  const row = tables.referrals.find((r) => r.id === args.target_referral);
  if (!row) return { data: "missing", error: null };
  if (row.rewarded_at) return { data: "already", error: null };
  if (!row.qualified_at) return { data: "not-qualified", error: null };
  const month = NOW.toISOString().slice(0, 7);
  const paid = tables.ember_ledger.filter(
    (entry) =>
      entry.player_id === row.inviter_id &&
      /^referral:.*:inviter$/.test(String(entry.ref)) &&
      String(entry.created_at).slice(0, 7) === month,
  ).length;
  if (paid >= (args.monthly_cap as number)) return { data: "capped", error: null };
  row.rewarded_at = NOW.toISOString();
  for (const [player, side] of [
    [row.inviter_id, "inviter"],
    [row.invitee_id, "invitee"],
  ] as const) {
    const ref = `referral:${row.invitee_id}:${side}`;
    if (tables.ember_ledger.some((entry) => entry.ref === ref)) continue;
    tables.ember_ledger.push({
      player_id: player,
      reason: "grant",
      earned_delta: 0,
      balance_delta: args.amount,
      ref,
      created_at: NOW.toISOString(),
    });
  }
  return { data: "paid", error: null };
});

vi.mock("@/lib/supabase/admin", () => ({
  isSupabaseConfigured: () => true,
  getSupabaseAdmin: () => ({ from: query, rpc }),
}));
vi.mock("@/lib/notifications/notify", () => ({
  notifyReferralReward: async (inviter: string, invitee: string) => {
    notices.push({ inviter, invitee });
  },
}));
const later: (() => Promise<unknown>)[] = [];
vi.mock("@/lib/after-response", () => ({
  afterResponse: (task: () => Promise<unknown>) => {
    later.push(task);
  },
}));

const referrals = await import("@/lib/players/referrals");

function player(
  id: string,
  handle: string,
  createdDaysAgo: number,
  avatar: string | null = "a.jpg",
) {
  tables.players.push({
    id,
    handle,
    display_name: handle.charAt(0).toUpperCase() + handle.slice(1),
    avatar_url: avatar,
    created_at: ago(createdDaysAgo),
    referral_popup_seen_at: null,
  });
}

/** An invitee who has done everything but the trade. */
function setUpInvitee(id: string, createdDaysAgo = 5) {
  tables.player_games.push({ player_id: id, game: "one-piece" });
  for (const back of [createdDaysAgo, createdDaysAgo - 1, createdDaysAgo - 2]) {
    tables.player_active_days.push({ player_id: id, day: dayOf(ago(back)) });
  }
}

beforeEach(() => {
  reset();
  later.length = 0;
  rpc.mockClear();
  referrals.resetReferralMemory();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

describe("adding an inviter, on the server", () => {
  it("adds a real inviter for a new account, once", async () => {
    player("zach", "zach", 100);
    player("new", "newbie", 1);
    const first = await referrals.addInviter("new", "@Zach", "later", NOW);
    expect(first).toMatchObject({
      ok: true,
      inviter: { playerId: "zach", handle: "zach" },
    });
    expect(tables.referrals).toHaveLength(1);
    expect(tables.referrals[0]).toMatchObject({
      inviter_id: "zach",
      invitee_id: "new",
      source: "later",
    });
    player("other", "other", 50);
    expect(await referrals.addInviter("new", "other", "later", NOW)).toEqual({
      ok: false,
      refusal: "has-inviter",
    });
    expect(tables.referrals).toHaveLength(1);
  });

  it("refuses an unknown handle, yourself, a late add and a swap", async () => {
    player("zach", "zach", 100);
    player("new", "newbie", 1);
    player("old", "oldtimer", 8);
    expect(await referrals.addInviter("new", "ghost", "later", NOW)).toEqual({
      ok: false,
      refusal: "not-found",
    });
    expect(await referrals.addInviter("new", "newbie", "later", NOW)).toEqual({
      ok: false,
      refusal: "self",
    });
    expect(await referrals.addInviter("old", "zach", "later", NOW)).toEqual({
      ok: false,
      refusal: "too-late",
    });
    /* zach invited new, so new cannot be zach's inviter. */
    tables.referrals.push({
      id: "r1",
      inviter_id: "zach",
      invitee_id: "new",
      rewarded_at: null,
      qualified_at: null,
    });
    tables.players[0].created_at = ago(1);
    expect(await referrals.addInviter("zach", "newbie", "later", NOW)).toEqual({
      ok: false,
      refusal: "invited-them",
    });
    expect(tables.referrals).toHaveLength(1);
  });

  it("names the inviter at sign-up from the account just made", async () => {
    player("zach", "zach", 100);
    tables.players.push({
      id: "new",
      user_id: "user-new",
      handle: "newbie",
      display_name: "New",
      avatar_url: null,
      created_at: ago(0),
    });
    await referrals.inviterAtSignup("user-new", "zach");
    expect(tables.referrals[0]).toMatchObject({
      inviter_id: "zach",
      invitee_id: "new",
      source: "signup",
    });
  });

  it("shows the invite link's viewer why it cannot be added", async () => {
    player("zach", "zach", 100);
    player("new", "newbie", 1);
    expect((await referrals.inviteView("zach", null, NOW)).viewer).toBeNull();
    expect((await referrals.inviteView("zach", "new", NOW)).viewer).toEqual({
      refusal: null,
      alreadyTheirs: false,
    });
    expect((await referrals.inviteView("zach", "zach", NOW)).viewer?.refusal).toBe(
      "self",
    );
    await referrals.addInviter("new", "zach", "later", NOW);
    expect((await referrals.inviteView("zach", "new", NOW)).viewer).toEqual({
      refusal: "has-inviter",
      alreadyTheirs: true,
    });
    expect((await referrals.inviteView("nobody", "new", NOW)).inviter).toBeNull();
  });
});

describe("paying a referral", () => {
  const row = () => tables.referrals[0] as never;
  const invitee = () => tables.players.find((p) => p.id === "new") as never;

  function invited() {
    player("zach", "zach", 100);
    player("new", "newbie", 5);
    tables.referrals.push({
      id: "r1",
      created_at: ago(5),
      inviter_id: "zach",
      invitee_id: "new",
      source: "signup",
      qualified_at: null,
      rewarded_at: null,
    });
  }

  it("does not pay until every rule is met", async () => {
    invited();
    setUpInvitee("new");
    const progress = await referrals.evaluateReferral(row(), invitee(), NOW);
    expect(progress.status).toBe("setting-up");
    expect(progress.left).toBe("Needs a trade or 10 binder cards");
    expect(rpc).not.toHaveBeenCalled();
    expect(tables.ember_ledger).toHaveLength(0);
  });

  it("pays 50 to both, once, with a notice each, however often it is checked", async () => {
    invited();
    setUpInvitee("new");
    tables.binders.push({ id: "b1", player_id: "new" });
    tables.binder_cards.push(
      { binder_id: "b1", quantity: 4 },
      { binder_id: "b1", quantity: 6 },
    );

    const first = await referrals.evaluateReferral(row(), invitee(), NOW);
    expect(first.status).toBe("rewarded");
    expect(rpc).toHaveBeenCalledWith("pay_referral", {
      target_referral: "r1",
      amount: 50,
      monthly_cap: 10,
    });
    expect(
      tables.ember_ledger.map((entry) => [
        entry.player_id,
        entry.ref,
        entry.balance_delta,
        entry.earned_delta,
      ]),
    ).toEqual([
      ["zach", "referral:new:inviter", 50, 0],
      ["new", "referral:new:invitee", 50, 0],
    ]);
    expect(notices).toEqual([{ inviter: "zach", invitee: "new" }]);

    /* Again, and again through the invitee's own check. */
    await referrals.evaluateReferral(row(), invitee(), NOW);
    await referrals.checkOwnReferral("new");
    expect(tables.ember_ledger).toHaveLength(2);
    expect(notices).toHaveLength(1);
  });

  it("does not count a trade with the inviter, or with a guest", async () => {
    invited();
    setUpInvitee("new");
    tables.player_sessions.push(
      { id: "s-new", player_id: "new" },
      { id: "s-zach", player_id: "zach" },
      { id: "s-guest", player_id: null },
    );
    tables.trades.push(
      /* A conversation trade with the inviter. */
      {
        id: "t1",
        requester_player_id: "new",
        holder_player_id: "zach",
        requester_session_id: null,
        holder_session_id: null,
        acknowledged_at: ago(1),
        disputed_at: null,
      },
      /* A room trade with the inviter's session. */
      {
        id: "t2",
        requester_player_id: null,
        holder_player_id: null,
        requester_session_id: "s-zach",
        holder_session_id: "s-new",
        acknowledged_at: ago(1),
        disputed_at: null,
      },
      /* A room trade with a guest. */
      {
        id: "t3",
        requester_player_id: null,
        holder_player_id: null,
        requester_session_id: "s-new",
        holder_session_id: "s-guest",
        acknowledged_at: ago(1),
        disputed_at: null,
      },
    );
    expect(await referrals.tradesWithOthers("new", "zach")).toBe(0);
    expect((await referrals.evaluateReferral(row(), invitee(), NOW)).qualifies).toBe(
      false,
    );

    /* Somebody else, confirmed by them: counts. */
    player("kim", "kim", 60);
    tables.trades.push({
      id: "t4",
      requester_player_id: "kim",
      holder_player_id: "new",
      requester_session_id: null,
      holder_session_id: null,
      acknowledged_at: ago(1),
      disputed_at: null,
    });
    expect(await referrals.tradesWithOthers("new", "zach")).toBe(1);
    /* Unconfirmed or disputed: does not. */
    tables.trades.push(
      {
        id: "t5",
        requester_player_id: "kim",
        holder_player_id: "new",
        acknowledged_at: null,
        disputed_at: null,
      },
      {
        id: "t6",
        requester_player_id: "new",
        holder_player_id: "kim",
        acknowledged_at: ago(1),
        disputed_at: ago(1),
      },
    );
    expect(await referrals.tradesWithOthers("new", "zach")).toBe(1);
    expect((await referrals.evaluateReferral(row(), invitee(), NOW)).status).toBe(
      "rewarded",
    );
  });

  it("holds the 11th of the month, which pays when the month turns", async () => {
    invited();
    setUpInvitee("new");
    tables.trades.push({
      id: "t",
      requester_player_id: "new",
      holder_player_id: "kim",
      acknowledged_at: ago(1),
      disputed_at: null,
    });
    player("kim", "kim", 60);
    for (let index = 0; index < 10; index += 1) {
      tables.ember_ledger.push({
        player_id: "zach",
        ref: `referral:other${index}:inviter`,
        balance_delta: 50,
        created_at: ago(1),
      });
    }
    const held = await referrals.evaluateReferral(row(), invitee(), NOW);
    expect(held.status).toBe("waiting");
    expect(held.left).toBe("Monthly limit reached, counts next month");
    expect((tables.referrals[0] as Row).qualified_at).not.toBeNull();
    expect(
      tables.ember_ledger.filter((entry) =>
        String(entry.ref).startsWith("referral:new"),
      ),
    ).toHaveLength(0);

    /* Next month the ten are last month's. */
    for (const entry of tables.ember_ledger)
      entry.created_at = "2026-11-20T00:00:00.000Z";
    const paid = await referrals.evaluateReferral(row(), invitee(), NOW);
    expect(paid.status).toBe("rewarded");
    expect(
      tables.ember_ledger.filter((entry) =>
        String(entry.ref).startsWith("referral:new"),
      ),
    ).toHaveLength(2);
  });

  it("never pays an expired referral", async () => {
    player("zach", "zach", 100);
    player("new", "newbie", 30);
    tables.referrals.push({
      id: "r1",
      created_at: ago(30),
      inviter_id: "zach",
      invitee_id: "new",
      qualified_at: null,
      rewarded_at: null,
    });
    tables.player_games.push({ player_id: "new", game: "one-piece" });
    tables.player_active_days.push(
      { player_id: "new", day: dayOf(ago(30)) },
      { player_id: "new", day: dayOf(ago(2)) },
      { player_id: "new", day: dayOf(ago(1)) },
    );
    tables.trades.push({
      id: "t",
      requester_player_id: "new",
      holder_player_id: "kim",
      acknowledged_at: ago(1),
      disputed_at: null,
    });
    player("kim", "kim", 60);
    const progress = await referrals.evaluateReferral(row(), invitee(), NOW);
    expect(progress.status).toBe("expired");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("reads the whole page for both sides, paying what is due on the way", async () => {
    invited();
    setUpInvitee("new");
    tables.binders.push({ id: "b1", player_id: "new" });
    tables.binder_cards.push({ binder_id: "b1", quantity: 10 });
    const inviterPage = await referrals.referralsPage("zach", NOW);
    expect(inviterPage?.link).toBe("https://cardflare.gg/i/zach");
    expect(inviterPage?.totals).toEqual({ invited: 1, rewarded: 1, embers: 50 });
    expect(inviterPage?.friends[0]).toMatchObject({
      playerId: "new",
      status: "rewarded",
      left: null,
    });
    expect(inviterPage?.inviter).toBeNull();
    expect(inviterPage?.addInviterDays).toBe(0);

    const inviteePage = await referrals.referralsPage("new", NOW);
    expect(inviteePage?.inviter).toMatchObject({
      playerId: "zach",
      status: "rewarded",
    });
    expect(inviteePage?.totals.embers).toBe(50);
    expect(inviteePage?.addInviterDays).toBe(0);
  });
});

describe("active days and the touch", () => {
  it("files one row a day, however often it is asked", async () => {
    player("new", "newbie", 1);
    expect(await referrals.recordActiveDay("new", NOW)).toBe(true);
    expect(await referrals.recordActiveDay("new", NOW)).toBe(false);
    referrals.resetReferralMemory();
    expect(await referrals.recordActiveDay("new", NOW)).toBe(false);
    expect(tables.player_active_days).toHaveLength(1);
    expect(await referrals.recordActiveDay("new", new Date(NOW.getTime() + DAY))).toBe(
      true,
    );
    expect(tables.player_active_days).toHaveLength(2);
  });

  it("records the day and checks the invitee's referral after the response, at most every few minutes", async () => {
    player("zach", "zach", 100);
    player("new", "newbie", 2);
    tables.referrals.push({
      id: "r1",
      created_at: ago(2),
      inviter_id: "zach",
      invitee_id: "new",
      qualified_at: null,
      rewarded_at: null,
    });
    tables.player_games.push({ player_id: "new", game: "one-piece" });
    tables.player_active_days.push(
      { player_id: "new", day: dayOf(ago(2)) },
      { player_id: "new", day: dayOf(ago(1)) },
    );
    tables.binders.push({ id: "b1", player_id: "new" });
    tables.binder_cards.push({ binder_id: "b1", quantity: 12 });

    referrals.touchReferrals("new");
    referrals.touchReferrals("new");
    expect(later).toHaveLength(1);
    await later[0]();
    /* Today was the third day: paid on the spot. */
    expect(tables.player_active_days).toHaveLength(3);
    expect((tables.referrals[0] as Row).rewarded_at).not.toBeNull();
    expect(notices).toHaveLength(1);
  });

  it("owes the Feed's card after 3 days until it is closed", async () => {
    player("new", "newbie", 5);
    tables.player_active_days.push(
      { player_id: "new", day: "2026-12-01" },
      { player_id: "new", day: "2026-12-02" },
    );
    expect(await referrals.referralPopupFor("new")).toBe(false);
    tables.player_active_days.push({ player_id: "new", day: "2026-12-03" });
    expect(await referrals.referralPopupFor("new")).toBe(true);
    await referrals.markReferralPopupSeen("new");
    expect(await referrals.referralPopupFor("new")).toBe(false);
  });
});
