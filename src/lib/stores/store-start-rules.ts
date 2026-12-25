/**
 * The rules behind the store signup flow (/stores/start), kept free of
 * server imports so every one of them is unit-testable.
 *
 * Two questions live here. When may a claim approve itself? And when is
 * a shop somebody is about to add probably one we already list?
 */

/**
 * Addresses anybody can get for free. An owner on gmail is real and
 * common, but an address there proves nothing about which shop it runs,
 * so it never approves a claim by itself (an admin still reads it).
 * Matched on the registrable domain, and for the big families on any
 * country ending (yahoo.co.uk, hotmail.fr, gmx.de).
 */
const FREE_MAIL = new Set([
  "gmail.com",
  "googlemail.com",
  "outlook.com",
  "live.com",
  "msn.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "aol.com",
  "proton.me",
  "protonmail.com",
  "protonmail.ch",
  "pm.me",
  "mail.com",
  "zoho.com",
  "fastmail.com",
  "hey.com",
  "duck.com",
  "privaterelay.appleid.com",
  "comcast.net",
  "att.net",
  "verizon.net",
  "sbcglobal.net",
]);

const FREE_MAIL_FAMILIES = [
  "yahoo",
  "hotmail",
  "outlook",
  "live",
  "gmx",
  "yandex",
  "aol",
];

/**
 * Places a shop's "website" is often a page on somebody else's service.
 * An address at facebook.com does not run the shop whose Facebook page
 * is listed, so a website on one of these never approves a claim.
 */
const SHARED_HOSTS = new Set([
  "facebook.com",
  "instagram.com",
  "linktr.ee",
  "square.site",
  "squareup.com",
  "wixsite.com",
  "wix.com",
  "myshopify.com",
  "shopify.com",
  "business.site",
  "google.com",
  "etsy.com",
  "ebay.com",
  "tcgplayer.com",
  "weebly.com",
  "wordpress.com",
  "blogspot.com",
  "carrd.co",
  "godaddysites.com",
]);

/**
 * Public suffixes of two labels, the common ones. Not the whole Public
 * Suffix List: a shop's domain under a suffix missing from here is read
 * one label too short, which can only make a match FAIL (the admin then
 * reads it), never pass where it should not, because both sides are cut
 * the same way.
 */
const TWO_LABEL_SUFFIXES = new Set([
  "co.uk",
  "org.uk",
  "me.uk",
  "ltd.uk",
  "plc.uk",
  "ac.uk",
  "com.au",
  "net.au",
  "org.au",
  "co.nz",
  "net.nz",
  "org.nz",
  "co.jp",
  "ne.jp",
  "com.br",
  "com.mx",
  "co.za",
  "com.sg",
  "com.hk",
  "co.in",
  "com.cn",
  "co.kr",
  "com.tw",
  "com.ar",
  "co.il",
  "com.tr",
  "com.ph",
  "com.my",
]);

/** A host's registrable domain: `shop.mail.moxvalley.co.uk` -> `moxvalley.co.uk`. */
export function registrableDomain(host: string): string | null {
  const clean = host
    .trim()
    .toLowerCase()
    .replace(/\.$/, "")
    .replace(/^www\./, "");
  if (!clean || !/^[a-z0-9.-]+$/.test(clean) || !clean.includes(".")) return null;

  const labels = clean.split(".").filter(Boolean);
  if (labels.length < 2) return null;

  const lastTwo = labels.slice(-2).join(".");
  if (TWO_LABEL_SUFFIXES.has(lastTwo)) {
    return labels.length >= 3 ? labels.slice(-3).join(".") : null;
  }
  return lastTwo;
}

