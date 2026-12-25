import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, MapPin } from "lucide-react";

import { Logo } from "@/components/brand/logo";
import { ProviderButtons } from "@/components/auth/provider-buttons";
import { AccountForm } from "@/components/stores/start/account-form";
import { AddShopForm } from "@/components/stores/start/add-shop-form";
import { ClaimCodeForm } from "@/components/stores/start/claim-code-form";
import { ClaimShopForm } from "@/components/stores/start/claim-shop-form";
import { ClaimStatus } from "@/components/stores/start/claim-status";
import { ShopSearch } from "@/components/stores/start/shop-search";
import { buttonStyles } from "@/components/ui/button";
import { getViewer, type Viewer } from "@/lib/auth/session";
import { cn } from "@/lib/cn";
import { pageMeta } from "@/lib/page-meta";
import { claimsForUser } from "@/lib/stores/claims";
import { publicStore } from "@/lib/stores/public-profile";
import { storeHandleLabel, storePath } from "@/lib/stores/store-handle";
import {
  ADD_YOUR_SHOP,
  ALREADY_CLAIMED,
  CLAIM_IT,
  START_LEDE,
  START_TITLE,
  STORE_START_PATH,
} from "@/lib/stores/store-start-copy";
import { startPathFor } from "@/lib/stores/store-start-schema";

export const metadata = pageMeta(STORE_START_PATH, START_TITLE, START_LEDE);

export const dynamic = "force-dynamic";

/**
 * One door for a shop owner (2026-12-25, the store signup pass). The
 * founder: "make sure the sign up process for stores is great, and
 * sexy. seamless."
 *
 *   1. Find your shop      search the directory; or "Not listed?"
 *   2. Your account        skipped when signed in (a player too);
 *                          otherwise Apple, Google, or email+password,
 *                          coming back here on the same shop
 *   3. Claim it / Add it   claim: a short form, then where it stands
 *                          (or straight into setup on a proven domain
 *                          match); add: free, live, straight into setup
 *
 * Where in the flow somebody is lives in the address (`?claim=<id>`,
 * `?add=1`), so a sign-in round trip, a refresh or the app opening the
 * page on a shop all land on the right step.
 */
export default async function StoreStartPage({
  searchParams,
}: {
  searchParams: Promise<{ claim?: string; add?: string; code?: string }>;
}) {
  const params = await searchParams;
  const viewer = await getViewer();
  const user = viewer.kind === "anonymous" ? null : viewer.user;

  let step: 1 | 2 | 3 = 1;
  let body: React.ReactNode;

  if (params.claim) {
    const store = await publicStore(params.claim);
    const claims = user && store ? await claimsForUser(user.id) : [];
    const mine = store
      ? claims.find((claim) => claim.storeId === store.storeId)
      : undefined;
    const ownsIt = store ? memberOf(viewer).includes(store.storeId) : false;

    if (!store) {
      body = (
        <>
          <p className="rounded-[var(--radius-card)] border border-border bg-surface p-4 text-sm text-text-secondary">
            We could not find that shop. Search for it, or add it.
          </p>
          <ShopSearch />
        </>
      );
    } else if (ownsIt && mine?.state !== "approved") {
      /* Already theirs: nothing to claim. */
      redirect(`/store?as=${store.storeId}`);
    } else {
      step = user ? 3 : 2;
      const showCode =
        params.code === "1" && mine?.state === "pending" && !!user?.email;

      body = (
        <>
          <ShopCard
            name={store.name}
            handle={storeHandleLabel(store.handle)}
            place={
              store.address ?? [store.city, store.region].filter(Boolean).join(", ")
            }
          />
          {mine &&
          (mine.state === "approved" ||
            mine.state === "pending" ||
            mine.state === "more-info") ? (
            <>
              {showCode && (
                <ClaimCodeForm claimId={mine.claimId} email={user?.email ?? ""} />
              )}
              <ClaimStatus claim={mine} />
            </>
          ) : !store.unclaimed ? (
            <div className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-border bg-surface p-5">
              <p className="font-semibold text-text-primary">{ALREADY_CLAIMED}</p>
              <p className="text-sm text-text-secondary">
                Someone already runs this shop on cardflare. If that is wrong, tell us
                and a person will look into it.
              </p>
              <div className="flex flex-wrap gap-3">
                <Link
                  href={storePath(store)}
                  className={buttonStyles("secondary", "md")}
                >
                  See its page
                </Link>
                <Link href="/contact" className={buttonStyles("ghost", "md")}>
                  Tell us
                </Link>
              </div>
            </div>
          ) : user ? (
            <ClaimShopForm
              storeId={store.storeId}
              defaultName={defaultName(viewer)}
              accountEmail={user.email ?? ""}
            />
          ) : (
            <AccountStep
              next={startPathFor({ claim: store.storeId })}
              action={CLAIM_IT}
            />
          )}
        </>
      );
    }
  } else if (params.add === "1") {
    step = user ? 3 : 2;
    body = user ? (
      <section aria-labelledby="add-title" className="flex flex-col gap-4">
        <h2 id="add-title" className="text-xl font-bold text-text-primary">
          {ADD_YOUR_SHOP}
        </h2>
        <AddShopForm />
      </section>
    ) : (
      <AccountStep next={startPathFor({ add: true })} action={ADD_YOUR_SHOP} />
    );
  } else {
    body = <ShopSearch />;
  }

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="mx-auto flex w-full max-w-lg items-center justify-between px-5 pt-6">
        <Link href="/" aria-label="cardflare home">
          <Logo size={28} />
        </Link>
        {user ? (
          <span className="max-w-[55%] truncate text-xs text-text-muted">
            {user.email}
          </span>
        ) : (
          <Link
            href={`/login?next=${encodeURIComponent(STORE_START_PATH)}`}
            className="text-sm text-text-secondary hover:text-text-primary"
          >
            Sign in
          </Link>
        )}
      </header>

      <main
        id="main"
        className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-8 px-5 pt-12 pb-16 sm:pt-16"
      >
        <div className="flex flex-col gap-4">
          <Steps current={step} />
          <h1 className="text-4xl leading-[1.05] font-bold tracking-tight text-balance text-text-primary sm:text-5xl">
            {START_TITLE}
          </h1>
          <p className="text-lg leading-relaxed text-pretty text-text-secondary">
            {START_LEDE}
          </p>
        </div>

        {step > 1 && (
          <Link
            href={STORE_START_PATH}
            className="-mb-4 flex items-center gap-1.5 self-start text-sm text-text-muted hover:text-text-secondary"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Find a different shop
          </Link>
        )}

        {body}
      </main>
    </div>
  );
}

