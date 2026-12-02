import type { CosmeticArtFileRef } from "@/components/players/cosmetic-art";
import type { ShopKind } from "@/lib/shop/shop-rules";

/**
 * What every shop screen passes around (2026-12-03). The shop's data
 * types live with the server (lib/shop/shop.ts); these are the
 * website's own: who is trying things on, what they wear, and the
 * dropped-in files behind any piece that is not CSS art.
 */

/** The viewer, as the try-on preview draws them. */
export interface ShopOwner {
  playerId: string;
  displayName: string;
  avatarUrl: string | null;
  /** The old-style avatar frame, worn only when no ring is. */
  frame: string | null;
  /** One of their showcase cards, to dress in the preview. */
  cardImage: string | null;
}

/** One slug per kind: what is worn, or what a preview puts on. */
export type Look = Partial<Record<ShopKind, string | null>>;

/** slug to its uploaded art file; CSS cosmetics are simply absent. */
export type ArtMap = Record<string, CosmeticArtFileRef>;

/**
 * A shop preview's look: these pieces and nothing else. The founder
 * (2026-12-02): "everytime i test a cosmetic, it shows my hearts
 * animated card thing... in this screen it should only show the actual
 * thing it's trying to show off". So Try it on, a bundle and every tile
 * start from nothing, never from what the viewer wears; only the Locker
 * shows the whole worn look. The app's twin is shop-art.tsx onlyThese.
 */
export function onlyThese(pieces: { kind: ShopKind; slug: string }[]): Look {
  return wearing({}, pieces);
}

/** The viewer undressed for a shop preview: no old-style frame either. */
export function bare(owner: ShopOwner): ShopOwner {
  return { ...owner, frame: null };
}

/** The Look with `pieces` put on over it, each in its own slot. */
export function wearing(look: Look, pieces: { kind: ShopKind; slug: string }[]): Look {
  const next: Look = { ...look };
  for (const piece of pieces) next[piece.kind] = piece.slug;
  return next;
}
