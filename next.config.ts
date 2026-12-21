import type { NextConfig } from "next";

/**
 * Headers every response carries.
 *
 * The site sent none before launch. These are the ones with no
 * trade-off: they stop a browser sniffing a response into a script,
 * stop the site being framed by someone else's page, keep the full
 * URL out of the Referer sent to card-art hosts, and tell browsers
 * this origin never uses the camera or microphone from a web page.
 * Geolocation stays available to the site itself for Local, off today.
 *
 * No Content-Security-Policy yet: Next's inline scripts, Rive's WASM
 * and the card-art hosts each need an allowance, and a wrong one
 * breaks pages silently. That is a deliberate round of its own, after
 * launch, with a report-only pass first. Strict-Transport-Security is
 * set by the host in front of us for the custom domain.
 */
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(self), payment=()",
  },
];

/** OpenCV's files: its package.json (which require resolves through) and its one build. */
const OPENCV = [
  "./node_modules/@techstark/opencv-js/package.json",
  "./node_modules/@techstark/opencv-js/dist/opencv.js",
];

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      /*
       * A picture posted to a Server Action. Next's default is one
       * megabyte, and a cover banner may legitimately be two: the
       * cropper's ceiling is AVATAR_MAX_BYTES, and a browser that cannot
       * decode the photo sends the original so the server can say why.
       * Over the limit, the request died before any message came back;
       * the founder saw a cover that "never updates or saves". Four is
       * under the host's own ceiling of four and a half.
       */
      bodySizeLimit: "4mb",
    },
  },

  /**
   * Loaded from node_modules at run time rather than bundled. OpenCV's
   * WebAssembly build (the binder-page scanner's eyes, page-vision.ts)
   * is one ten-megabyte file; bundling it would slow every build and
   * gains nothing, since only the page scan route ever loads it.
   */
  serverExternalPackages: ["@techstark/opencv-js"],

  /**
   * What the server bundle leaves out.
   *
   * Vercel stores every deployment's server files, and the free plan
   * caps that at 10 GB across all deployments ever made. sharp ships
   * three builds of libvips and this tracer copied all three into
   * every route: the glibc one Vercel runs, a musl one for Alpine
   * containers, and a WebAssembly fallback. The last two are forty
   * megabytes of dead weight per deployment. The glibc build stays;
   * the pin test in tests/unit/native-modules.test.ts holds it.
   */
  /**
   * OpenCV is loaded with a require the tracer cannot follow, so the
   * routes that read binder pages carry it by name: the app's page
   * route, the binder pages whose Server Actions send and check pages,
   * and the admin's scanner bench. No other route pays its ten megabytes.
   */
  outputFileTracingIncludes: {
    "/api/v1/scans/pages": OPENCV,
    /* The sample page is cut by OpenCV and read from its own file. */
    "/api/v1/cards/scan/demo": [...OPENCV, "./public/scan-demo/**"],
    "/profile/binder": OPENCV,
    "/profile/binders/*": OPENCV,
    "/admin/scanner": OPENCV,
  },
  outputFileTracingExcludes: {
    "*": [
      "node_modules/@img/sharp-libvips-linuxmusl-x64/**",
      "node_modules/@img/sharp-linuxmusl-x64/**",
      "node_modules/@img/sharp-wasm32/**",
      "node_modules/@emnapi/**",
    ],
  },
  async headers() {
    return [{ source: "/(.*)", headers: SECURITY_HEADERS }];
  },
  images: {
    /**
     * Hosts whose card artwork may be optimised and served.
     *
     * An explicit allow-list, never a wildcard: `remotePatterns` is what stops
     * Next's image optimiser being used as an open proxy for arbitrary URLs.
     * Kept in step with ALLOWED_IMAGE_HOSTS in src/lib/cards/images.ts, which
     * re-checks the same thing before rendering.
     *
     * Listing a host permits nothing on its own. Artwork also needs the
     * provider to have supplied the URL, and NEXT_PUBLIC_ENABLE_CARD_IMAGES to
     * be true.
     */
    remotePatterns: [{ protocol: "https", hostname: "images.scrydex.com" }],
    /**
     * A resized card picture is kept a month, not Next's four hours: a
     * printing's picture does not change, and each re-read was a slow
     * first look for somebody. Pictures cost no Scrydex credits, so this
     * is for speed; copying them into Supabase would save nothing.
     * Profile pictures are served as they are and never come through here.
     */
    minimumCacheTTL: 31 * 24 * 60 * 60,
  },
};

export default nextConfig;
