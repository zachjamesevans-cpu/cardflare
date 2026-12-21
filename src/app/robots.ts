import type { MetadataRoute } from "next";

import { siteUrl } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Signed-in areas. Each already sends `noindex`; this stops crawlers
      // spending time on routes that will only redirect them to sign in.
      //
      // Not "/p/", "/s/", "/b/" or "/cards/": those are the links people share, and a
      // chat app that may not fetch the page cannot draw its preview. They
      // stay out of search by the `noindex` on the page, which a crawler
      // has to be let in to read.
      disallow: [
        "/admin",
        "/store",
        "/profile",
        "/login",
        "/welcome",
        "/auth/",
        "/join",
        "/e/",
        // Nothing here is a page.
        "/api/",
      ],
    },
    sitemap: `${siteUrl()}/sitemap.xml`,
    host: siteUrl(),
  };
}
