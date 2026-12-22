import { cookies } from "next/headers";
import { ProviderButtons } from "@/components/auth/provider-buttons";
import Link from "next/link";

import {
  INVITE_COOKIE,
  REWARD_LINE,
  inviteCardTitle,
  inviteHandle,
} from "@/lib/players/referral-rules";
import { playerByHandle } from "@/lib/players/referrals";
import { redirect } from "next/navigation";
import { Flame, MapPin, Radio } from "lucide-react";

import { Logo } from "@/components/brand/logo";
import { SignupForm } from "@/components/auth/signup-form";
import { AuthArt } from "@/components/marketing/auth-art";
import { WelcomeWall } from "@/components/onboarding/welcome-wall";
import { Button, ButtonLink } from "@/components/ui/button";
import { SignOutForm } from "@/components/auth/sign-out-form";
import { signOutToSignup } from "@/lib/auth/actions";
import { askedPath } from "@/lib/auth/redirect";
import { getViewer, type Viewer } from "@/lib/auth/session";
import { pageMeta } from "@/lib/page-meta";
import { SITE } from "@/lib/site";
import { LOCAL_ENABLED } from "@/lib/local/enabled";
import { playersLine } from "@/lib/players/games-catalog";

export const metadata = pageMeta(
  "/signup",
  "Create your account",
  "Join cardflare: post the cards you need and get connected with the people nearby who have them, then trade in person.",
);

export const dynamic = "force-dynamic";

/**
 * The front door for somebody arriving with nothing - no invite, no
 * account, maybe a TestFlight link still warm in their pocket.
 *
 * The pitch above the form is the product in three lines, each one a
 * thing that actually exists today; nothing on this page promises a
 * feature that has not shipped. The form asks for the two things an
 * account is made of, and every other question gets its own screen
 * after, matching the app's flow step for step.
 */
export default async function SignupPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  /* Where to go afterwards, when somewhere sent them: a guest signing
     up from a room goes back to that room, seat and all. Checked with
     the same rule the sign-in page uses, so it is always a local path. */
  const params = await props.searchParams;
  const rawNext = Array.isArray(params.next) ? params.next[0] : params.next;
  const next = askedPath(rawNext);

  const viewer = await getViewer();
  if (viewer.kind === "player") redirect(next ?? "/profile");
  if (viewer.kind !== "anonymous") return <AlreadySignedIn viewer={viewer} />;

  /* Who invited them, when an invite link sent them here: the link's
     ?invite= first, then the cookie /i/<handle>/join left. Only a
     handle that belongs to somebody is filled in. */
  const rawInvite = Array.isArray(params.invite) ? params.invite[0] : params.invite;
  const invitedBy = await playerByHandle(
    inviteHandle(rawInvite) ??
      inviteHandle((await cookies()).get(INVITE_COOKIE)?.value),
  );

  return (
    <>
      {/* The front door's wall of cards, frosted behind the form - the
          app's create-account step draws the same (welcome-wall.tsx). */}
      <WelcomeWall />
      {/* One column on a phone, the form alone. From lg the homepage's
          art (AuthArt) stands beside it, held in view while the form
          scrolls; the form column keeps its width. */}
      <main className="relative z-10 flex min-h-dvh w-full justify-center gap-16 py-10 sm:py-14 xl:gap-24">
        <div className="flex w-full max-w-md flex-col gap-8 px-4">
          <Link href="/" aria-label={`${SITE.name} home`} className="self-center">
            <Logo />
          </Link>

          <div className="flex flex-col gap-3 text-center">
            <h1 className="text-3xl font-bold text-text-primary">
              Find your cards. Meet nearby. Trade in person.
            </h1>
            {/* Which cards: the app's welcome says the same line. */}
            <p className="text-sm font-medium text-text-secondary">{playersLine()}.</p>
            <p className="text-text-secondary">
              Post your wants and cardflare connects you with the people who have them:
              around the corner, at your local store, at a show. Free, and your binder
              follows you everywhere.
            </p>
          </div>

          {/* The product in three true lines. */}
          <ul className="flex flex-col gap-2 text-sm text-text-secondary">
            <li className="flex items-center gap-2.5">
              <Radio className="size-4 shrink-0 text-accent" aria-hidden="true" />
              Post a Flare for any card and your friends see what you are hunting.
            </li>
            {/* No "scan the code at the counter" line: the founder
            (2026-12-02), "delete the 'at a store, scan the code' text.
            it's redundant now on the create account screen." */}
            {LOCAL_ENABLED && (
              <li className="flex items-center gap-2.5">
                <MapPin className="size-4 shrink-0 text-accent" aria-hidden="true" />
                Local shows every hunt around you. Have the card? Message them.
              </li>
            )}
            <li className="flex items-center gap-2.5">
              <Flame className="size-4 shrink-0 text-accent" aria-hidden="true" />
              Check in at your game store to earn Embers and spend them on your look.
            </li>
          </ul>

          {invitedBy && (
            <p className="text-center text-sm font-semibold text-accent">
              {inviteCardTitle(invitedBy.displayName)}. {REWARD_LINE}
            </p>
          )}

          {/* Continue with Apple first, then the form (2026-12-22). Nothing
              unless the provider is configured (src/lib/auth/providers.ts). */}
          <ProviderButtons next={next} />
          <SignupForm next={next} inviter={invitedBy?.handle ?? ""} />

          {/* The same promise the app's welcome screen makes. */}
          <p className="text-center text-sm text-text-muted">
            Built for collectors, not marketplaces.
          </p>
        </div>

        <AuthArt headline={false} className="px-4 lg:sticky lg:top-14 lg:self-start" />
      </main>
    </>
  );
}

/**
 * The page a signed-in visitor sees instead of the form.
 *
 * This used to be a silent `redirect("/")`, and the founder — signed in
 * as admin on his own site, as he always is — pressed "Join free",
 * landed back where he started and reasonably reported the button
 * "leads nowhere". A page that will not do the thing its button
 * promised has to say so and offer the two honest ways forward: carry
 * on as who you are, or sign out and come back as somebody new.
 */
function AlreadySignedIn({
  viewer,
}: {
  viewer: Extract<Viewer, { kind: "admin" | "store" | "unaffiliated" }>;
}) {
  const [homeHref, homeLabel] =
    viewer.kind === "admin"
      ? ["/admin", "Go to the admin console"]
      : viewer.kind === "store"
        ? ["/store", "Go to your store dashboard"]
        : ["/", "Back to the homepage"];

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-8 px-4 py-10 sm:py-14">
      <Link href="/" aria-label={`${SITE.name} home`} className="self-center">
        <Logo />
      </Link>

      <div className="flex flex-col gap-3 text-center">
        <h1 className="text-3xl font-bold text-text-primary">
          You are already signed in.
        </h1>
        <p className="text-text-secondary">
          This page creates a new player account, and you are signed in as{" "}
          <span className="font-semibold text-text-primary">{viewer.user.email}</span>.
          To make a fresh account, sign out first and this form will be waiting.
        </p>
      </div>

      <div className="flex flex-col gap-3">
        <ButtonLink href={homeHref} size="lg" className="w-full">
          {homeLabel}
        </ButtonLink>
        <SignOutForm action={signOutToSignup}>
          <Button type="submit" size="lg" variant="secondary" className="w-full">
            Sign out and create a new account
          </Button>
        </SignOutForm>
      </div>
    </main>
  );
}
