import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";

import { Logo } from "@/components/brand/logo";
import { PlayerAvatar } from "@/components/players/player-avatar";
import { AddInviterButton } from "@/components/players/referral-controls";
import { ButtonLink, buttonStyles } from "@/components/ui/button";
import { getViewer } from "@/lib/auth/session";
import { accountIdentity } from "@/lib/players/account-identity";
import { formatHandle } from "@/lib/players/handle";
import {
  APP_STORE_URL,
  INVITE_ALREADY_THEIRS,
  INVITE_APP_STORE,
  INVITE_DESCRIPTION,
  INVITE_GENERIC_BODY,
  INVITE_GENERIC_TITLE,
  INVITE_WEB_SIGNUP,
  REWARD_LINE,
  inviteEnterLine,
  inviteHandle,
  inviteLink,
  inviteSignupPath,
  inviteTitle,
  inviterRefusalLine,
} from "@/lib/players/referral-rules";
import { inviteView, playerByHandle } from "@/lib/players/referrals";
import { SITE } from "@/lib/site";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ handle: string }> };

function handleOf(raw: string): string | null {
  try {
    return inviteHandle(decodeURIComponent(raw));
  } catch {
    return null;
  }
}

/**
 * The preview iMessage and every chat app draws for an invite link:
 * "<Name> invited you to cardflare", the reward, and the site's card.
 * A handle nobody has gets the plain cardflare preview.
 */
export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const handle = handleOf((await params).handle);
  const inviter = handle ? await playerByHandle(handle) : null;
  const title = inviter ? inviteTitle(inviter.displayName) : SITE.tagline;
  const description = inviter ? INVITE_DESCRIPTION : SITE.description;
  const url = inviter ? inviteLink(inviter.handle) : undefined;
  return {
    title: { absolute: title },
    description,
    robots: { index: false, follow: false },
    /* The picture is named: a page with its own openGraph loses the site's. */
    openGraph: {
      title,
      description,
      type: "website",
      siteName: SITE.name,
      url,
      images: ["/opengraph-image"],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: ["/opengraph-image"],
    },
  };
}

/**
 * An invite link, cardflare.gg/i/<handle>, in a browser. On an iPhone
 * with the app installed the link opens the app instead (the
 * apple-app-site-association file names /i/*); this page is for
 * everybody else: who invited you, what you both get, the App Store,
 * and sign-up on the web with the inviter carried along. A handle
 * nobody has is a friendly cardflare page, never an error.
 */
export default async function InvitePage({ params }: Params) {
  const handle = handleOf((await params).handle);
  const account = await accountIdentity(await getViewer());
  const view = handle
    ? await inviteView(handle, account?.playerId ?? null)
    : { inviter: null, viewer: null };
  const inviter = view.inviter;

  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-8 px-4 py-12"
    >
      <Link href="/" aria-label={`${SITE.name} home`}>
        <Logo />
      </Link>

      <div className="flex w-full flex-col items-center gap-5 rounded-[var(--radius-panel)] border border-border bg-surface p-6 text-center shadow-[var(--shadow-card)] sm:p-8">
        {inviter ? (
          <>
            <PlayerAvatar
              displayName={inviter.displayName}
              seed={inviter.playerId}
              avatarUrl={inviter.avatarUrl}
              size="lg"
              className="size-20"
            />
            <div className="flex flex-col gap-2">
              <h1 className="text-2xl font-bold text-text-primary">
                {inviteTitle(inviter.displayName)}
              </h1>
              <p className="text-sm text-text-muted">{formatHandle(inviter.handle)}</p>
              <p className="text-text-secondary">{REWARD_LINE}</p>
            </div>
          </>
        ) : (
          <div className="flex flex-col gap-2">
            <h1 className="text-2xl font-bold text-text-primary">
              {INVITE_GENERIC_TITLE}
            </h1>
            <p className="text-text-secondary">{INVITE_GENERIC_BODY}</p>
          </div>
        )}

        {/* Signed in: add them, or say why it cannot be added. */}
        {inviter && view.viewer ? (
          view.viewer.alreadyTheirs ? (
            <p className="text-sm font-medium text-success">{INVITE_ALREADY_THEIRS}</p>
          ) : view.viewer.refusal ? (
            <p className="text-sm text-text-secondary">
              {inviterRefusalLine(view.viewer.refusal)}
            </p>
          ) : (
            <AddInviterButton handle={inviter.handle} name={inviter.displayName} />
          )
        ) : null}

        <ButtonLink
          href={APP_STORE_URL}
          size="lg"
          variant={inviter && view.viewer ? "secondary" : "primary"}
          className="w-full"
        >
          <Download className="size-5" aria-hidden="true" />
          {INVITE_APP_STORE}
        </ButtonLink>

        {/* Signed out: the handle to type, and sign-up here with it filled in. */}
        {!account && (
          <>
            {inviter && (
              <p className="text-sm font-medium text-text-primary">
                {inviteEnterLine(inviter.handle)}
              </p>
            )}
            {/* A plain link, not next/link: the join route sets a cookie,
                and a prefetch must not do that on its own. */}
            <a
              href={inviter ? inviteSignupPath(inviter.handle) : "/signup"}
              className={buttonStyles("ghost")}
            >
              {INVITE_WEB_SIGNUP}
            </a>
          </>
        )}
      </div>
    </main>
  );
}
