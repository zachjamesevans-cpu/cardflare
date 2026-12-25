import { SITE } from "@/lib/site";
import { CLAIM_APPROVED_BODY } from "@/lib/stores/store-start-copy";
import type { EmailMessage } from "./client";
import { escapeHtml } from "./palette";
import {
  emailButton,
  emailFooter,
  emailHeadline,
  emailLink,
  emailParagraph,
  emailPerks,
  emailShell,
  emailTicket,
  perksText,
} from "./store-gift";

/**
 * The two emails of the store signup flow (2026-12-25), next to the
 * invitation (store-invite.ts) and drawn from the same pieces: a lime
 * headline, one big button.
 *
 *   storeClaimApprovedEmail  "You're in." A claim was approved, by an
 *                            admin or by a proven address at the shop's
 *                            own domain. The button goes into setup.
 *   storeClaimCodeEmail      the six digits that prove a claimant's
 *                            address really is theirs, when it is at the
 *                            shop's own domain.
 */

const REPLY_FOOTER = "Not expecting this? Reply and let us know.";

export function storeClaimApprovedEmail(
  storeName: string,
  to: string,
  origin: string,
  /**
   * Where the button goes. A setup link that signs them in when the
   * claimant had no account (minted by `generateSetupLink`); the setup
   * wizard itself when they claimed signed in.
   */
  link: string,
  /** True when the link is a one-time sign-in link, which expires. */
  oneTime: boolean,
): EmailMessage {
  const name = escapeHtml(storeName);
  const subject = `You're in: ${storeName} is yours on ${SITE.name}`;
  const storeLine = `${name} is yours on ${SITE.name}.`;
  const lead = `${CLAIM_APPROVED_BODY} Your page, your counter code and your first night take about five minutes, and every step can wait.`;
  const resetUrl = `${origin}/login/reset`;
  const followUp = oneTime
    ? `The button signs you in once and expires after a while. If it has, use ${emailLink(resetUrl, `${SITE.domain}/login/reset`)} with this address and we will send a fresh one.`
    : `Sign in with this address if you are asked. Your store is waiting in the console at ${emailLink(`${origin}/store`, `${SITE.domain}/store`)}.`;

  const html = emailShell(
    origin,
    `${emailHeadline("You're in.", storeLine)}
      ${emailParagraph(escapeHtml(lead), "0 0 24px")}
      ${emailPerks("lgs")}
      ${emailButton(link, "Set up your shop")}
      ${emailParagraph(followUp, "0 0 24px")}
      ${emailFooter(REPLY_FOOTER)}`,
  );

  const text = [
    "You're in.",
    `${storeName} is yours on ${SITE.name}.`,
    "",
    lead,
    "",
    ...perksText("lgs"),
    "",
    `Set up your shop: ${link}`,
    "",
    oneTime
      ? `That link expires after a while. If it has, ask for a fresh one at ${resetUrl}`
      : `Sign in with this address if you are asked: ${origin}/store`,
    "",
    "---",
    REPLY_FOOTER,
  ].join("\n");

  return { to, subject, html, text };
}

export function storeClaimCodeEmail(
  storeName: string,
  to: string,
  origin: string,
  code: string,
): EmailMessage {
  const name = escapeHtml(storeName);
  const subject = `${code} is your ${SITE.name} code for ${storeName}`;
  const lead =
    "Your address is at the shop's own website, so this code is all it takes to prove it. Type it on the page you just left and the shop is yours.";

  const html = emailShell(
    origin,
    `${emailHeadline("Nearly there.", `Claiming ${name}`)}
      ${emailParagraph(escapeHtml(lead), "0 0 24px")}
      ${emailTicket({
        label: "Your code",
        big: escapeHtml(code),
        line: "Works once, for a little while.",
        terms: "Never share it. Nobody at cardflare will ask you for it.",
      })}
      ${emailFooter(`Did not ask for this? Ignore it; nothing changes without the code. ${REPLY_FOOTER}`)}`,
  );

  const text = [
    "Nearly there.",
    `Claiming ${storeName}`,
    "",
    lead,
    "",
    `Your code: ${code}`,
    "",
    "Works once, for a little while. Never share it.",
    "",
    "---",
    "Did not ask for this? Ignore it; nothing changes without the code.",
  ].join("\n");

  return { to, subject, html, text };
}
