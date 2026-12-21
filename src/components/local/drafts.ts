/**
 * What was typed in a conversation and not sent, kept until the page is
 * closed, so leaving a chat never loses it. And the words a chat opens
 * with when a trade's "Message" starts one: those are only ever a start,
 * so once left untouched they are not kept as typed.
 */
const typed = new Map<string, string>();
const starters = new Map<string, string>();

export function draftFor(threadId: string): string {
  return typed.get(threadId) ?? starters.get(threadId) ?? "";
}

export function keepDraft(threadId: string, text: string): void {
  if (text.trim() && text !== starters.get(threadId)) typed.set(threadId, text);
  else typed.delete(threadId);
  /* Emptied or sent: the opening words are done with. */
  if (!text.trim()) starters.delete(threadId);
}

export function startDraft(threadId: string, text: string): void {
  starters.set(threadId, text);
}
