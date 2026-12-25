import type { StoreChat, StoreChatLine, StoreConversation } from "../api";
import { DEMO_STORE } from "./demo-events";
import { DRAGONS_LAIR_LOGO } from "./demo-store-logo";

/**
 * Messaging Dragon's Lair in demo mode (the store inbox, 2026-12-25).
 * In memory and on this phone only: it starts empty, and the store
 * answers your first message once, so the whole conversation can be
 * walked through without a server. Never seen outside demo mode.
 */
const lines: StoreChatLine[] = [];
let seq = 0;
let unread = 0;

const STORE_REPLY =
  "Thanks for the message! We're at the counter till close. Swing by and ask for Sam.";

const line = (fromStore: boolean, body: string): StoreChatLine => {
  seq += 1;
  return { id: `demo-store-line-${seq}`, createdAt: new Date().toISOString(), fromStore, body };
};

export const demoIsChatStore = (storeId: string) => storeId === DEMO_STORE.storeId;

export function demoStoreChat(): StoreChat {
  unread = 0;
  return {
    store: {
      storeId: DEMO_STORE.storeId,
      name: DEMO_STORE.storeName,
      logoUrl: DRAGONS_LAIR_LOGO,
      verified: true,
    },
    canWrite: true,
    lines: [...lines],
  };
}

export function demoSendStoreMessage(body: string): { ok: true; line: StoreChatLine } {
  const mine = line(false, body.trim().slice(0, 2000));
  lines.push(mine);
  /* The store answers the first message, once. */
  if (!lines.some((entry) => entry.fromStore)) {
    lines.push(line(true, STORE_REPLY));
    unread += 1;
  }
  return { ok: true, line: mine };
}

export function demoStoreConversations(): StoreConversation[] {
  if (lines.length === 0) return [];
  const last = lines[lines.length - 1];
  return [
    {
      storeId: DEMO_STORE.storeId,
      storeName: DEMO_STORE.storeName,
      logoUrl: DRAGONS_LAIR_LOGO,
      verified: true,
      lastBody: last.body,
      lastMessageAt: last.createdAt,
      unread,
    },
  ];
}
