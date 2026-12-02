import { useState } from "react";
import { View } from "react-native";
import { WebView } from "react-native-webview";

import { API_BASE } from "./config";

/**
 * A cosmetic's uploaded art, drawn in the app.
 *
 * ONE URL, ON OUR OWN ORIGIN, FOR ALL THREE KINDS. That is the whole
 * design, and it replaces the thing that was wrong.
 *
 * The first version built an HTML document as a STRING in the app and
 * handed it to the WebView. It reads as tidy and it is a trap on iOS: a
 * string loaded with no base URL gets an opaque origin, and an
 * opaque-origin document is not a reliable place to fetch an https
 * subresource from. The founder's Haki ring - an SVG, uploaded, working
 * on the website - drew nothing on his phone, and the same markup
 * rendered perfectly when tested in Chromium, which is exactly the
 * shape of a WebKit-only origin problem.
 *
 * So the app no longer invents documents. It points at
 * `/cosmetic-player` on our own origin, and the server draws the art
 * with the same three renderers the website uses: an `<img>` for a
 * drawing, a sandboxed `<iframe>` for markup, a canvas for Rive. One
 * place to be right instead of two that can drift.
 *
 * JAVASCRIPT IS OFF EXCEPT FOR RIVE, and that exception is about whose
 * code runs rather than a relaxation. A .riv file cannot be drawn by a
 * browser at all - it is played by a runtime, and that runtime is
 * script - so it plays on our page, in our bundle, against our copy of
 * the WASM, with the uploaded file handed over as data. A drawing and a
 * page of uploaded markup keep scripting off, and always will.
 */

export interface ArtFile {
  kind: "rive" | "svg" | "html";
  url: string;
  /** Rive only: which artboard, or null for the file's default. */
  artboard?: string | null;
  /** Rive only: which state machine, or null for the file's default. */
  stateMachine?: string | null;
}

/**
 * Our site's origins: the one we are configured with, and the same host
 * with `www.` added or taken away.
 *
 * BECAUSE ONE OF THEM REDIRECTS TO THE OTHER, and that killed a
 * cosmetic in production. `API_BASE` was the apex, `https://cardflare.gg`,
 * and the deployment answers it with a 308 to `https://www.cardflare.gg`.
 * It is `www` now (every API call was paying for that redirect), and the
 * server still stamps art with the apex, so both spellings stay ours.
 * `fetch` does not care - it follows the redirect and every API call in
 * the app works - but a WebView polices NAVIGATION by origin, and the
 * redirect lands on a host that was not on the list. So the founder's
 * profile border loaded nothing at all, while everything else about the
 * app looked perfectly healthy.
 *
 * The server stamps art URLs with `siteUrl()`, which is the apex, so
 * pointing the app at `www` alone moved the mismatch to the other side
 * and would have made `playerUrl` reject our own files. Both spellings
 * of our own host are us. Nothing else is.
 *
 * Still exactly two bare origins, no path and no "/*" - see the
 * whitelist note below, which is load-bearing for a different reason.
 */
export function siteOrigins(): string[] {
  const { protocol, host } = new URL(API_BASE);
  const bare = host.startsWith("www.") ? host.slice(4) : host;

  return [`${protocol}//${bare}`, `${protocol}//www.${bare}`];
}

/**
 * The page that draws this file, or null if the file is not ours.
 *
 * The player takes a PATH on our origin and refuses anything else, so
 * the absolute URL the API hands us is reduced to one here. A file
 * somewhere else draws nothing rather than being pointed at.
 */
export function playerUrl(art: ArtFile, fit?: "fill"): string | null {
  let path: string;
  try {
    /* Seeded art can arrive as "/cosmetics/x.svg" (the customize route
       sends it as stored): that is our own origin, so resolve it there
       rather than drawing nothing. Anything absolute is checked as is. */
    const parsed = new URL(art.url, API_BASE);
    if (!siteOrigins().includes(parsed.origin)) return null;
    path = `${parsed.pathname}${parsed.search}`;
  } catch {
    return null;
  }

  const query = new URLSearchParams({ src: path, kind: art.kind });
  if (art.artboard) query.set("artboard", art.artboard);
  if (art.stateMachine) query.set("machine", art.stateMachine);
  /* A shipped scene or border fills its box and places itself
     (shipped-art.ts); everything else keeps the player's default. */
  if (fit) query.set("fit", fit);

  return `${API_BASE}/cosmetic-player?${query.toString()}`;
}

