import {
  createPrivateKey,
  createSign,
  createVerify,
  generateKeyPairSync,
} from "node:crypto";

import { describe, expect, it } from "vitest";

import { normalizeApplePrivateKey } from "@/lib/billing/apple";

/**
 * Build 121: every TestFlight purchase was paid at Apple but never
 * confirmed, because the server could not read its App Store key
 * (ERR_OSSL_UNSUPPORTED). The key is whatever was pasted into Vercel,
 * so every shape a paste produces must come back as a key that signs.
 */
describe("the App Store key, however it was pasted", () => {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const body = pem
    .replace(/-----(BEGIN|END) PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");

  const pastes: Record<string, string> = {
    "as downloaded": pem,
    "with literal \\n": pem.trim().replace(/\n/g, "\\n"),
    "in quotes": `"${pem.trim().replace(/\n/g, "\\n")}"`,
    "on one line with spaces": pem.trim().replace(/\n/g, " "),
    "without BEGIN/END": body,
    "body broken over lines, no header": body.match(/.{1,64}/g)!.join("\n"),
    "base64 of the whole file": Buffer.from(pem).toString("base64"),
    "with stray whitespace": `\n\n  ${pem}  \n`,
  };

  for (const [name, raw] of Object.entries(pastes)) {
    it(`signs when pasted ${name}`, () => {
      const key = createPrivateKey(normalizeApplePrivateKey(raw));
      const signature = createSign("sha256").update("hello").sign(key);
      expect(createVerify("sha256").update("hello").verify(publicKey, signature)).toBe(
        true,
      );
    });
  }
});
