import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";

import { AnalyticsTracker } from "@/components/analytics-tracker";
import { BACKDROP_SCRIPT, DEFAULT_BACKDROP } from "@/lib/players/backdrop";
import { SITE, siteUrl } from "@/lib/site";
import "./globals.css";

const sans = Inter({
  variable: "--font-brand-sans",
  subsets: ["latin"],
  display: "swap",
});

const mono = JetBrains_Mono({
  variable: "--font-brand-mono",
  subsets: ["latin"],
  display: "swap",
});

/*
 * There is deliberately NO display face any more. Three rounds of
 * matching a font to the founder's wordmark art ended with him
 * supplying the art itself ("Just put this everywhere", 2026-08-25),
 * so the name is drawn as his image - see components/brand/logo.tsx -
 * and no font can drift from it.
 */

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: {
    default: `${SITE.name} | ${SITE.title}`,
    template: `%s | ${SITE.name}`,
  },
  description: SITE.description,
  applicationName: SITE.name,
  /*
   * Only what is true of every page. A canonical address or a preview title
   * here is inherited by every page that does not set its own, which made
   * each of them claim to be the homepage. With no title given, Next fills
   * the preview from the page's own; public pages say more (pageMeta).
   */
  openGraph: { type: "website", siteName: SITE.name, locale: "en_US" },
  twitter: { card: "summary_large_image" },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large" },
  },
  category: "technology",
};

export const viewport: Viewport = {
  /* Pure black is the default backdrop (2026-12-26). */
  themeColor: "#000000",
  colorScheme: "dark",
};

export default function RootLayout({
  children,
  modal,
}: Readonly<{
  children: React.ReactNode;
  /* A card opened over the page (src/app/@modal). */
  modal: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      data-backdrop={DEFAULT_BACKDROP}
      className={`${sans.variable} ${mono.variable} h-full antialiased`}
      // The head script below may clear data-backdrop before React hydrates.
      suppressHydrationWarning
    >
      <head>
        {/* The player's green-black choice, before the first paint
            (lib/players/backdrop.ts). */}
        <script dangerouslySetInnerHTML={{ __html: BACKDROP_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-100 focus:rounded-[var(--radius-control)] focus:bg-accent focus:px-4 focus:py-2 focus:font-semibold focus:text-accent-contrast"
        >
          Skip to content
        </a>
        {children}
        {modal}
        <AnalyticsTracker />
      </body>
    </html>
  );
}
