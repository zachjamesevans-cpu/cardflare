import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { bareUrl, scrubCrumb, scrubReport } from "../../mobile/src/crash-scrub";

/**
 * Crash reports: off until a key is set outside the repo, and carrying
 * nothing about a person when it is.
 */

const ROOT = resolve(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(resolve(ROOT, path), "utf8");

describe("what a report carries", () => {
  it("cuts every address at its question", () => {
    expect(bareUrl("https://cardflare.gg/api/v1/feed?lat=33.7&lng=-84.4")).toBe(
      "https://cardflare.gg/api/v1/feed",
    );
    expect(
      scrubCrumb({
        category: "http",
        message: "GET https://cardflare.gg/api/v1/cards?q=luffy 200",
        data: {
          url: "https://cardflare.gg/api/v1/cards?q=luffy",
          "http.query": "q=luffy",
          status_code: 200,
        },
      }),
    ).toEqual({
      category: "http",
      message: "GET https://cardflare.gg/api/v1/cards 200",
      data: { url: "https://cardflare.gg/api/v1/cards", status_code: 200 },
    });
  });

  it("leaves console lines out", () => {
    expect(scrubCrumb({ category: "console", message: "maya@example.com" })).toBeNull();
  });

  it("keeps the install's id and nothing else of the person or the phone's name", () => {
    const report = scrubReport({
      user: { id: "install-1", email: "maya@example.com", ip_address: "10.0.0.1" },
      server_name: "Maya's iPhone",
      request: { url: "https://cardflare.gg/x?y=1" },
      contexts: { device: { name: "Maya's iPhone", model: "iPhone16,1" } },
      breadcrumbs: [{ category: "console", message: "hi" }, { category: "navigation" }],
      exception: { values: [{ value: "Failed: https://cardflare.gg/x?code=1" }] },
    });
    expect(report).toEqual({
      user: { id: "install-1" },
      contexts: { device: { model: "iPhone16,1" } },
      breadcrumbs: [{ category: "navigation" }],
      exception: { values: [{ value: "Failed: https://cardflare.gg/x" }] },
    });
  });

  it("goes through both on the way out", () => {
    const source = read("mobile/src/crash-reports.ts");
    expect(source).toContain("beforeBreadcrumb");
    expect(source).toContain("scrubCrumb(");
    expect(source).toContain("beforeSend");
    expect(source).toContain("scrubReport(");
    expect(source).toContain("sendDefaultPii: false");
  });
});

describe("where the key comes from", () => {
  const config = createRequire(import.meta.url)(
    resolve(ROOT, "mobile/app.config.js"),
  ) as (input: { config: Record<string, unknown> }) => {
    extra: Record<string, unknown>;
  };
  const before = process.env.EXPO_PUBLIC_SENTRY_DSN;
  afterEach(() => {
    if (before === undefined) delete process.env.EXPO_PUBLIC_SENTRY_DSN;
    else process.env.EXPO_PUBLIC_SENTRY_DSN = before;
  });

  it("copies it from the environment, beside what app.json has", () => {
    process.env.EXPO_PUBLIC_SENTRY_DSN = "https://key@example.invalid/1";
    expect(config({ config: { extra: { apiBase: "x" } } }).extra).toEqual({
      apiBase: "x",
      sentryDsn: "https://key@example.invalid/1",
    });
  });

  it("adds nothing without one, and none is in the repo", () => {
    delete process.env.EXPO_PUBLIC_SENTRY_DSN;
    const base = { extra: { apiBase: "x" } };
    expect(config({ config: base })).toBe(base);
    expect(read("mobile/app.json")).not.toMatch(/ingest\.[a-z.]*sentry\.io/);
  });
});
