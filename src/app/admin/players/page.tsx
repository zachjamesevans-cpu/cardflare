import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, BarChart3, UserRound } from "lucide-react";

import { AdminPlayerRow } from "@/components/admin/admin-player-row";
import { AvatarProbe } from "@/components/admin/avatar-probe";
import { InvitePlayerForm } from "@/components/admin/invite-player-form";
import { PlayerSearch } from "@/components/admin/player-search";
import { PlayerSortControl, type PlayerSort } from "@/components/admin/player-sort";
import { Badge, Card } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth/session";
import { avatarDiagnostics } from "@/lib/admin/avatar-check";
import { searchPlayers } from "@/lib/admin/grants";
import { listPlayersForAdmin, playerForUser } from "@/lib/players/accounts";
import { supportAccessFor } from "@/lib/support/support";

export const metadata: Metadata = {
  title: "Players",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/*
 * Server Actions posted to this route inherit its time limit — the same
 * rule /admin already documents — and this page's render is the heavy
 * kind: it pages the whole auth user list for email addresses. Without
 * this, Vercel's default budget killed a rename's RESPONSE after the
 * write had committed: the admin watched a spinner stop with no message
 * while the database quietly held the new name. 60 is the ceiling every
 * Vercel plan allows.
 */
export const maxDuration = 60;

/**
 * Player accounts.
 *
 * Deliberately not a directory of everyone who ever scanned a code — guests
 * are the product's front door and never appear here. These are the players
 * whose wants follow them between stores.
 */
export default async function AdminPlayersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; check?: string; sort?: string }>;
}) {
  // The layout guards too. Duplicated deliberately: a layout is not a
  // security boundary on its own.
  const user = await requireAdmin();

  const params = await searchParams;
  const query = params.q ?? "";
  const sort: PlayerSort =
    params.sort === "active" || params.sort === "name" ? params.sort : "joined";

  /* Guest sessions carrying Flares, for the merge tool below the list. */
  /*
   * The picture check runs ON REQUEST now, never as part of an ordinary
   * render. It downloads the stored avatar, decodes it with sharp, and
   * re-fetches it over the public internet with a ten-second timeout —
   * a fine diagnostic and a terrible thing to do on every page view,
   * because a Server Action's response re-renders this page and had to
   * carry all of that inside its own time budget. That is the delay
   * that ate the rename confirmation.
   */
  const wantsCheck = params.check === "pictures";
  const self = wantsCheck ? await playerForUser(user.id) : null;
  const check = self ? await avatarDiagnostics(self.id) : null;

  /*
   * Two lists, and they answer different questions. `listPlayersForAdmin`
   * carries the email addresses and the pending invitations — the
   * invite-management view. `searchPlayers` is the one that finds a
   * person and carries what an admin grants against: Embers, unlocks,
   * whether they ever finished setting up.
   */
  const [{ players, pending }, found] = await Promise.all([
    listPlayersForAdmin(),
    searchPlayers(query),
  ]);

  const facts = new Map(players.map((player) => [player.id, player]));
  /* Who answers for cardflare, for the checkbox in each row (2026-11-29). */
  const supportStaff = await supportAccessFor(found.map((player) => player.id));

  /* Newest first is what the search returns; the other two orders are
     the audit's: who has actually been in a room lately, and a name to
     scan for. */
  const sorted = found.toSorted((a, b) => {
    if (sort === "name") {
      return a.displayName.localeCompare(b.displayName, "en", { sensitivity: "base" });
    }
    if (sort === "active") {
      const left = facts.get(a.id)?.lastActiveAt ?? "";
      const right = facts.get(b.id)?.lastActiveAt ?? "";
      return right.localeCompare(left);
    }
    return b.createdAt.localeCompare(a.createdAt);
  });

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-3">
        <Link
          href="/admin"
          className="inline-flex w-fit items-center gap-1.5 text-sm text-text-secondary hover:text-text-primary"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to the console
        </Link>

        <h2 className="text-xl font-bold text-text-primary">Players</h2>
        <p className="max-w-2xl text-sm text-text-secondary">
          Accounts are optional: guests scan and trade with nothing but a nickname,
          exactly as before. An account makes a player&rsquo;s wants follow them between
          stores, and anybody can create one. Inviting is for handing an account to
          somebody who asked in person.
        </p>
      </div>

      <section className="flex flex-col gap-5" aria-labelledby="invite-player-heading">
        <div className="flex flex-col gap-1.5">
          <h3
            id="invite-player-heading"
            className="text-lg font-bold text-text-primary"
          >
            Invite a player
          </h3>
          <p className="text-sm text-text-secondary">
            Creates their account and emails them a sign-in link.
          </p>
        </div>

        <Card>
          <InvitePlayerForm />
        </Card>
      </section>

      <section className="flex flex-col gap-5" aria-labelledby="players-heading">
        <div className="flex items-center justify-between gap-4">
          <h3 id="players-heading" className="text-lg font-bold text-text-primary">
            Accounts
          </h3>
          <span className="text-sm text-text-muted tabular-nums">
            {players.length} {players.length === 1 ? "player" : "players"}
            {pending.length > 0 && ` · ${pending.length} invited`}
          </span>
        </div>

        <p className="text-sm text-text-secondary">
          Tap a player to grant Embers, unlock every cosmetic, or rename them.
        </p>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <PlayerSearch initial={query} />
          </div>
          <PlayerSortControl current={sort} />
        </div>

        {/* Guests never appear here. The founder: a directory of guest
            sessions "is not necessary, maybe just a counter somewhere";
            the counter, with a window to choose, is the Reports page. */}
        <Link
          href="/admin/reports"
          className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-accent hover:underline"
        >
          <BarChart3 className="size-4" aria-hidden="true" />
          Guests are counted under Reports, not listed here
        </Link>

        {found.length === 0 && pending.length === 0 ? (
          <Card className="flex flex-col items-center gap-3 py-12 text-center">
            <UserRound className="size-6 text-text-muted" aria-hidden="true" />
            <p className="text-text-secondary">
              {query
                ? `Nobody matching "${query}".`
                : "No player accounts yet. Invite the first one above."}
            </p>
          </Card>
        ) : (
          <Card className="p-4">
            <ul className="flex flex-col">
              {sorted.map((player) => (
                <AdminPlayerRow
                  key={player.id}
                  playerId={player.id}
                  displayName={player.displayName}
                  handle={player.handle}
                  email={facts.get(player.id)?.email ?? null}
                  avatarUrl={player.avatarUrl}
                  embersEarned={player.embersEarned}
                  embersBalance={player.embersBalance}
                  cosmeticsUnlocked={player.cosmeticsUnlocked}
                  cosmeticsUnlockedDraft={player.cosmeticsUnlockedDraft}
                  purchasedCount={player.purchasedCount}
                  setupOwed={!player.onboardedAt}
                  tier={player.tier}
                  joinedAt={player.createdAt}
                  lastActiveAt={facts.get(player.id)?.lastActiveAt ?? null}
                  supportAccess={supportStaff.has(player.id)}
                />
              ))}
              {/* Invitations are not search results: they have no
                  account yet, so there is nothing to grant against. */}
              {(query ? [] : pending).map((invite) => (
                <li
                  key={invite.email}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border py-3 first:border-t-0 first:pt-0 last:pb-0"
                >
                  <div className="flex min-w-0 flex-1 basis-48 flex-col">
                    <span className="truncate font-semibold text-text-primary">
                      {invite.displayName}
                    </span>
                    <span className="truncate text-xs text-text-muted">
                      {invite.email}
                    </span>
                  </div>
                  <Badge tone="neutral">Invite pending</Badge>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </section>

      {/*
       * The picture pipeline, tested link by link against the admin's
       * own account. Lives here because this is where the founder
       * already is when something about a player looks wrong, and
       * because four blind rounds of "same exact issue" earned the
       * system a way to name its own broken layer.
       */}
      <section className="flex flex-col gap-5" aria-labelledby="avatar-check-heading">
        <div className="flex flex-col gap-1.5">
          <h3 id="avatar-check-heading" className="text-lg font-bold text-text-primary">
            Picture system check
          </h3>
          <p className="text-sm text-text-secondary">
            Tests your own profile picture through every layer it passes: the database
            row, the storage bucket, the serving route, and finally this very browser.
            The first red line is the broken one.
          </p>
        </div>

        <Card className="flex flex-col gap-3">
          {check ? (
            <>
              <ul className="flex flex-col gap-2">
                {check.steps.map((step) => (
                  <li
                    key={step.label}
                    className="flex flex-wrap items-baseline gap-x-3 gap-y-1"
                  >
                    <span
                      className={`w-32 shrink-0 text-sm font-semibold ${
                        step.ok ? "text-success" : "text-danger"
                      }`}
                    >
                      {step.ok ? "OK" : "FAILED"} · {step.label}
                    </span>
                    <span className="min-w-0 flex-1 text-xs break-all text-text-muted">
                      {step.detail}
                    </span>
                  </li>
                ))}
              </ul>

              {check.src && <AvatarProbe src={check.src} />}
            </>
          ) : wantsCheck ? (
            <p className="text-sm text-text-muted">
              Your admin account has no player attached, so there is no picture to
              check.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-text-muted">
                Downloads your stored picture, decodes it, and re-fetches it exactly as
                a browser would. Takes a few seconds, so it runs when you ask rather
                than on every visit.
              </p>
              <Link
                href="/admin/players?check=pictures"
                className="w-fit text-sm font-semibold text-accent hover:underline"
              >
                Run the picture check
              </Link>
            </div>
          )}
        </Card>
      </section>
    </div>
  );
}
