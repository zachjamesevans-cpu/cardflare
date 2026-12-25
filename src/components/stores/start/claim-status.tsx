import Link from "next/link";
import { ArrowRight, CheckCircle2, Clock, MessageCircleQuestion } from "lucide-react";

import { buttonStyles } from "@/components/ui/button";
import type { AccountClaim } from "@/lib/stores/claims";
import {
  CLAIM_APPROVED_BODY,
  CLAIM_APPROVED_TITLE,
  CLAIM_SENT_BODY,
  CLAIM_SENT_TITLE,
} from "@/lib/stores/store-start-copy";

/**
 * Where a claim stands, said calmly: on /stores/start after sending it,
 * and on the console home until it is decided. Three states a claimant
 * can be in: waiting, asked for more, and "it's yours".
 */
export function ClaimStatus({
  claim,
}: {
  claim: Pick<AccountClaim, "storeId" | "storeName" | "state" | "reviewNote">;
}) {
  if (claim.state === "approved") {
    return (
      <div className="flex flex-col gap-4 rounded-[var(--radius-card)] border border-accent bg-surface p-6">
        <CheckCircle2 className="size-8 text-accent" aria-hidden="true" />
        <div className="flex flex-col gap-1.5">
          <h2 className="text-2xl font-bold tracking-tight text-text-primary">
            {CLAIM_APPROVED_TITLE}
          </h2>
          <p className="font-semibold text-text-primary">{claim.storeName}</p>
          <p className="text-text-secondary">{CLAIM_APPROVED_BODY}</p>
        </div>
        <Link
          href={`/store/setup?as=${claim.storeId}`}
          className={buttonStyles("primary", "lg")}
        >
          Set up your shop
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
    );
  }

  const moreInfo = claim.state === "more-info";
  const Icon = moreInfo ? MessageCircleQuestion : Clock;

  return (
    <div
      role="status"
      className="flex flex-col gap-4 rounded-[var(--radius-card)] border border-border bg-surface p-6"
    >
      <Icon className="size-8 text-accent" aria-hidden="true" />
      <div className="flex flex-col gap-1.5">
        <h2 className="text-2xl font-bold tracking-tight text-text-primary">
          {moreInfo ? "We need a little more" : CLAIM_SENT_TITLE}
        </h2>
        <p className="font-semibold text-text-primary">{claim.storeName}</p>
        <p className="text-text-secondary">
          {moreInfo
            ? "A person at cardflare looked at your claim and has a question before handing the shop over. Reply to our email, or tell us below."
            : CLAIM_SENT_BODY}
        </p>
      </div>
      {moreInfo && claim.reviewNote && (
        <p className="rounded-[var(--radius-control)] border border-border bg-elevated p-3 text-sm text-text-secondary">
          {claim.reviewNote}
        </p>
      )}
      {moreInfo && (
        <Link href="/contact" className={buttonStyles("secondary", "md")}>
          Tell us more
        </Link>
      )}
    </div>
  );
}
