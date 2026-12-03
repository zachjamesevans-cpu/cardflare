/**
 * Referrals: the rules and every word, on both platforms.
 *
 * The founder approved it (2026-12-08): a player shares
 * cardflare.gg/i/<handle>, a friend signs up with it (or types the
 * @handle at sign-up, or adds it in Settings within 7 days), and once
 * the friend is set up they both get 50 Embers, once.
 *
 * "Set up" is three things, all of them:
 *
 *   1. A real profile: a profile picture and at least one game picked.
 *      Those are the two answers sign-up asks for that a throwaway
 *      account skips (the handle is always there, so it proves nothing).
 *   2. Something done: a confirmed trade with an account other than the
 *      inviter, or 10 cards in their binders.
 *   3. Coming back: cardflare opened on 3 different days within the
 *      first 14 days of the account. Miss that window and the referral
 *      expires for good.
 *
 * An inviter is paid for at most 10 referrals per calendar month (UTC).
 * A friend who qualifies past that stays in the list as "counts next
 * month" and both are paid on the first check in a later month.
 *
 * Free of imports, so the app carries a byte-for-byte twin
 * (mobile/src/referral-rules.ts) and tests/unit/referrals.test.ts holds
 * the two together.
 */

/** What each side gets, once. */
export const REFERRAL_EMBERS = 50;
/** An inviter can be added up to this many days after the account was made. */
export const ADD_INVITER_DAYS = 7;
/** The days, from sign-up, in which the friend has to come back. */
export const ACTIVE_WINDOW_DAYS = 14;
/** How many different days they have to open cardflare in that window. */
export const ACTIVE_DAYS_NEEDED = 3;
/** Cards in binders that count instead of a trade. */
export const BINDER_CARDS_NEEDED = 10;
/** Paid referrals per inviter per calendar month. */
export const MONTHLY_REFERRAL_CAP = 10;
/** Different days active before the Feed offers the invite card. */
export const POPUP_ACTIVE_DAYS = 3;

export const APP_STORE_URL = "https://apps.apple.com/app/id6801574406";
const INVITE_ORIGIN = "https://cardflare.gg";
/** The cookie that carries an invite from /i/<handle> through web sign-up. */
export const INVITE_COOKIE = "cf_invite";

const DAY_MS = 24 * 60 * 60 * 1000;
/* The handle's shape, the same as players_handle_shape. */
const HANDLE_SHAPE = /^[a-z0-9_]{3,20}$/;

/* --- Links and handles -------------------------------------------- */

/** "@Zach_B " -> "zach_b", or null when it cannot be a handle. */
export function inviteHandle(input: string | null | undefined): string | null {
  if (typeof input !== "string") return null;
  const handle = input.trim().replace(/^@+/, "").toLowerCase();
  return HANDLE_SHAPE.test(handle) ? handle : null;
}

/** The link a player shares. */
export function inviteLink(handle: string): string {
  return `${INVITE_ORIGIN}/i/${handle}`;
}

/** The same link, as it is shown. */
export function inviteLinkLabel(handle: string): string {
  return `cardflare.gg/i/${handle}`;
}

/** The website's sign-up, carrying the inviter (it sets the cookie). */
export function inviteSignupPath(handle: string): string {
  return `/i/${handle}/join`;
}

/**
 * The inviter's handle out of a link that opened the app:
 * https://cardflare.gg/i/<handle>, the www spelling, or
 * cardflare://i/<handle>. Anything else is null.
 */
