import type { Metadata } from "next";

import { SITE } from "@/lib/site";

/**
 * What a public page says about itself to a search engine and to the chat
 * app somebody pastes its link into.
 *
 * The root layout used to say this once for everybody, address included, so
 * every page told Google it was a copy of the homepage and every shared link
 * previewed as the homepage. Now the layout holds only what is true of every
 * page, and a page with something of its own to say calls this.
 *
 * The picture is named here because a page that sets its own `openGraph`
 * replaces the layout's whole, picture and all.
 */
const PICTURE = {
  url: "/opengraph-image",
  width: 1200,
  height: 630,
  alt: `${SITE.name}: ${SITE.tagline}`,
};

export function pageMeta(
  /** The page's own path, "/ultra": its one address, whatever the query says. */
  path: string,
  /** The browser tab's words, before " | cardflare" is added. */
  title: string,
  description: string,
  options: {
    /** The title is whole already: nothing is added after it. */
    whole?: boolean;
    /** Kept out of search. The preview still works: a chat app reads it. */
    noindex?: boolean;
    /** The preview's title, when it should say more than the tab does. */
    previewTitle?: string;
  } = {},
): Metadata {
  const preview = options.previewTitle ?? title;

  return {
    title: options.whole ? { absolute: title } : title,
    description,
    alternates: { canonical: path },
    ...(options.noindex ? { robots: { index: false, follow: false } } : {}),
    openGraph: {
      type: "website",
      siteName: SITE.name,
      locale: "en_US",
      url: path,
      title: preview,
      description,
      images: [PICTURE],
    },
    twitter: {
      card: "summary_large_image",
      title: preview,
      description,
      images: [PICTURE],
    },
  };
}