export function CosmeticFilm({
  art,
  size = 0,
  width = size,
  height = size,
  fit,
  onReady,
  onFailed,
}: {
  art: ArtFile;
  /** A square film: a ring or an aura. */
  size?: number;
  /** A film that is not square: a scene over a block, a border on a card. */
  width?: number;
  height?: number;
  /** "fill" for a drawing that places itself in any box (shipped-art.ts). */
  fit?: "fill";
  /** The page has loaded: whatever stood in for the art can go. */
  onReady?: () => void;
  /** It will not load: keep whatever stands in for it. */
  onFailed?: () => void;
}) {
  const [failed, setFailed] = useState(false);

  const player = playerUrl(art, fit);
  if (failed || !player) return null;

  const fail = () => {
    setFailed(true);
    onFailed?.();
  };

  return (
    <View
      pointerEvents="none"
      style={{ width, height, backgroundColor: "transparent" }}
    >
      <WebView
        source={{ uri: player }}
        /*
         * The containment, and its one exception.
         *
         * OFF for a drawing and for uploaded markup, which is the whole
         * bargain and the same one the website makes with `sandbox` and
         * no `allow-scripts`. ON only for Rive, which cannot be drawn
         * any other way, and only on our own page. Never widen this,
         * and never key it on anything an uploader controls.
         */
        javaScriptEnabled={art.kind === "rive"}
        domStorageEnabled={false}
        /*
         * Transparent, and on iOS that takes BOTH of these. Without
         * `opaque={false}` a WKWebView paints its own white page
         * behind the art, which as a worn ring is a white square over
         * somebody's face.
         */
        opaque={false}
        /*
         * Our ORIGINS - bare, no path, no "/*", and that is load-bearing
         * in a way that shipped broken once. The library compares this
         * list against the URL's EXTRACTED ORIGIN, "https://cardflare.gg",
         * which has no trailing slash - so a pattern ending in "/*"
         * compiles to a regex demanding a slash, matches nothing, and
         * the library's answer to a non-whitelisted URL is not "block":
         * it is Linking.openURL. Tapping Profile tore the founder out
         * of the app into Safari with a cosmetic in a tab.
         *
         * An EMPTY list is the other cliff: it means "deny everything
         * including the page you were asked to show", which is why no
         * ring appeared in the app at all, once.
         *
         * And a list with only ONE of our two spellings is the third,
         * which is why `siteOrigins` exists: the apex 308s to www, a
         * redirect IS a navigation, and the founder's border drew
         * nothing for it. Both spellings of our own host, and nothing
         * fancier on any side.
         */
        originWhitelist={siteOrigins()}
        /*
         * Called for the FIRST load as well as later ones, so it has to
         * say yes to the player and no to wherever a file might try to
         * send the view afterwards. By PREFIX, not equality: iOS may
         * re-serialise the URL's query encoding, and an equality check
         * against our own string would refuse our own page. The
         * player's subresources are not navigations and are not
         * filtered here.
         */
        onShouldStartLoadWithRequest={(request) =>
          siteOrigins().some((origin) =>
            request.url.startsWith(`${origin}/cosmetic-player`),
          ) || request.url === "about:blank"
        }
        scrollEnabled={false}
        overScrollMode="never"
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        /* A cosmetic that will not load is a cosmetic nobody sees, not
           a broken profile: the avatar underneath is already drawn. */
        onError={fail}
        onHttpError={fail}
        onLoadEnd={(event) => {
          if (!event.nativeEvent.loading) onReady?.();
        }}
        androidLayerType="hardware"
        style={{ width, height, backgroundColor: "transparent" }}
        containerStyle={{ backgroundColor: "transparent" }}
      />
    </View>
  );
}