/** The host of a stored website, which may or may not carry a scheme. */
export function websiteHost(website: string): string | null {
  const host = website
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, "")
    .split(/[/?#]/)[0]
    .split("@")
    .pop()
    ?.split(":")[0];
  return host || null;
}

/** The domain after the "@", or null when there is not one. */
export function emailDomain(email: string): string | null {
  const at = email.lastIndexOf("@");
  if (at < 1) return null;
  return registrableDomain(email.slice(at + 1));
}

export function isFreeMailDomain(domain: string): boolean {
  if (FREE_MAIL.has(domain)) return true;
  const first = domain.split(".")[0];
  return FREE_MAIL_FAMILIES.includes(first);
}

/**
 * Is this address at the shop's own website's registrable domain, in a
 * way that may approve a claim with no human in the loop?
 *
 * `www.` and subdomains on either side do not matter
 * (dana@mail.moxvalley.com runs https://www.moxvalley.com). A free-mail
 * domain never counts, and nor does a website hosted on a shared
 * service.
 */
export function domainMatchApproves(email: string, website: string | null): boolean {
  if (!website) return false;

  const inbox = emailDomain(email);
  const host = websiteHost(website);
  const site = host ? registrableDomain(host) : null;
  if (!inbox || !site) return false;

  if (isFreeMailDomain(inbox)) return false;
  if (SHARED_HOSTS.has(site)) return false;

  return inbox === site;
}

/** The parts of a Supabase user this needs, so a test can hand one in. */
export interface IdentityLike {
  provider: string;
  identity_data?: Record<string, unknown> | null;
}

/**
 * Whether the account's email address is PROVEN to be its holder's.
 *
 * Accounts made with a password here are created confirmed (no email
 * round trip), so "confirmed" alone proves nothing about the inbox. An
 * Apple or Google identity whose own verified address is the account's
 * does: those providers checked it. Anyone else proves it with the code
 * we email (see `store-start.ts`).
 */
export function emailIsProven(user: {
  email?: string | null;
  identities?: IdentityLike[] | null;
}): boolean {
  const email = user.email?.trim().toLowerCase();
  if (!email) return false;

  return (user.identities ?? []).some((identity) => {
    if (identity.provider !== "google" && identity.provider !== "apple") return false;
    const data = identity.identity_data ?? {};
    const theirs =
      typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
    const verified = data.email_verified;
    return theirs === email && verified !== false && verified !== "false";
  });
}

/* ------------------------------------------------------------------ */
/* Is this shop already listed?                                        */
/* ------------------------------------------------------------------ */

/** Words in a shop's name that say what kind of place it is, not which. */
const GENERIC_WORDS = new Set([
  "the",
  "and",
  "of",
  "a",
  "games",
  "game",
  "gaming",
  "cards",
  "card",
  "comics",
  "comic",
  "hobby",
  "hobbies",
  "shop",
  "store",
  "co",
  "company",
  "llc",
  "inc",
  "ltd",
  "tcg",
  "collectibles",
]);

/** A name reduced to the words that tell one shop from another. */
export function nameTokens(name: string): string[] {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/['’]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 0 && !GENERIC_WORDS.has(word));
}

/**
 * Do two shop names look like the same shop?
 *
 * "Mox Valley Games" and "Mox Valley" do; "Dragon's Lair Comics &
 * Games" and "Dragons Lair" do; "Mox Valley" and "Mox Boxing" do not.
 */
export function namesLookAlike(a: string, b: string): boolean {
  const left = nameTokens(a);
  const right = nameTokens(b);
  if (left.length === 0 || right.length === 0) {
    return a.trim().toLowerCase() === b.trim().toLowerCase();
  }

  const joinedLeft = left.join("");
  const joinedRight = right.join("");
  if (joinedLeft === joinedRight) return true;

  const shorter = joinedLeft.length <= joinedRight.length ? joinedLeft : joinedRight;
  const longer = shorter === joinedLeft ? joinedRight : joinedLeft;
  if (shorter.length >= 4 && longer.includes(shorter)) return true;

  const setLeft = new Set(left);
  const setRight = new Set(right);
  const shared = [...setLeft].filter((word) => setRight.has(word)).length;
  const union = new Set([...setLeft, ...setRight]).size;
  return union > 0 && shared / union >= 0.6;
}

/** Cities compared loosely: case, accents and "St." do not matter. */
export function citiesMatch(a: string | null, b: string | null): boolean {
  if (!a || !b) return true;
  const clean = (value: string) =>
    value
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/\bst\b\.?/g, "saint")
      .replace(/[^a-z0-9]/g, "");
  return clean(a) === clean(b);
}

/** The one word worth searching the directory for: the longest distinctive one. */
export function searchWordFor(name: string): string | null {
  const tokens = nameTokens(name).sort((x, y) => y.length - x.length);
  return tokens[0] && tokens[0].length >= 3 ? tokens[0] : null;
}
