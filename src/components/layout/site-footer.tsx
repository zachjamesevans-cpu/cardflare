import Link from "next/link";

import { Logo } from "@/components/brand/logo";
import { SITE } from "@/lib/site";
import {
  GET_SET_UP,
  RUN_A_STORE,
  STORE_START_PATH,
} from "@/lib/stores/store-start-copy";

/*
 * The store sign-in lives in the header now — the founder moved it there so
 * an owner opening the site on a phone is not scrolling past the whole
 * landing page to get in. It is not repeated here: two links to the same
 * place in one viewport reads as a mistake.
 */
/*
 * Where somebody looks for the rest: the two business pages, the
 * first-tournament guide, help, and the legal pages. Contact moved here
 * from the header in the website pass (2026-12-16).
 */
const FOOTER_LINKS = [
  { href: "/ultra", label: "For stores" },
  { href: "/max", label: "For vendors" },
  { href: "/tournaments", label: "First tournament guide" },
  { href: "/support", label: "Support" },
  { href: "/contact", label: "Contact" },
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
] as const;

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-surface">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-5 py-12 sm:px-6 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-col gap-3">
          <Logo size={32} />
          <p className="text-sm text-text-muted">{SITE.domain}</p>
          {/* The one door for shop owners (2026-12-25). */}
          <Link
            href={STORE_START_PATH}
            className="group flex flex-col gap-0.5 rounded-[var(--radius-control)]"
          >
            <span className="text-sm font-semibold text-text-primary group-hover:text-accent">
              {RUN_A_STORE}
            </span>
            <span className="text-xs text-text-muted">{GET_SET_UP}</span>
          </Link>
        </div>

        <nav
          aria-label="Footer"
          className="flex flex-wrap items-center gap-x-6 gap-y-3"
        >
          {FOOTER_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="rounded-[var(--radius-control)] text-sm text-text-secondary transition-colors duration-[var(--duration-base)] hover:text-text-primary"
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </div>

      <div className="border-t border-border/60">
        <div className="mx-auto w-full max-w-6xl px-5 py-6 sm:px-6">
          <p className="text-xs leading-relaxed text-text-muted">
            &copy; {new Date().getFullYear()} {SITE.name}. All rights reserved. One
            Piece Card Game and all other trading card game names, logos and card images
            are trademarks of their respective owners. {SITE.name} is not affiliated
            with, endorsed by, or sponsored by any trading card game publisher.
          </p>
        </div>
      </div>
    </footer>
  );
}
