import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Send in every message composer (2026-12-25, the declutter pass):
 * muted and disabled while the box is empty or only spaces, lime once
 * there is something to send. One button per platform, used by every
 * composer, so a new one cannot ship lime-and-dead.
 */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

describe("the button", () => {
  it("is lime only with something to send, on both", () => {
    const web = read("src/components/ui/send-button.tsx");
    expect(web).toContain("empty ? SEND_MUTED : SEND_LIVE");
    expect(web).toContain("disabled={empty || pending || props.disabled}");
    expect(web).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    const app = read("mobile/src/send-button.tsx");
    expect(app).toContain("backgroundColor: live ? colors.accent : colors.elevated");
    expect(app).toContain("disabled={empty || busy}");
    expect(app).toContain("if (empty || running.current) return;");
  });
});

describe("every composer uses it", () => {
  const web: Record<string, string> = {
    "store chat": "src/components/stores/store-chat.tsx",
    "player chat": "src/components/local/message-composer.tsx",
    "first message": "src/components/local/local-screen.tsx",
    "Nearby reply": "src/components/nearby/new-message-composer.tsx",
    "Flare message": "src/components/feed/flare-message.tsx",
    comments: "src/components/feed/post-social.tsx",
    "support thread": "src/components/support/support-thread.tsx",
    "support contact": "src/components/support/contact-form.tsx",
  };
  const app: Record<string, string> = {
    "store chat": "mobile/src/screens/store-chat.tsx",
    "player chat": "mobile/src/screens/thread.tsx",
    "first message": "mobile/src/screens/local.tsx",
    "new message": "mobile/src/screens/new-message.tsx",
    "Flare message": "mobile/src/flare-message-sheet.tsx",
    "post comments": "mobile/src/screens/flare-post.tsx",
    support: "mobile/src/screens/support.tsx",
  };

  it.each(Object.entries(web))("web: %s", (_, path) => {
    expect(read(path)).toMatch(/<SendButton[\s\S]{0,120}empty=\{/);
  });

  it.each(Object.entries(app))("app: %s", (_, path) => {
    const source = read(path);
    expect(source).toMatch(/<SendButton[^>]*empty=\{/);
    expect(source).not.toMatch(/<AsyncButton label="(Send|Post)"/);
  });

  it("keeps the comments sheet's arrow muted while empty", () => {
    const sheet = read("mobile/src/comments-sheet.tsx");
    expect(sheet).toContain("disabled={draft.trim().length === 0}");
    expect(sheet).toContain("backgroundColor: disabled ?");
  });
});
