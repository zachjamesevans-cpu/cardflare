import { ExternalLink } from "lucide-react";

import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { BackLink } from "@/components/ui/back-link";
import { Card } from "@/components/ui/card";
import { getViewer } from "@/lib/auth/session";
import { GAME_IDS, GAME_PROFILES, NIGHT_BASICS } from "@/lib/event-hub/game-profiles";
import { pageMeta } from "@/lib/page-meta";

/**
 * A first tournament, explained before anybody has to ask.
 *
 * The founder's request, written from the player's side: "just a way
 * where they feel comfortable [entering] tournaments." The audience is
 * somebody standing in a shop watching a round happen, wondering
 * whether next week they could sit down - so the page answers what a
 * night IS, then what each game expects, and nothing else. No rules
 * lawyering: every game links to its official document for that.
 *
 * All the content is data in `game-profiles.ts`, beside the timer
 * procedures it has to stay consistent with, and the app renders the
 * same data natively.
 */

export const metadata = pageMeta(
  "/tournaments",
  "New to tournaments?",
  "What a tournament night at your local shop actually looks like, game by game.",
);

/**
 * Where Back goes. A room links here with `?from=/e/CODE`, and Back
 * returns to that board; anything else, or nothing, goes to the Feed.
 * Only a room path is honoured, so the parameter cannot send anybody
 * off the site.
 */
function backHref(from: string | undefined): string {
  return from && /^\/e\/[A-Za-z0-9]+$/.test(from) ? from : "/feed";
}

export default async function TournamentsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>;
}) {
  const [{ from }, viewer] = await Promise.all([searchParams, getViewer()]);
  const back = backHref(from);
  /* A stranger who found this page in a search gets the site around it, a
     name and a way in. Somebody mid-event keeps the bare page and a Back to
     their board, signed in or not. */
  const visitor = viewer.kind === "anonymous" && back === "/feed";

  const guide = (
    <main
      id="main"
      className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8"
    >
      <div className="flex flex-col gap-2">
        {!visitor && <BackLink href={back} />}
        <h1 className="text-3xl font-bold tracking-tight text-text-primary">
          New to tournaments?
        </h1>
        <p className="text-text-secondary">
          Here is the whole thing, honestly. It is a room of people who like the same
          game you do, playing it on a clock.
        </p>
      </div>

      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-text-primary">
          How a night works, in any game
        </h2>
        <ol className="flex list-none flex-col gap-2.5">
          {NIGHT_BASICS.map((line, index) => (
            <li key={index} className="flex gap-3 text-sm text-text-secondary">
              {/* Numbered because a night genuinely is a sequence: you
                  sign up, then rounds happen, then you go home. */}
              <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-elevated font-mono text-xs font-bold text-accent">
                {index + 1}
              </span>
              <span>{line}</span>
            </li>
          ))}
        </ol>
      </Card>

      {GAME_IDS.map((id) => {
        const game = GAME_PROFILES[id];

        return (
          <Card key={id} className="flex flex-col gap-3">
            <h2
              className="text-lg font-bold"
              style={{ color: `var(${game.accentToken})` }}
            >
              {game.displayName}
            </h2>
            <ul className="flex list-none flex-col gap-2">
              {game.beginnerTldr.map((line, index) => (
                <li key={index} className="flex gap-2.5 text-sm text-text-secondary">
                  <span
                    className="mt-[7px] size-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: `var(${game.accentToken})` }}
                    aria-hidden
                  />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
            <a
              href={game.officialRulesUrl}
              target="_blank"
              rel="noreferrer"
              className="flex w-fit items-center gap-1.5 text-sm font-medium text-accent hover:text-accent-hover"
            >
              Official rules <ExternalLink className="size-3.5" aria-hidden />
            </a>
          </Card>
        );
      })}

      <p className="text-sm text-text-muted">
        Formats and timings vary by shop and by event, so the numbers here are the
        common case, not a promise. The screen at the event always shows the real clock
        and the real end-of-round procedure.
      </p>
    </main>
  );

  if (!visitor) return guide;

  return (
    <>
      <SiteHeader />
      {guide}
      <SiteFooter />
    </>
  );
}
