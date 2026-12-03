import { Gift, Link2, ListChecks, UserPlus, Users } from "lucide-react";

import { PlayerAvatar } from "@/components/players/player-avatar";
import {
  AddInviterForm,
  InviteShareButtons,
} from "@/components/players/referral-controls";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import {
  ADD_INVITER_LINE,
  ADD_INVITER_TITLE,
  REFERRALS_EMPTY,
  REFERRALS_HOW_HEADING,
  REFERRALS_LEAD,
  REFERRALS_LINK_HEADING,
  REFERRALS_LIST_HEADING,
  REFERRALS_RULES,
  REFERRALS_TOTALS,
  STATUS_CHIPS,
  addInviterDaysLine,
  inviteLinkLabel,
  inviterHeading,
  joinedLabel,
  ownReferralLines,
  type ReferralStatus,
} from "@/lib/players/referral-rules";
import { referralsPage } from "@/lib/players/referrals";

/**
 * Settings -> Referrals on the website: your link, how it works, your
 * totals, the friends you invited, and who invited you (or the box to
 * add them while you still can). The app's section is the same cards in
 * the same order with the same words (mobile/src/referrals.tsx).
 */

const CHIP_TONE: Record<ReferralStatus, string> = {
  joined: "border-border bg-elevated text-text-secondary",
  "setting-up": "border-border bg-elevated text-text-secondary",
  waiting: "border-warning/40 bg-warning/10 text-warning",
  rewarded: "border-accent/40 bg-accent/10 text-accent",
  expired: "border-border bg-elevated text-text-muted",
};

function StatusChip({ status }: { status: ReferralStatus }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold",
        CHIP_TONE[status],
      )}
    >
      {STATUS_CHIPS[status]}
    </span>
  );
}

export async function ReferralsPanel({ playerId }: { playerId: string }) {
  const page = await referralsPage(playerId);

  if (!page) {
    return (
      <Card>
        <p className="text-sm text-text-secondary">
          Referrals can&rsquo;t be loaded right now. Try again in a moment.
        </p>
      </Card>
    );
  }

  const heading = (Icon: typeof Gift, text: string) => (
    <div className="flex items-start gap-3">
      <Icon className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden="true" />
      <p className="font-semibold text-text-primary">{text}</p>
    </div>
  );

  return (
    <>
      <Card className="flex flex-col gap-4">
        {heading(Link2, REFERRALS_LINK_HEADING)}
        <p className="text-sm text-text-secondary">{REFERRALS_LEAD}</p>
        <p className="rounded-[var(--radius-control)] border border-border bg-elevated px-3 py-2 font-mono text-sm break-all text-text-primary select-all">
          {inviteLinkLabel(page.handle)}
        </p>
        <InviteShareButtons link={page.link} handle={page.handle} />
      </Card>

      <Card className="flex flex-col gap-3">
        {heading(ListChecks, REFERRALS_HOW_HEADING)}
        <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm text-text-secondary">
          {REFERRALS_RULES.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ol>
      </Card>

      <Card className="grid grid-cols-3 gap-3 text-center">
        {(
          [
            [REFERRALS_TOTALS.invited, page.totals.invited],
            [REFERRALS_TOTALS.rewarded, page.totals.rewarded],
            [REFERRALS_TOTALS.embers, page.totals.embers],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="flex flex-col gap-1">
            <span className="text-2xl font-bold text-text-primary tabular-nums">
              {value.toLocaleString()}
            </span>
            <span className="text-xs text-text-muted">{label}</span>
          </div>
        ))}
      </Card>

      <Card className="flex flex-col gap-4">
        {heading(Users, REFERRALS_LIST_HEADING)}
        {page.friends.length === 0 ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-text-secondary">{REFERRALS_EMPTY}</p>
            <InviteShareButtons link={page.link} handle={page.handle} />
          </div>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {page.friends.map((friend) => (
              <li key={friend.playerId} className="flex items-start gap-3 py-3">
                <PlayerAvatar
                  displayName={friend.displayName}
                  seed={friend.playerId}
                  avatarUrl={friend.avatarUrl}
                />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-semibold text-text-primary">
                      {friend.displayName}
                    </span>
                    <StatusChip status={friend.status} />
                  </div>
                  <span className="text-xs text-text-muted">
                    {joinedLabel(friend.joinedAt)}
                  </span>
                  {friend.left && (
                    <span className="text-sm text-text-secondary">{friend.left}</span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {page.inviter ? (
        <Card className="flex flex-col gap-3">
          {heading(Gift, inviterHeading(page.inviter.displayName))}
          <div className="flex items-center gap-3">
            <PlayerAvatar
              displayName={page.inviter.displayName}
              seed={page.inviter.playerId}
              avatarUrl={page.inviter.avatarUrl}
            />
            <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
              <StatusChip status={page.inviter.status} />
              {ownReferralLines(page.inviter.status, page.inviter.left).map((line) => (
                <span key={line} className="text-sm text-text-secondary">
                  {line}
                </span>
              ))}
            </div>
          </div>
        </Card>
      ) : page.addInviterDays > 0 ? (
        <Card className="flex flex-col gap-3">
          {heading(UserPlus, ADD_INVITER_TITLE)}
          <p className="text-sm text-text-secondary">
            {ADD_INVITER_LINE}. {addInviterDaysLine(page.addInviterDays)}
          </p>
          <AddInviterForm />
        </Card>
      ) : null}
    </>
  );
}
