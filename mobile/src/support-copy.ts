/**
 * Talking to cardflare: the words and the rules both platforms share
 * (2026-11-29). The founder: "inbox, support, suggestions, with easy ways
 * for people to access any of them ... they click help, then contact us
 * ... suggestions will go to suggestions inbox, everything else to
 * support", and replies to suggestions come from "CardFlare Team".
 *
 * Free of imports so the app carries a word-for-word twin
 * (mobile/src/support-copy.ts).
 */

export type SupportQueue = "support" | "suggestions";

export type SupportReason =
  "suggestion" | "bug" | "trade" | "person" | "account" | "other";

/** The reasons, in the order the Contact us sheet lists them. */
export const SUPPORT_REASONS: readonly {
  id: SupportReason;
  label: string;
  hint: string;
}[] = [
  { id: "suggestion", label: "Suggestion", hint: "An idea to make cardflare better" },
  { id: "bug", label: "Report a bug", hint: "Something broke or looks wrong" },
  { id: "trade", label: "Problem with a trade", hint: "A trade that went wrong" },
  { id: "person", label: "Report a person", hint: "Someone being unsafe or unfair" },
  { id: "account", label: "Account help", hint: "Signing in, your profile, your data" },
  { id: "other", label: "Something else", hint: "Anything that isn't above" },
];

/** Where a reason goes: Suggestions for suggestions, Support for the rest. */
export function queueFor(reason: string): SupportQueue {
  return reason === "suggestion" ? "suggestions" : "support";
}

/** Who the player sees answering, per queue. */
export const QUEUE_NAME: Record<SupportQueue, string> = {
  support: "CardFlare Support",
  suggestions: "CardFlare Team",
};

/** The staff switcher's three tabs, in order. */
export const INBOX_TABS = [
  { id: "inbox", label: "Inbox" },
  { id: "support", label: "Support" },
  { id: "suggestions", label: "Suggestions" },
] as const;

export type InboxTab = (typeof INBOX_TABS)[number]["id"];

export function reasonLabel(reason: string | null | undefined): string | null {
  return SUPPORT_REASONS.find((entry) => entry.id === reason)?.label ?? null;
}

export const CONTACT_US = "Contact us";
export const CONTACT_PROMPT = "What can we help with?";
export const CONTACT_PLACEHOLDER = "Tell us what happened, or what you'd like to see.";
export const RESOLVE = "Resolve";
export const REOPEN = "Reopen";
export const RESOLVED = "Resolved";
export const SUPPORT_ACCESS = "Support access";
export const SUPPORT_ACCESS_HINT =
  "Can read the Support and Suggestions inboxes and reply as cardflare.";

/** A message's ceiling, the server's number. */
export const SUPPORT_MESSAGE_MAX = 2000;
