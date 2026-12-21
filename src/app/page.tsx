import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { FinalCta } from "@/components/marketing/final-cta";
import { Hero } from "@/components/marketing/hero";
import { HowItWorks } from "@/components/marketing/how-it-works";
import { Pricing } from "@/components/marketing/pricing";
import { UltraBand } from "@/components/marketing/ultra-band";
import { pageMeta } from "@/lib/page-meta";
import { SITE, siteUrl } from "@/lib/site";

export const metadata = pageMeta(
  "/",
  `${SITE.name} | ${SITE.title}`,
  SITE.description,
  { whole: true },
);

/**
 * Organization + WebSite structured data. Kept minimal and truthful: no
 * aggregate ratings, no product claims, no fabricated social profiles.
 */
function StructuredData() {
  const origin = siteUrl();
  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${origin}/#organization`,
        name: SITE.name,
        url: origin,
        logo: `${origin}/brand/cardflare-mark.png`,
        description: SITE.description,
      },
      {
        "@type": "WebSite",
        "@id": `${origin}/#website`,
        name: SITE.name,
        url: origin,
        description: SITE.description,
        publisher: { "@id": `${origin}/#organization` },
        inLanguage: "en-US",
      },
    ],
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(graph) }}
    />
  );
}

export default function HomePage() {
  return (
    <>
      <StructuredData />
      <SiteHeader />

      <main id="main" className="flex-1">
        {/*
         * Players first, then stores (the founder's website pass,
         * 2026-12-16). The hero says where the card is, How it works is
         * the app's own five intro cards, and the store's television
         * keeps its full size below them. The players and vendors cards
         * went: the hero and the Max pricing tile are those doors, and
         * the founder's rule for this page is "a third door to the
         * same page is noise".
         */}
        <Hero />
        <HowItWorks />
        <UltraBand />
        <Pricing />
        <FinalCta />
      </main>

      <SiteFooter />
    </>
  );
}
