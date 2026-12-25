import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";

import { TabPageShell } from "@/components/players/tab-page-shell";
import { StoreChat } from "@/components/stores/store-chat";
import { StoreLogo } from "@/components/stores/store-logo";
import { VerifiedMark } from "@/components/stores/verified-mark";
import { getViewer } from "@/lib/auth/session";
import { accountIdentity } from "@/lib/players/account-identity";
import { messageableStore, playerStoreThread } from "@/lib/stores/inbox";
import { sendToStoreAction } from "@/lib/stores/inbox-actions";
import {
  MESSAGE,
  messagePlaceholder,
  STORE_CHAT_EMPTY,
  storeChatEmptyHint,
} from "@/lib/stores/store-inbox-copy";

export const metadata: Metadata = {
  title: MESSAGE,
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

/**
 * A player's conversation with one store (the store inbox, 2026-12-25),
 * opened from Message on the store's page. The store answers from its
 * console, as the store. Only a claimed store takes messages; anything
 * else goes back to the store's page.
 */
export default async function StoreMessagePage({
  params,
}: {
  params: Promise<{ storeId: string }>;
}) {
  const { storeId } = await params;
  const account = await accountIdentity(await getViewer());
  if (!account) {
    redirect(`/login?next=${encodeURIComponent(`/s/${storeId}/message`)}`);
  }
  const target = await messageableStore(storeId);
  if (!target) notFound();
  const { store, canWrite } = target;
  if (!canWrite) redirect(`/s/${store.storeId}`);

  const lines = await playerStoreThread(account.playerId, store.storeId);

  return (
    <TabPageShell title={store.name}>
      <div className="flex flex-col gap-5 px-2 sm:px-0">
        {/* Who you are talking to, by face: back to the store's page. */}
        <Link
          href={`/s/${store.storeId}`}
          className="flex items-center gap-2 self-start rounded-[var(--radius-control)] hover:text-accent"
        >
          <ChevronLeft className="size-5 text-text-muted" aria-hidden="true" />
          <StoreLogo logoUrl={store.logoUrl} className="size-9" />
          <h1 className="flex items-center gap-1.5 text-xl font-bold text-text-primary">
            {store.name}
            {store.verified && <VerifiedMark className="size-4" />}
          </h1>
        </Link>

        <StoreChat
          lines={lines}
          side="player"
          send={sendToStoreAction.bind(null, store.storeId)}
          placeholder={messagePlaceholder(store.name)}
          otherFace={<StoreLogo logoUrl={store.logoUrl} className="size-8" />}
          empty={
            <div className="flex flex-col items-center gap-1 py-10 text-center">
              <StoreLogo logoUrl={store.logoUrl} className="mb-2 size-16" />
              <p className="font-semibold text-text-primary">{STORE_CHAT_EMPTY}</p>
              <p className="text-sm text-text-secondary">
                {storeChatEmptyHint(store.name)}
              </p>
            </div>
          }
        />
      </div>
    </TabPageShell>
  );
}
