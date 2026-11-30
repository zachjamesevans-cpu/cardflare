import type {
  SupportConversation,
  SupportLine,
  SupportQueue,
  SupportQueueRow,
  SupportState,
  SupportThreadView,
} from "../api";
import { QUEUE_NAME } from "../support-copy";
import { PEOPLE, type DemoPersonKey } from "./demo-people";

/**
 * Demo mode's CardFlare Support (2026-11-29): your own conversation with
 * Support, and support access with a Support and a Suggestions inbox to
 * answer from. All made up, in memory, gone on the next launch.
 */

const now = Date.now();
const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();

interface DemoThread {
  threadId: string;
  queue: SupportQueue;
  who: DemoPersonKey | "you";
  status: "open" | "resolved";
  lines: SupportLine[];
  /** Unread by staff (their lines) or by you (staff lines), per side. */
  unreadForStaff: number;
  unreadForYou: number;
}

let lineSeq = 0;
const line = (
  fromStaff: boolean,
  author: string,
  minutes: number,
  body: string,
  reason: string | null = null,
  context: Record<string, unknown> | null = null,
): SupportLine => {
  lineSeq += 1;
  return {
    id: `demo-support-line-${lineSeq}`,
    createdAt: ago(minutes),
    fromStaff,
    author,
    body,
    reason,
    context,
  };
};

const threads: DemoThread[] = [
  {
    threadId: "demo-support-you",
    queue: "support",
    who: "you",
    status: "open",
    unreadForStaff: 0,
    unreadForYou: 1,
    lines: [
      line(false, "You", 180, "The scanner keeps reading my Zoro as the wrong set.", "bug", {
        platform: "ios",
        device: "iPhone 17",
        app: "1.0.0",
      }),
      line(true, "CardFlare Support", 30, "Thanks for flagging it! Fixed in the next update. Can you send a photo of the card so we can double check?"),
    ],
  },
  {
    threadId: "demo-support-maya",
    queue: "support",
    who: "maya",
    status: "open",
    unreadForStaff: 2,
    unreadForYou: 0,
    lines: [
      line(false, "Maya Chen", 25, "Traded with someone at Dragon's Lair but they never confirmed it.", "trade"),
      line(false, "Maya Chen", 24, "It was the Hancock for my Robin."),
    ],
  },
  {
    threadId: "demo-support-jordan",
    queue: "support",
    who: "jordan",
    status: "open",
    unreadForStaff: 1,
    unreadForYou: 0,
    lines: [line(false, "Jordan B", 70, "Can't change my username, it says it's taken.", "account")],
  },
  {
    threadId: "demo-suggest-kaito",
    queue: "suggestions",
    who: "kaito",
    status: "open",
    unreadForStaff: 1,
    unreadForYou: 0,
    lines: [
      line(false, "Kaito", 40, "Would love a way to sort my PC binder by set.", "suggestion"),
    ],
  },
  {
    threadId: "demo-suggest-priya",
    queue: "suggestions",
    who: "priya",
    status: "open",
    unreadForStaff: 1,
    unreadForYou: 0,
    lines: [
      line(false, "Priya", 95, "Dark mode for the website please!", "suggestion"),
    ],
  },
  {
    threadId: "demo-support-theo",
    queue: "support",
    who: "theo",
    status: "resolved",
    unreadForStaff: 0,
    unreadForYou: 0,
    lines: [
      line(false, "Theo W", 600, "How do I delete a hunt?", "other"),
      line(true, "CardFlare Support · You", 560, "Open the hunt, tap the three dots, then Delete hunt."),
    ],
  },
];

const face = (who: DemoPersonKey | "you") =>
  who === "you"
    ? { playerId: "demo-you", displayName: "You", avatarUrl: null }
    : {
        playerId: PEOPLE[who].playerId,
        displayName: PEOPLE[who].displayName,
        avatarUrl: PEOPLE[who].avatarUrl,
      };

const conversation = (thread: DemoThread, unread: number): SupportConversation => ({
  threadId: thread.threadId,
  queue: thread.queue,
  name: QUEUE_NAME[thread.queue],
  status: thread.status,
  lastMessageAt: thread.lines.at(-1)?.createdAt ?? ago(0),
  lastBody: thread.lines.at(-1)?.body ?? null,
  unread,
});

const mine = () => threads.filter((thread) => thread.who === "you");
const queueOf = (queue: SupportQueue, status: "open" | "resolved") =>
  threads.filter((thread) => thread.who !== "you" && thread.queue === queue && thread.status === status);

export function demoSupportState(): SupportState {
  const sum = (queue: SupportQueue) =>
    queueOf(queue, "open").reduce((total, thread) => total + thread.unreadForStaff, 0);
  return {
    conversations: mine().map((thread) => conversation(thread, thread.unreadForYou)),
    access: true,
    unread: {
      mine: mine().reduce((total, thread) => total + thread.unreadForYou, 0),
      support: sum("support"),
      suggestions: sum("suggestions"),
    },
  };
}

export function demoMyThread(queue: SupportQueue): SupportThreadView | null {
  const thread = mine().find((entry) => entry.queue === queue);
  if (!thread) return null;
  thread.unreadForYou = 0;
  /* A bug report's details are for staff only, as on the server. */
  return {
    conversation: conversation(thread, 0),
    player: null,
    lines: thread.lines.map((entry) => ({ ...entry, context: null })),
  };
}

/** You write in, from Contact us or your conversation. */
export function demoWriteIn(queue: SupportQueue, body: string, reason: string | null): void {
  let thread = mine().find((entry) => entry.queue === queue);
  if (!thread) {
    thread = {
      threadId: `demo-support-you-${queue}`,
      queue,
      who: "you",
      status: "open",
      unreadForStaff: 0,
      unreadForYou: 0,
      lines: [],
    };
    threads.push(thread);
  }
  thread.status = "open";
  thread.lines.push(line(false, "You", 0, body, reason));
}

export function demoInbox(queue: SupportQueue, status: "open" | "resolved"): SupportQueueRow[] {
  return queueOf(queue, status).map((thread) => ({
    ...conversation(thread, thread.unreadForStaff),
    player: face(thread.who),
  }));
}

export function demoStaffThread(threadId: string): SupportThreadView | null {
  const thread = threads.find((entry) => entry.threadId === threadId && entry.who !== "you");
  if (!thread) return null;
  thread.unreadForStaff = 0;
  return {
    conversation: conversation(thread, 0),
    player: face(thread.who),
    lines: thread.lines,
  };
}

export function demoStaffReply(threadId: string, body: string): void {
  const thread = threads.find((entry) => entry.threadId === threadId);
  thread?.lines.push(line(true, `${QUEUE_NAME[thread.queue]} · You`, 0, body));
}

export function demoResolve(threadId: string, resolved: boolean): void {
  const thread = threads.find((entry) => entry.threadId === threadId);
  if (thread) thread.status = resolved ? "resolved" : "open";
}

export function demoIsSupportThread(threadId: string): boolean {
  return threads.some((entry) => entry.threadId === threadId);
}
