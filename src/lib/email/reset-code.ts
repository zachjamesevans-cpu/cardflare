import { SITE } from "@/lib/site";
import type { EmailMessage } from "./client";

/**
 * The six-digit code that resets a password inside the app (2026-12-23,
 * the founder: "we need to have password reset built into the app and not
 * redirect them to the website"). Typed back into the app's Forgot
 * password screen, with the new password, and the phone is signed in.
 * Same look as the sign-in link email (setup-link.ts).
 */
const COLOR = {
  canvas: "#0e1116",
  surface: "#111710",
  border: "#242d22",
  accent: "#cefc84",
  textPrimary: "#f2f5f7",
  textSecondary: "#bcc4b8",
  textMuted: "#8a9386",
};

export function resetCodeEmail(to: string, code: string): EmailMessage {
  const subject = `${code} is your ${SITE.name} code`;

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background-color:${COLOR.canvas};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">
    <div style="max-width:520px;margin:0 auto;background-color:${COLOR.surface};border:1px solid ${COLOR.border};border-radius:16px;padding:32px;">
      <p style="margin:0 0 24px;font-size:20px;font-weight:700;color:${COLOR.accent};">
        ${SITE.name}
      </p>
      <p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:${COLOR.textSecondary};">
        Your code to reset your password:
      </p>
      <p style="margin:0 0 24px;font-size:36px;font-weight:800;letter-spacing:8px;color:${COLOR.textPrimary};">
        ${code}
      </p>
      <p style="margin:0;padding-top:24px;border-top:1px solid ${COLOR.border};font-size:13px;line-height:1.6;color:${COLOR.textMuted};">
        Type it into the app with your new password. Did not ask for this? Ignore it;
        nothing changes.
      </p>
    </div>
  </body>
</html>`;

  const text = [
    "Your code to reset your password:",
    "",
    code,
    "",
    "Type it into the app with your new password.",
    "Did not ask for this? Ignore it; nothing changes.",
  ].join("\n");

  return { to, subject, html, text };
}
