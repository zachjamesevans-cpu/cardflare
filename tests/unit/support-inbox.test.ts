import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  INBOX_TABS,
  QUEUE_NAME,
  queueFor,
  SUPPORT_REASONS,
} from "@/lib/support/support-copy";

/**
 * CardFlare Support (2026-11-29). The founder: "inbox, support,
 * suggestions ... when I message someone from support, it'll show up as
 * CardFlare Support", "CardFlare Team" for suggestions, "a way to resolve
 * it", access as "a checkbox on their profile" in the admin panel, and
 * Contact us inside the app rather than a browser window.
 */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

describe("where a message goes", () => {
  it("sends suggestions to Suggestions and everything else to Support", () => {
    expect(queueFor("suggestion")).toBe("suggestions");
    for (const reason of ["bug", "trade", "person", "account", "other"]) {
      expect(queueFor(reason)).toBe("support");
    }
    expect(SUPPORT_REASONS.map((entry) => entry.id)).toEqual([
      "suggestion",
      "bug",
      "trade",
      "person",
      "account",
      "other",
    ]);
  });

  it("answers as CardFlare Support or CardFlare Team, never a person", () => {
    expect(QUEUE_NAME).toEqual({
      support: "CardFlare Support",
      suggestions: "CardFlare Team",
    });
    const server = read("src/lib/support/support.ts");
    /* A player's view names the queue; only staff see who replied. */
    expect(server).toMatch(/author: row\.from_staff\s*\?\s*forStaff/);
    expect(server).toContain("context: forStaff ? row.context : null,");
  });

  it("has three tabs for staff: Inbox, Support, Suggestions", () => {
    expect(INBOX_TABS.map((tab) => tab.label)).toEqual([
      "Inbox",
      "Support",
      "Suggestions",
    ]);
  });

  it("is word for word the same on both platforms", () => {
    expect(read("mobile/src/support-copy.ts")).toBe(
      read("src/lib/support/support-copy.ts"),
    );
  });
});

describe("who may answer", () => {
  it("is set by an admin, and every staff read and write checks it", () => {
    const actions = read("src/lib/support/support-actions.ts");
    expect(actions).toContain(
      'if ((await getViewer()).kind !== "admin") return { ok: false };',
    );
    expect(read("src/app/admin/players/[id]/page.tsx")).toContain(
      "<SupportAccessToggle",
    );
    const server = read("src/lib/support/support.ts");
    for (const fn of ["staffQueue", "staffThread", "staffReply", "setResolved"]) {
      const at = server.indexOf(`export async function ${fn}(`);
      expect(server.slice(at, at + 400), fn).toContain(
        "if (!(await hasSupportAccess(staffId)))",
      );
    }
  });

  it("can be resolved, and a player writing again opens it", () => {
    const server = read("src/lib/support/support.ts");
    expect(server).toMatch(
      /status: "open",\s*last_message_at: now,\s*resolved_at: null/,
    );
    expect(read("supabase/migrations/20261130090000_support_inbox.sql")).toContain(
      "check (status in ('open', 'resolved'))",
    );
  });
});

describe("getting in touch", () => {
  it("opens Contact us inside the app and the website, not a browser", () => {
    expect(read("mobile/src/screens/settings.tsx")).toContain(
      'onPress={() => navigation.navigate("ContactUs")}',
    );
    expect(read("src/app/profile/settings/settings-content.tsx")).toContain(
      '{ href: "/support", label: "Contact us" }',
    );
  });

  it("drops every report into the Support inbox too", () => {
    expect(read("src/lib/players/safety.ts")).toContain(
      'await writeIn(reporterId, { queue: "support", reason: "report", body: said });',
    );
  });

  it("puts the switcher and the conversations in Messages on both platforms", () => {
    expect(read("mobile/src/screens/local.tsx")).toContain("<SupportTabs");
    expect(read("mobile/src/screens/local.tsx")).toContain("<MySupportRows");
    expect(read("src/app/local/page.tsx")).toContain("<SupportTabs");
    expect(read("src/app/local/page.tsx")).toContain("<MySupportRows rows={mine} />");
  });
});

describe("the chat, Instagram's way (2026-12-01)", () => {
  it("shows who you are talking to by face, cardflare as a green heart", () => {
    const app = read("mobile/src/screens/support.tsx");
    expect(app).toContain("<CardFlareFace size={30} />");
    expect(read("mobile/src/support.tsx")).toContain('<Ionicons name="heart"');
    expect(read("src/components/support/support-rows.tsx")).toContain("<Heart");
  });

  it("labels the bubbles for staff only: no 'You', no reason for a player", () => {
    expect(read("mobile/src/screens/support.tsx")).toMatch(
      /\{staff \? \(\s*<Text style=\{\{ color: colors\.textMuted, fontSize: 11 \}\}>/,
    );
    expect(read("src/components/support/support-thread.tsx")).toContain(
      '{mode.kind === "staff" && (',
    );
  });

  it("keeps the message box clear of the home indicator", () => {
    expect(read("mobile/src/screens/support.tsx")).toContain(
      "paddingBottom: gutter + insets.bottom,",
    );
  });
});

describe("resolving (2026-12-01)", () => {
  it("is felt: a tap when pressed, success when the server agrees", () => {
    const app = read("mobile/src/screens/support.tsx");
    const toggle = app.slice(app.indexOf("const toggleResolved"));
    expect(toggle).toContain("Haptics.impactAsync(");
    expect(toggle).toContain("Haptics.NotificationFeedbackType.Success");
  });
});
