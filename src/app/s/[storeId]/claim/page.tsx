import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { publicStore } from "@/lib/stores/public-profile";
import { startPathFor } from "@/lib/stores/store-start-schema";

export const metadata: Metadata = {
  title: "Claim this store",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/**
 * The old claim page, kept as an address (2026-12-25, the store signup
 * pass): every link to it lands on the one door for shop owners,
 * /stores/start, opened on this shop. A claim belongs to an account
 * now, so the anonymous form that lived here is gone from the website
 * (an older app build's anonymous claims still reach the queue through
 * the API, and approving one invites the address it gave).
 *
 * A CLAIMED STORE 404s HERE, and so does a draft: an unpublished listing
 * is not public, and it must not become reachable through its own claim
 * page.
 */
export default async function ClaimStorePage({
  params,
}: {
  params: Promise<{ storeId: string }>;
}) {
  const { storeId } = await params;
  const store = await publicStore(storeId);

  if (!store || !store.unclaimed) notFound();

  redirect(startPathFor({ claim: store.storeId }));
}
