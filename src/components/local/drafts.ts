/**
 * What was typed in a conversation and not sent, kept until the page is
 * closed, so leaving a chat never loses it. And the words a chat opens
 * with when a trade's "Message" starts one: those are only ever a start,
 * so once left untouched they are not kept as typed.
 */
import type { CardMention } from "@/lib/cards/card-mentions";

const typed = new Map<string, string>();
const starters = new Map<string, string>();
/* The cards a starter names as @ mentions (Nearby matches' first line):
   sent with the message, and dropped by the server for any whose words
   were edited away (cleanMentions). */
const starterMentions = new Map<string, CardMention[]>();

export function draftFor(threadId: string): string {
  return typed.get(threadId) ?? starters.get(threadId) ?? "";
}

export function keepDraft(threadId: string, text: string): void {
  if (text.trim() && text !== starters.get(threadId)) typed.set(threadId, text);
  else typed.delete(threadId);
  /* Emptied or sent: the opening words are done with. */
  if (!text.trim()) {
    starters.delete(threadId);
    starterMentions.delete(threadId);
  }
}

export function startDraft(
  threadId: string,
  text: string,
  mentions: CardMention[] = [],
): void {
  starters.set(threadId, text);
  if (mentions.length > 0) starterMentions.set(threadId, mentions);
  else starterMentions.delete(threadId);
}

/** The @ cards the conversation's starter named, for the send. */
export function draftMentionsFor(threadId: string): CardMention[] {
  return starterMentions.get(threadId) ?? [];
}
