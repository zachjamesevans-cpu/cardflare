/**
 * What a crash report may carry: what broke and where, never who or what
 * they typed. The SDK's defaults send the network address, cookies,
 * headers, addresses' query strings and request bodies, which for a
 * sign-in is a password (2026-12-21). The privacy page says none of it is
 * sent; the app scrubs its own (mobile/src/crash-scrub.ts).
 */
export const CRASH_PRIVACY = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [],
  urlQueryParams: false,
  stackFrameVariables: false,
};