function memberOf(viewer: Viewer): string[] {
  if (viewer.kind === "store" || viewer.kind === "admin") return viewer.storeIds;
  return [];
}

function defaultName(viewer: Viewer): string {
  if (viewer.kind === "player") return viewer.playerName;
  if (viewer.kind === "anonymous") return "";
  const meta = viewer.user.user_metadata as
    { full_name?: string; name?: string } | undefined;
  return meta?.full_name ?? meta?.name ?? "";
}

/** Three quiet dots: find, account, claim or add. */
function Steps({ current }: { current: 1 | 2 | 3 }) {
  const labels = ["Find your shop", "Your account", "Make it yours"];
  return (
    <ol className="flex items-center gap-2" aria-label={`Step ${current} of 3`}>
      {labels.map((label, index) => (
        <li
          key={label}
          aria-current={index + 1 === current ? "step" : undefined}
          className={cn(
            "h-1.5 rounded-full transition-all",
            index + 1 === current
              ? "w-8 bg-accent"
              : index + 1 < current
                ? "w-4 bg-accent-muted"
                : "w-4 bg-border-strong",
          )}
        >
          <span className="sr-only">{label}</span>
        </li>
      ))}
    </ol>
  );
}

function ShopCard({
  name,
  handle,
  place,
}: {
  name: string;
  handle: string | null;
  place: string;
}) {
  return (
    <div className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-border bg-surface px-5 py-4">
      <p className="text-xl font-bold text-text-primary">{name}</p>
      {(handle || place) && (
        <p className="flex items-center gap-1.5 text-sm text-text-muted">
          {place && <MapPin className="size-3.5 shrink-0" aria-hidden="true" />}
          {[handle, place].filter(Boolean).join(" · ")}
        </p>
      )}
    </div>
  );
}

/**
 * Signed out: one account, the quickest way they have. Apple and Google
 * come back here on the same shop; the email form signs in an address
 * that already has an account rather than turning it away.
 */
function AccountStep({ next, action }: { next: string; action: string }) {
  return (
    <section aria-labelledby="account-title" className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h2 id="account-title" className="text-xl font-bold text-text-primary">
          Your account
        </h2>
        <p className="text-sm text-text-secondary">
          So the shop is yours, and only yours. Then: {action.toLowerCase()}.
        </p>
      </div>
      <ProviderButtons next={next} />
      <AccountForm next={next} />
    </section>
  );
}