export function handleFromInviteUrl(url: string | null | undefined): string | null {
  if (typeof url !== "string") return null;
  const match =
    /^(?:https?:\/\/(?:www\.)?cardflare\.gg|cardflare:\/)\/i\/([^/?#]+)\/?(?:[?#].*)?$/i.exec(
      url.trim(),
    );
  if (!match) return null;
  try {
    return inviteHandle(decodeURIComponent(match[1]));
  } catch {
    return null;
  }
}

/* --- Adding an inviter ------------------------------------------- */

export type InviterRefusal =
  "not-found" | "self" | "has-inviter" | "invited-them" | "too-late";

/** Whole days since an account was made. */
export function accountAgeDays(createdAt: string, now: Date = new Date()): number {
  return Math.floor((now.getTime() - new Date(createdAt).getTime()) / DAY_MS);
}

/** Days left to add an inviter (0 once the window has closed). */
export function daysLeftToAddInviter(
  createdAt: string,
  now: Date = new Date(),
): number {
  const left =
    (new Date(createdAt).getTime() + ADD_INVITER_DAYS * DAY_MS - now.getTime()) /
    DAY_MS;
  return left <= 0 ? 0 : Math.ceil(left);
}

/**
 * Whether this inviter may be added for this player, or why not.
 * Checked on the server every time; the screens ask only to explain.
 */
export function inviterRefusal(input: {
  inviteeId: string;
  inviteeCreatedAt: string;
  /** The inviter the handle found, or null for nobody. */
  inviterId: string | null;
  /** The invitee already has an inviter. */
  hasInviter: boolean;
  /** The would-be inviter was invited by this player: no swapping. */
  invitedThem: boolean;
  now?: Date;
}): InviterRefusal | null {
  if (!input.inviterId) return "not-found";
  if (input.inviterId === input.inviteeId) return "self";
  if (input.hasInviter) return "has-inviter";
  if (input.invitedThem) return "invited-them";
  if (daysLeftToAddInviter(input.inviteeCreatedAt, input.now) === 0) return "too-late";
  return null;
}

/** Each refusal, said plainly. */
export function inviterRefusalLine(refusal: InviterRefusal, handle?: string): string {
  switch (refusal) {
    case "not-found":
      return handle
        ? `Nobody on cardflare is @${handle}. Check the handle, or leave it empty.`
        : "Nobody on cardflare has that handle. Check it and try again.";
    case "self":
      return "That's you. Invites are for your friends.";
    case "has-inviter":
      return "You already have an inviter. Each player can only have one.";
    case "invited-them":
      return "You invited them, so they can't be your inviter.";
    case "too-late":
      return `An inviter can only be added in your first ${ADD_INVITER_DAYS} days.`;
  }
}

/* --- Progress ----------------------------------------------------- */

/** What the server knows about one invitee, for the rules below. */
export interface ReferralFacts {
  /** When the invitee's account was made. */
  inviteeCreatedAt: string;
  hasPicture: boolean;
  games: number;
  /** Confirmed trades with an account that is not the inviter. */
  tradesWithOthers: number;
  binderCards: number;
  /** Days the invitee used cardflare, "YYYY-MM-DD" (UTC). */
  activeDays: string[];
  qualifiedAt: string | null;
  rewardedAt: string | null;
}

export type ReferralStatus =
  "joined" | "setting-up" | "waiting" | "rewarded" | "expired";

export interface ReferralProgress {
  status: ReferralStatus;
  /** A picture and a game. */
  profileDone: boolean;
  /** A trade with someone else, or 10 binder cards. */
  activityDone: boolean;
  /** Different days inside the window, up to ACTIVE_DAYS_NEEDED. */
  days: number;
  /** Every rule is met (whether or not it has been paid yet). */
  qualifies: boolean;
  /** What is left, in one line; null when nothing is. */
  left: string | null;
}

/** "2026-12-08" for a moment, in UTC: the day an active-day row is filed under. */
export function utcDay(at: Date = new Date()): string {
  return at.toISOString().slice(0, 10);
}

/** Different active days in the first ACTIVE_WINDOW_DAYS days of the account. */
export function activeDaysInWindow(createdAt: string, days: string[]): number {
  const start = Date.parse(utcDay(new Date(createdAt)));
  const seen = new Set<string>();
  for (const day of days) {
    const at = Date.parse(day);
    if (Number.isNaN(at)) continue;
    const index = Math.round((at - start) / DAY_MS);
    if (index >= 0 && index < ACTIVE_WINDOW_DAYS) seen.add(day);
  }
  return seen.size;
}

/** The window for coming back has closed. */
export function activeWindowClosed(createdAt: string, now: Date = new Date()): boolean {
  const start = Date.parse(utcDay(new Date(createdAt)));
  return now.getTime() >= start + ACTIVE_WINDOW_DAYS * DAY_MS;
}

/** Where one referral stands, from the facts. */
export function referralProgress(
  facts: ReferralFacts,
  now: Date = new Date(),
): ReferralProgress {
  const profileDone = facts.hasPicture && facts.games > 0;
  const activityDone =
    facts.tradesWithOthers > 0 || facts.binderCards >= BINDER_CARDS_NEEDED;
  const counted = activeDaysInWindow(facts.inviteeCreatedAt, facts.activeDays);
  const days = Math.min(counted, ACTIVE_DAYS_NEEDED);
  const daysDone = days >= ACTIVE_DAYS_NEEDED;
  const qualifies =
    Boolean(facts.qualifiedAt) || (profileDone && activityDone && daysDone);

  const parts: string[] = [];
  if (!profileDone) {
    parts.push(
      !facts.hasPicture && facts.games === 0
        ? "Needs a profile picture and a game"
        : !facts.hasPicture
          ? "Needs a profile picture"
          : "Needs to pick a game",
    );
  }
  if (!activityDone) parts.push(`Needs a trade or ${BINDER_CARDS_NEEDED} binder cards`);
  if (!daysDone) parts.push(`${days} of ${ACTIVE_DAYS_NEEDED} days`);

  const base = { profileDone, activityDone, days, qualifies };
  if (facts.rewardedAt) return { ...base, status: "rewarded", left: null };
  if (qualifies) return { ...base, status: "waiting", left: WAITING_LINE };
  if (!daysDone && activeWindowClosed(facts.inviteeCreatedAt, now)) {
    return { ...base, status: "expired", left: EXPIRED_LINE };
  }
  const started = profileDone || activityDone || counted > 1;
  return {
    ...base,
    status: started ? "setting-up" : "joined",
    left: parts.join(" · "),
  };
}

/* --- What the server sends both platforms ------------------------- */

export interface ReferralPerson {
  playerId: string;
  displayName: string;
  handle: string;
  /** A picture (a site path on the website, absolute in the app), or null. */
  avatarUrl: string | null;
}

export interface ReferralFriend extends ReferralPerson {
  joinedAt: string;
  status: ReferralStatus;
  left: string | null;
}

/** Settings -> Referrals, the same on the website and in the app. */
export interface ReferralsPage {
  handle: string;
  link: string;
  totals: { invited: number; rewarded: number; embers: number };
  friends: ReferralFriend[];
  /** Who invited this player, and how their own side stands. */
  inviter: (ReferralPerson & { status: ReferralStatus; left: string | null }) | null;
  /** Days left to add an inviter; 0 when they cannot (or already have one). */
  addInviterDays: number;
}

/** What an invite link shows: who invited you, and whether they can be added. */
export interface InviteView {
  /** Who shared the link, or null for a handle nobody has. */
  inviter: ReferralPerson | null;
  /** For a signed-in viewer: may they add this inviter, and if not why. */
  viewer: { refusal: InviterRefusal | null; alreadyTheirs: boolean } | null;
}

/* --- Words -------------------------------------------------------- */

export const REWARD_LINE = `You'll both get ${REFERRAL_EMBERS} Embers once you're set up.`;
export const WAITING_LINE = "Monthly limit reached, counts next month";
export const EXPIRED_LINE = `Did not open cardflare on ${ACTIVE_DAYS_NEEDED} different days in the first ${ACTIVE_WINDOW_DAYS} days.`;
/* The same wait, said to the invitee about their inviter. */
export const INVITEE_WAITING_LINE =
  "Your inviter reached this month's limit. It pays next month.";

/** The chip on each friend in the list. */
export const STATUS_CHIPS: Record<ReferralStatus, string> = {
  joined: "Joined",
  "setting-up": "Getting set up",
  waiting: "Counts next month",
  rewarded: `Rewarded +${REFERRAL_EMBERS}`,
  expired: "Expired",
};

/* The invite page and the app's invite card. */
export const inviteTitle = (name: string) => `${name} invited you to cardflare`;
export const inviteCardTitle = (name: string) => `${name} invited you`;
export const inviteEnterLine = (handle: string) => `When you sign up, enter @${handle}`;
export const INVITE_APP_STORE = "Download on the App Store";
export const INVITE_WEB_SIGNUP = "Sign up on the web";
export const INVITE_CREATE = "Create account";
export const INVITE_GENERIC_TITLE = "Find your cards. Trade in person.";
export const INVITE_GENERIC_BODY =
  "cardflare finds the players near you who have the cards you need, so you can meet and trade in person.";
export const inviteAddButton = (name: string) => `Add ${name} as my inviter`;
export const inviteAddedLine = (name: string) =>
  `${name} is now your inviter. You'll both get ${REFERRAL_EMBERS} Embers once you're set up.`;
export const INVITE_ALREADY_THEIRS = "They're already your inviter.";
export const INVITE_DESCRIPTION = `Join cardflare and you'll both get ${REFERRAL_EMBERS} Embers once you're set up.`;

/* Sign-up's optional field. */
export const SIGNUP_INVITE_LABEL = "Invited by a friend?";
export const SIGNUP_INVITE_HINT = "Their @handle. Optional.";
export const SIGNUP_INVITE_PLACEHOLDER = "their_handle";

/* Settings -> Referrals. */
export const REFERRALS_TITLE = "Referrals";
export const REFERRALS_LEAD = `Invite a friend. You both get ${REFERRAL_EMBERS} Embers once they're set up.`;
export const REFERRALS_LINK_HEADING = "Your invite link";
export const REFERRALS_SHARE = "Share";
export const REFERRALS_COPY = "Copy link";
export const REFERRALS_COPIED = "Copied";
export const REFERRALS_HOW_HEADING = "How it works";
export const REFERRALS_RULES: string[] = [
  "Your friend signs up with your link, or enters your @handle when they sign up.",
  "They add a profile picture and pick a game.",
  `They make a trade with someone other than you, or put ${BINDER_CARDS_NEEDED} cards in their binders.`,
  `They open cardflare on ${ACTIVE_DAYS_NEEDED} different days in their first ${ACTIVE_WINDOW_DAYS}.`,
  `Then you both get ${REFERRAL_EMBERS} Embers. Up to ${MONTHLY_REFERRAL_CAP} friends a month.`,
];
export const REFERRALS_TOTALS = {
  invited: "Invited",
  rewarded: "Rewarded",
  embers: "Embers earned",
};
export const REFERRALS_LIST_HEADING = "Your friends";
export const REFERRALS_EMPTY =
  "Nobody yet. Share your link and your friends show up here.";
export const inviterHeading = (name: string) => `Invited by ${name}`;
export const INVITER_REWARDED = `You both got ${REFERRAL_EMBERS} Embers.`;
/** The "Invited by" card's lines: where the player's own side stands. */
export function ownReferralLines(
  status: ReferralStatus,
  left: string | null,
): string[] {
  if (status === "rewarded") return [INVITER_REWARDED];
  if (status === "waiting") return [INVITEE_WAITING_LINE];
  if (status === "expired") return [EXPIRED_LINE];
  return left ? [REWARD_LINE, left] : [REWARD_LINE];
}
export const ADD_INVITER_TITLE = "Were you invited?";
export const ADD_INVITER_LINE = "Add your friend's @handle";
export const addInviterDaysLine = (days: number) =>
  days === 1
    ? "You can add one for 1 more day."
    : `You can add one for ${days} more days.`;
export const ADD_INVITER_BUTTON = "Add inviter";

/** "Joined Dec 8", the same on both platforms (no locale formatting). */
export function joinedLabel(iso: string): string {
  const MONTHS = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "Joined";
  return `Joined ${MONTHS[at.getUTCMonth()]} ${at.getUTCDate()}`;
}

/** What the share sheet sends. */
export function inviteShareMessage(handle: string): string {
  return `Join me on cardflare. We'll both get ${REFERRAL_EMBERS} Embers once you're set up. ${inviteLink(handle)}`;
}

/* The Feed's card, once. */
export const POPUP_TITLE = "Know other collectors?";
export const POPUP_BODY = `Invite a friend. You both get ${REFERRAL_EMBERS} Embers once they're set up.`;
export const POPUP_GO = "Invite friends";
export const POPUP_LATER = "Not now";

/** The Feed's card is owed: active on enough days, and never closed. */
export function referralPopupOwed(input: {
  activeDays: number;
  seenAt: string | null | undefined;
}): boolean {
  return input.activeDays >= POPUP_ACTIVE_DAYS && !input.seenAt;
}

/* The notice both players get when it pays. */
export const rewardNoticeTitle = (name: string) =>
  `You and ${name} each got ${REFERRAL_EMBERS} Embers`;
export const REWARD_NOTICE_BODY = "Thanks for bringing a friend to cardflare.";
export const REWARD_NOTICE_BODY_INVITEE = "Thanks for joining cardflare.";

/** Where Settings -> Referrals lives on the website (and a notice's link). */
export const REFERRALS_PATH = "/profile/settings/referrals";

/** The two ledger refs, unique, so a payout can never land twice. */
export function referralRef(inviteeId: string, side: "inviter" | "invitee"): string {
  return `referral:${inviteeId}:${side}`;
}
