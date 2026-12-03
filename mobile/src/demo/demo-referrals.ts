import {
  REFERRAL_EMBERS,
  daysLeftToAddInviter,
  inviteHandle,
  inviteLink,
  inviterRefusalLine,
  referralProgress,
  utcDay,
  type InviteView,
  type ReferralFacts,
  type ReferralFriend,
  type ReferralPerson,
  type ReferralsPage,
} from "../referral-rules";
import { PEOPLE, type DemoPerson } from "./demo-people";

/**
 * Referrals in demo mode (referral-rules.ts): five made-up friends you
 * invited, one at every stage, so Settings -> Referrals, an invite link
 * and the Feed's invite card can all be shown off without a real
 * account behind them. Every status and every "what's left" line is
 * worked out by the real rules from made-up facts, never typed in, so
 * the demo cannot say something the app would not.
 *
 * Nothing here leaves the phone: adding an inviter changes this memory
 * and nothing else.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS).toISOString();
/** The first `count` days of an account made `ago` days ago. */
const firstDays = (ago: number, count: number) =>
  Array.from({ length: count }, (_, index) => utcDay(new Date(Date.now() - (ago - index) * DAY_MS)));

interface DemoReferral {
  who: DemoPerson;
  joinedDaysAgo: number;
  facts: Omit<ReferralFacts, "inviteeCreatedAt">;
}

/* One friend at each stage, newest first. */
const FRIENDS: DemoReferral[] = [
  {
    /* Joined yesterday: nothing done yet. */
    who: PEOPLE.zoe,
    joinedDaysAgo: 1,
    facts: {
      hasPicture: false,
      games: 0,
      tradesWithOthers: 0,
      binderCards: 0,
      activeDays: firstDays(1, 1),
      qualifiedAt: null,
      rewardedAt: null,
    },
  },
  {
    /* Set up and filling a binder, one more day to go. */
    who: PEOPLE.sam,
    joinedDaysAgo: 4,
    facts: {
      hasPicture: true,
      games: 2,
      tradesWithOthers: 0,
      binderCards: 6,
      activeDays: firstDays(4, 2),
      qualifiedAt: null,
      rewardedAt: null,
    },
  },
  {
    who: PEOPLE.priya,
    joinedDaysAgo: 9,
    facts: {
      hasPicture: true,
      games: 1,
      tradesWithOthers: 1,
      binderCards: 24,
      activeDays: firstDays(9, 5),
      qualifiedAt: daysAgo(6),
      rewardedAt: daysAgo(6),
    },
  },
  {
    who: PEOPLE.leo,
    joinedDaysAgo: 16,
    facts: {
      hasPicture: true,
      games: 3,
      tradesWithOthers: 2,
      binderCards: 40,
      activeDays: firstDays(16, 7),
      qualifiedAt: daysAgo(12),
      rewardedAt: daysAgo(12),
    },
  },
  {
    /* Signed up and never came back. */
    who: PEOPLE.theo,
    joinedDaysAgo: 21,
    facts: {
      hasPicture: true,
      games: 1,
      tradesWithOthers: 0,
      binderCards: 3,
      activeDays: firstDays(21, 1),
      qualifiedAt: null,
      rewardedAt: null,
    },
  },
];

/* Who invited you, once added in demo mode; null until then. */
let inviter: DemoPerson | null = null;
/* The Feed's invite card, closed this demo session. */
let popupSeen = false;

const face = (who: DemoPerson): ReferralPerson => ({
  playerId: who.playerId,
  displayName: who.displayName,
  handle: who.handle,
  avatarUrl: who.avatarUrl,
});

/** Settings -> Referrals, for the account behind demo mode. */
export function demoReferrals(handle: string): ReferralsPage {
  const friends: ReferralFriend[] = FRIENDS.map(({ who, joinedDaysAgo, facts }) => {
    const progress = referralProgress({ ...facts, inviteeCreatedAt: daysAgo(joinedDaysAgo) });
    return {
      ...face(who),
      joinedAt: daysAgo(joinedDaysAgo),
      status: progress.status,
      left: progress.left,
    };
  });
  const rewarded = friends.filter((friend) => friend.status === "rewarded").length;
  /* You, three days in: a picture, a game and a binder, two days so far. */
  const yours = inviter
    ? referralProgress({
        inviteeCreatedAt: daysAgo(3),
        hasPicture: true,
        games: 1,
        tradesWithOthers: 0,
        binderCards: 12,
        activeDays: firstDays(3, 2),
        qualifiedAt: null,
        rewardedAt: null,
      })
    : null;
  return {
    handle,
    link: inviteLink(handle),
    totals: { invited: friends.length, rewarded, embers: rewarded * REFERRAL_EMBERS },
    friends,
    inviter: inviter && yours ? { ...face(inviter), status: yours.status, left: yours.left } : null,
    addInviterDays: inviter ? 0 : daysLeftToAddInviter(daysAgo(3)),
  };
}

function personByHandle(input: string): DemoPerson | null {
  const handle = inviteHandle(input);
  return Object.values(PEOPLE).find((who) => who.handle === handle) ?? null;
}

/** "Add <name> as my inviter", in demo mode. */
export function demoAddInviter(input: string) {
  const who = personByHandle(input);
  if (!who) {
    return {
      ok: false as const,
      refusal: "not-found" as const,
      message: inviterRefusalLine("not-found", inviteHandle(input) ?? undefined),
    };
  }
  if (inviter) {
    return {
      ok: false as const,
      refusal: "has-inviter" as const,
      message: inviterRefusalLine("has-inviter"),
    };
  }
  inviter = who;
  return { ok: true as const, inviter: face(who) };
}

/** What an invite link shows in demo mode: anyone in the made-up crowd. */
export function demoInvite(input: string): InviteView {
  const who = personByHandle(input);
  if (!who) return { inviter: null, viewer: null };
  return {
    inviter: face(who),
    viewer: {
      refusal: inviter && inviter.playerId !== who.playerId ? "has-inviter" : null,
      alreadyTheirs: inviter?.playerId === who.playerId,
    },
  };
}

/** The Feed's invite card: owed until closed this demo session. */
export const demoReferralPopupOwed = () => !popupSeen;
export const demoReferralPopupSeen = () => {
  popupSeen = true;
};
/** The shot list's "show it again". */
export const demoReferralPopupAgain = () => {
  popupSeen = false;
};
