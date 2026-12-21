import { createHash } from "node:crypto";

/**
 * The id of the one trade a thing can become.
 *
 * An agreed offer and an "I have it" can each be confirmed once, by
 * either side, and both people often tap at the same moment. Working the
 * trade's id out from what it confirms, instead of rolling a new one,
 * means the database itself refuses the second write whichever tap gets
 * there first, and the loser knows exactly which trade already stands.
 */
export function tradeIdFor(kind: "offer" | "have" | "have-offer", id: string): string {
  const hex = createHash("sha256")
    .update(`cardflare:${kind}:${id.toLowerCase()}`)
    .digest("hex");
  /* Dressed as a version 8 uuid, the one set aside for made-up schemes. */
  const variant = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `8${hex.slice(13, 16)}`,
    `${variant}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join("-");
}
