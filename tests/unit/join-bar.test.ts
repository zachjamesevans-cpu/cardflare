import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

/* The wordmark is a static image import; what it draws is not the
   point here, only whether the bar draws it. */
vi.mock("@/components/brand/logo", () => ({
  Logo: () => createElement("span", { "data-logo": "" }, "cardflare"),
}));

const { JoinBar, joinHref, JOIN_BUTTON, JOIN_LINE_END, JOIN_LINE_START } =
  await import("@/components/marketing/join-bar");

/**
 * The website before sign-in sells what cardflare is (2026-12-16). A
 * shared binder, profile or store is how most people arrive, so a
 * signed-out visitor gets a slim bar on top: the homepage's line and
 * "Join free", which comes back to the page they were on. An account
 * never sees it. And on a wide screen the sign-in and sign-up forms
 * get the homepage's art beside them, never on a phone.
 */

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const USER = { id: "u1", email: "player@example.com" };

const render = (viewer: unknown, path: string, wordmark?: boolean) =>
  renderToStaticMarkup(
    createElement(JoinBar, { viewer: viewer as never, path, wordmark }),
  );

describe("the JoinBar", () => {
  it("renders for a signed-out viewer, with the homepage's line", () => {
    const html = render({ kind: "anonymous" }, "/b/AB12CD34");
    expect(html).toContain(JOIN_LINE_START);
    expect(html).toContain(JOIN_LINE_END);
    expect(`${JOIN_LINE_START} ${JOIN_LINE_END}`).toBe(
      "Find the card. Make the trade.",
    );
    expect(html).toContain(`>${JOIN_BUTTON}</a>`);
    expect(JOIN_BUTTON).toBe("Join free");
    expect(html).toContain("data-logo");
  });

  it("renders nothing for anyone signed in", () => {
    for (const viewer of [
      { kind: "player", user: USER, playerId: "p1" },
      { kind: "admin", user: USER, storeIds: [], storeRoles: {} },
      { kind: "store", user: USER, storeIds: ["s1"], storeRoles: {} },
      { kind: "unaffiliated", user: USER },
    ]) {
      expect(render(viewer, "/b/AB12CD34")).toBe("");
    }
  });

  it("sends sign-up back to the page's own path, the /p and /s way", () => {
    expect(joinHref("/b/AB12CD34")).toBe("/signup?next=%2Fb%2FAB12CD34");
    const html = render({ kind: "anonymous" }, "/s/store-1");
    expect(html).toContain('href="/signup?next=%2Fs%2Fstore-1"');
  });

  it("is a 44px tap target, and leaves the wordmark out on request", () => {
    const source = read("src/components/marketing/join-bar.tsx");
    expect(source).toContain('buttonStyles("primary", "md")');
    expect(source).toContain("min-h-11");
    expect(render({ kind: "anonymous" }, "/p/p1", false)).not.toContain("data-logo");
  });
});

describe("where the JoinBar stands", () => {
  it("tops the shared binder link, with that link as next", () => {
    expect(read("src/app/b/[binderId]/page.tsx")).toContain("joinPath={`/b/${link}`}");
    expect(read("src/components/binder/public-binder.tsx")).toContain(
      "{joinPath && <JoinBar viewer={viewer} path={joinPath} wordmark={false} />}",
    );
  });

  it("tops a shared profile and a store page too, so the three read alike", () => {
    expect(read("src/app/p/[playerId]/page.tsx")).toContain(
      "<JoinBar viewer={viewer} path={`/p/${playerId}`} wordmark={false} />",
    );
    expect(read("src/app/s/[storeId]/page.tsx")).toContain(
      "<JoinBar viewer={viewer} path={`/s/${store.storeId}`} />",
    );
  });
});

describe("the art beside sign-in and sign-up", () => {
  const art = read("src/components/marketing/auth-art.tsx");

  it("is the intro's Flare scene under the homepage's line", () => {
    expect(art).toContain('<IntroScene card="post" game="one-piece" />');
    expect(art).toContain("Find the card.");
    expect(art).toContain('<span className="text-accent">Make the trade.</span>');
  });

  it("is hidden below lg, so a phone still opens on the form", () => {
    expect(art).toMatch(/"hidden [^"]*lg:flex/);
    for (const page of ["src/app/login/page.tsx", "src/app/signup/page.tsx"]) {
      const source = read(page);
      expect(source).toMatch(/<AuthArt[ />]/);
      /* The form column keeps its width. */
      expect(source).toContain("flex w-full max-w-md flex-col");
      /* The art comes after the form in the page; CSS moves it left. */
      expect(source.indexOf("<AuthArt")).toBeGreaterThan(source.indexOf("Form next="));
    }
    expect(art).toContain("lg:order-first");
  });
});
