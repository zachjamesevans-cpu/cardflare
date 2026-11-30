import type { Metadata } from "next";
import Link from "next/link";

import { TabPageShell } from "@/components/players/tab-page-shell";
import { ContactForm } from "@/components/support/contact-form";
import { MySupportRows } from "@/components/support/support-rows";
import { Card } from "@/components/ui/card";
import { buttonStyles } from "@/components/ui/button";
import { getViewer } from "@/lib/auth/session";
import { accountIdentity } from "@/lib/players/account-identity";
import { myConversations } from "@/lib/support/support";
import { CONTACT_US } from "@/lib/support/support-copy";

export const metadata: Metadata = {
  title: CONTACT_US,
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/**
 * Contact us, inside cardflare (2026-11-29). The founder: "they click
 * help, then contact us ... choose between suggestions, bug report,
 * etc." A signed-out visitor is pointed at the public /contact page.
 */
export default async function SupportPage() {
  const account = await accountIdentity(await getViewer());
  if (!account) {
    return (
      <TabPageShell title={CONTACT_US}>
        <Card className="flex flex-col gap-3 p-4">
          <p className="text-sm text-text-secondary">
            Sign in to message us, and the answer comes back to your Messages. No
            account? Use the contact form instead.
          </p>
          <div className="flex gap-2">
            <Link href="/login?next=/support" className={buttonStyles("primary", "sm")}>
              Sign in
            </Link>
            <Link href="/contact" className={buttonStyles("secondary", "sm")}>
              Contact form
            </Link>
          </div>
        </Card>
      </TabPageShell>
    );
  }
  const rows = await myConversations(account.playerId);
  return (
    <TabPageShell title={CONTACT_US}>
      <h1 className="text-2xl font-bold tracking-tight text-text-primary">
        {CONTACT_US}
      </h1>
      <MySupportRows rows={rows} />
      <Card className="p-4">
        <ContactForm />
      </Card>
    </TabPageShell>
  );
}
