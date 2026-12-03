import type { ReactNode } from "react";
import Link from "next/link";

import { Logo } from "@/components/brand/logo";
import { AreaSwitcher } from "@/components/layout/area-switcher";
import { Button, ButtonLink } from "@/components/ui/button";
import { SignOutForm } from "@/components/auth/sign-out-form";
import { signOut } from "@/lib/auth/actions";
import type { Area } from "@/lib/auth/areas";
import { cn } from "@/lib/cn";
import { SITE } from "@/lib/site";

interface AppShellProps {
  /** Shown beside the logo so it is obvious which area you are in. */
  area: string;
  /** Empty for a signed-out visitor on a page anyone can open, such as a shared profile. */
  email: string;
  /**
   * The page's heading. A page that explains itself, like the profile,
   * passes none and starts straight under the bar, the way the app
   * does. The founder: "the 'your profile' text and dead space at the
   * top can be removed just like it is in the app. No need to explain
   * what a profile is."
   */
  title?: string;
  description?: string;
  /**
   * Every console this account can stand in. With more than one, a
   * switcher renders beside the email — one founder account moves between
   * admin, store and vendor without signing out.
   */
  areas?: Area[];
  /** The option that matches where the viewer is standing right now. */
  currentArea?: string;
  children: ReactNode;
}

/**
 * Chrome for the signed-in areas. Deliberately plainer than the landing page.
 *
 * Two kinds of page wear it. A console (Store, Admin) has no other
 * chrome, so the header carries the account: the address as the way
 * into settings, and Sign out. A player page (area "Profile") sits on
 * the tab bar, its settings cog is on the profile itself and Sign out
 * lives in settings, so the header shows none of that: only the logo,
 * back to the Feed, and the area switcher for an account that is more
 * than one thing.
 */
export function AppShell({
  area,
  email,
  title,
  description,
  areas,
  currentArea,
  children,
}: AppShellProps) {
  const playerArea = area === "Profile";

  return (
    <>
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between gap-4 px-5 sm:px-6">
          {/* shrink-0: the wordmark never gives way — the switcher beside
              the email is the flexible one. */}
          <div className="flex shrink-0 items-center gap-3">
            <Link
              href={playerArea ? "/feed" : "/"}
              aria-label={playerArea ? `${SITE.name} feed` : `${SITE.name} home`}
            >
              <Logo size={30} priority />
            </Link>
            <span
              aria-hidden="true"
              className="hidden h-5 w-px shrink-0 bg-border sm:block"
            />
            <span className="hidden text-sm font-medium text-text-muted sm:block">
              {area}
            </span>
          </div>

          <div className="flex min-w-0 items-center gap-3">
            {areas && areas.length > 1 && currentArea && (
              <AreaSwitcher areas={areas} current={currentArea} />
            )}
            {/*
             * On a console the address doubles as the way into the account
             * settings. It was already the only thing on the page identifying
             * who you are, and a separate nav item for one page would be more
             * chrome than the signed-in areas need. A player page has its own
             * doors to both, so it draws neither.
             */}
            {!email ? (
              <ButtonLink href="/login" variant="secondary" size="sm">
                Sign in
              </ButtonLink>
            ) : playerArea ? null : (
              <>
                <Link
                  href="/profile/settings"
                  className="hidden truncate text-sm text-text-muted underline-offset-4 hover:text-text-secondary hover:underline md:block"
                >
                  {email}
                </Link>
                <SignOutForm action={signOut}>
                  <Button type="submit" variant="secondary" size="sm">
                    Sign out
                  </Button>
                </SignOutForm>
              </>
            )}
          </div>
        </div>
      </header>

      <main
        id="main"
        className={cn("flex-1 px-2 pb-10 sm:px-6", title ? "pt-10" : "pt-4")}
      >
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-8">
          {title && (
            <div className="flex flex-col gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
                {title}
              </h1>
              {description && (
                <p className="max-w-2xl text-pretty text-text-secondary">
                  {description}
                </p>
              )}
            </div>
          )}

          {children}
        </div>
      </main>
    </>
  );
}
