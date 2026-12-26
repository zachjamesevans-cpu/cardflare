import type { ReactNode } from "react";
import Link from "next/link";

import { EmberBadge } from "@/components/players/ember-badge";
import { PeopleDialog } from "@/components/players/people-dialog";
import { titleWords, WornNameRow, WornTitleChip } from "@/components/players/worn";
import type { Worn } from "@/components/players/worn";
import { cn } from "@/lib/cn";
import { formatHandle } from "@/lib/players/handle";
import type { ProfileStats } from "@/lib/players/stats";
import { tradePartnersLine } from "@/lib/trades/partner-rules";

/**
 * The top of a profile, laid out the way Instagram lays one out.
 *
 * The founder: "as close to Instagram as possible. Followers,
 * following, Flares instead of post count, with the same buttons for
 * edit profile and share profile." So: the picture on the left with
 * the three numbers beside it, the name and handle under, then a row
 * of buttons the full width of the card. The same block for your own
 * profile and for anybody else's; only the buttons differ.
 *
 * Second pass, the founder again: the name, badge and title were
 * "sporadic". So the name block is three ruled lines: name with its
 * badge, the handle, then the title chip and the Embers pill together
 * on one row.
 *
 * Third pass, the profile IA round: the three numbers lose their
 * boxed tiles and sit as plain number-over-label stacks. The founder:
 * "Keep this section visually clean and compact", "fewer giant
 * bordered boxes". The tap targets stay: followers and following
 * still open the people lists, and the stack is as tall as the tile
 * was. The app's ProfileHeader draws the same.
 */

/**
 * The profile block's own box: cover, picture, numbers, name, buttons,
 * binders and the tab strip, on your profile and on anybody else's.
 *
 * On a phone it runs edge to edge. The founder: "I'd like the profile
 * to extend all the way over to the edges of the screen... In the
 * profile it's currently in its own block in a way." So below `sm` it
 * has no border and no corners, steps out over the page's px-2 with
 * -mx-2, and keeps its words 16px off the edge with px-4; the app's
 * profile does the same. From `sm` up it is the card it always was,
 * because a cover across a 1400px window reads as broken rather than
 * roomy.
 */
export const PROFILE_BLOCK =
  "relative -mx-2 flex flex-col gap-5 overflow-hidden bg-surface px-4 py-6 sm:mx-0 sm:rounded-[var(--radius-card)] sm:border sm:border-border sm:p-6 sm:shadow-[var(--shadow-card)]";

/** The founder's own title: shown as a quiet designation, not a chip. */
const FOUNDER_TITLE = "title-founder";

const STACK =
  "flex flex-col items-center justify-center gap-0.5 rounded-[var(--radius-control)] px-1 py-2";

export function ProfileHeader({
  avatar,
  name,
  handle,
  worn,
  embersEarned,
  stats,
  people,
  organizerAt = [],
  pronouns = null,
  bio = null,
  actions,
}: {
  /** The picture, already dressed; the own profile passes its editable one. */
  avatar: ReactNode;
  name: string;
  handle: string;
  worn: Worn;
  /**
   * The Embers pill beside the title, on somebody else's profile. Your
   * own leaves it out: your Embers live in the Shop, a tap away from the
   * profile's storefront icon.
   */
  embersEarned?: number | null;
  stats: ProfileStats;
  /** The lists behind the followers and following tiles, on a profile that opens them. */
  people?: { followers: ReactNode; following: ReactNode };
  /**
   * The stores that named them an organizer: a "TO" chip per store
   * under the handle, linking to the store's page. Empty for most.
   */
  organizerAt?: { storeId: string; name: string }[];
  /**
   * "he/him", muted, right after the handle on the same line. The app
   * draws the same line. Nothing when null.
   */
  pronouns?: string | null;
  /** The lines under the handle, breaks kept, up to four. Nothing when null. */
  bio?: string | null;
  /** The button row: follow and share. None draws no row at all. */
  actions?: ReactNode;
}) {
  const traded = tradePartnersLine(stats.tradePartners);
  const tile = (value: number, label: string) => (
    <span className={STACK}>
      <span className="text-lg font-bold text-text-primary tabular-nums">
        {value.toLocaleString()}
      </span>
      <span className="text-xs text-text-secondary">{label}</span>
    </span>
  );

  return (
    <div className="relative flex w-full flex-col gap-4 text-left">
      <div className="flex items-center gap-4 sm:gap-6">
        <div className="shrink-0">{avatar}</div>
        <div className="grid flex-1 grid-cols-3 gap-2">
          {tile(stats.flares, stats.flares === 1 ? "Flare" : "Flares")}
          {people ? (
            <PeopleDialog
              value={stats.followers}
              label={stats.followers === 1 ? "Follower" : "Followers"}
              title="Followers"
              className={cn(STACK, "cursor-pointer hover:bg-elevated/60")}
            >
              {people.followers}
            </PeopleDialog>
          ) : (
            tile(stats.followers, stats.followers === 1 ? "Follower" : "Followers")
          )}
          {people ? (
            <PeopleDialog
              value={stats.following}
              label="Following"
              title="Following"
              className={cn(STACK, "cursor-pointer hover:bg-elevated/60")}
            >
              {people.following}
            </PeopleDialog>
          ) : (
            tile(stats.following, "Following")
          )}
        </div>
      </div>

      {/* The name row uses its whole width: name and badge on the left,
          title and Embers on the right, the handle beneath. The app
          draws the same row. The Founder title is a designation, not a
          cosmetic to show off: small muted words, no lime outlined pill. */}
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          <WornNameRow
            name={name}
            worn={worn}
            withTitle={false}
            className="min-w-0 items-center text-[17px] leading-[22px] font-bold"
          />
          <div className="flex shrink-0 items-center gap-2">
            {worn.title === FOUNDER_TITLE ? (
              <span className="text-xs font-medium text-text-muted">
                {titleWords(worn.title)}
              </span>
            ) : (
              <WornTitleChip worn={worn} />
            )}
            {typeof embersEarned === "number" && (
              <EmberBadge earned={embersEarned} size="sm" />
            )}
          </div>
        </div>
        <p className="text-sm leading-[18px] text-text-muted">
          {formatHandle(handle)}
          {pronouns && (
            <>
              <span aria-hidden="true"> · </span>
              <span className="text-text-muted">{pronouns}</span>
            </>
          )}
        </p>
        {bio && (
          <p className="text-sm whitespace-pre-line text-text-secondary">{bio}</p>
        )}
        {/* "Traded with 7 players": people, not trades, and only once
            there is one. Under the bio, not a fourth number: the three
            numbers are the founder's Instagram row. The app draws the
            same line in the same place. */}
        {traded && <p className="text-sm text-text-muted">{traded}</p>}
        {organizerAt.length > 0 && (
          <ul
            className="flex flex-wrap items-center gap-1.5 pt-1"
            aria-label="Organizes at"
          >
            {organizerAt.map((store) => (
              <li key={store.storeId}>
                <Link
                  href={`/s/${store.storeId}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-2.5 py-0.5 text-xs font-medium text-accent hover:border-accent/60"
                  title={`Tournament organizer at ${store.name}`}
                >
                  <span className="font-bold tracking-wide">TO</span>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{store.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      {actions && <div className="flex w-full items-center gap-2">{actions}</div>}
    </div>
  );
}
