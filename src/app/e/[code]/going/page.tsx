import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { GoingPeople } from "@/components/events/going-people";
import { GoingUnlock } from "@/components/events/going-unlock";
import { TabPageShell } from "@/components/players/tab-page-shell";
import { Card } from "@/components/ui/card";
import { buttonStyles } from "@/components/ui/button";
import { getViewer } from "@/lib/auth/session";
import {
  GOING_LOCKED,
  SIGN_IN_TO_SEE_GOING,
  WHOS_GOING,
} from "@/lib/events/going-copy";
import { goingList } from "@/lib/events/going-list";
import { accountIdentity } from "@/lib/players/account-identity";

export const metadata: Metadata = {
  title: WHOS_GOING,
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ code: string }> };

/**
 * Who's going to a night (2026-12-01): everyone, their picture and the
 * binder they're bringing. Signed in only, so names and binders stay off
 * the open web.
 */
export default async function WhosGoingPage({ params }: Props) {
  const { code } = await params;
  const account = await accountIdentity(await getViewer());
  if (!account) {
    return (
      <TabPageShell title={WHOS_GOING}>
        <Card className="flex flex-col gap-3 p-4">
          <p className="text-sm text-text-secondary">{SIGN_IN_TO_SEE_GOING}</p>
          <Link
            href={`/login?next=${encodeURIComponent(`/e/${code}/going`)}`}
            className={buttonStyles("primary", "sm")}
          >
            Sign in
          </Link>
        </Card>
      </TabPageShell>
    );
  }
  const list = await goingList(code, account.playerId);
  if (!list) notFound();
  return (
    <TabPageShell title={WHOS_GOING}>
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight text-text-primary">
          {WHOS_GOING}
        </h1>
        <p className="text-sm text-text-secondary">{list.event.name}</p>
      </div>
      {/* Not going yourself: how many, and nobody named (2026-12-01). */}
      {list.locked ? (
        <Card className="flex flex-col gap-3 p-4">
          <div className="flex flex-col gap-1">
            <p className="text-2xl font-extrabold text-text-primary tabular-nums">
              {list.count} going
            </p>
            <p className="text-sm text-text-secondary">{GOING_LOCKED}</p>
          </div>
          <GoingUnlock eventId={list.event.id} />
        </Card>
      ) : (
        <GoingPeople people={list.people} />
      )}
    </TabPageShell>
  );
}
