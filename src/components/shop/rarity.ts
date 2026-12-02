import type { Rarity } from "@/lib/shop/shop-rules";

/**
 * A tile's rarity accent: a coloured edge and a soft glow, stronger the
 * rarer it is. Written out in full (Tailwind cannot see a class built
 * at runtime) and drawn only from the @theme tokens, the same rarity
 * colours the pack opening uses.
 */
export const RARITY_EDGE: Record<Rarity, string> = {
  common: "border-border",
  uncommon: "border-success/35 shadow-[0_0_22px_-14px_var(--color-success)]",
  rare: "border-frost/45 shadow-[0_0_26px_-12px_var(--color-frost)]",
  epic: "border-rose/45 shadow-[0_0_28px_-11px_var(--color-rose)]",
  legendary: "border-gold/55 shadow-[0_0_32px_-9px_var(--color-gold)]",
};

export const RARITY_TEXT: Record<Rarity, string> = {
  common: "text-text-muted",
  uncommon: "text-success",
  rare: "text-frost",
  epic: "text-rose",
  legendary: "text-gold",
};
