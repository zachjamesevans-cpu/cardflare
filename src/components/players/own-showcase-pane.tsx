import { AddShowcaseForm } from "@/components/players/add-showcase-form";
import { OwnShowcase, type DressOption } from "@/components/players/showcase-dress";
import type { ShelfLegacy } from "@/components/players/showcase-shelf";
import { showcaseArtBySlug, type CustomizeSection } from "@/lib/players/equips";
import type { ShowcaseCard } from "@/lib/players/profile";
import {
  DRESS_ROWS,
  SHOWCASE_WORDS,
  dressRowOptions,
  type DressRow,
} from "@/lib/players/showcase-dress";
import { SHOP_ENABLED } from "@/lib/shop/shop-enabled";

/**
 * Your Showcase, ready to draw: the grid with the Dress view behind each
 * card and the add flow at its end. One server piece for both places it
 * appears - the profile's Showcase tab and Edit profile's Showcase tab -
 * so the two are the same component, as the founder asked.
 *
 * The Dress view offers, after None, what the shop sells now that you do
 * not own yet (locked, with its price, bought in place), then what you
 * own, read from the same catalogue Customize reads.
 */
export async function OwnShowcasePane({
  cards,
  equips,
  sections,
  balance,
  legacy,
  imagesEnabled,
  playerGames,
}: {
  cards: ShowcaseCard[];
  equips: Partial<Record<string, string | null>>;
  sections: CustomizeSection[];
  /** Embers to spend, for the buy bar under a locked option. */
  balance: number;
  legacy: ShelfLegacy;
  imagesEnabled: boolean;
  playerGames: readonly string[];
}) {
  const options = Object.fromEntries(
    DRESS_ROWS.map((row) => [
      row,
      dressRowOptions(
        (sections.find((section) => section.kind === row)?.items ?? []).map(
          /* The shop's shelf only matters while the shop is open. */
          ({ slug, name, art, owned, shop }) => ({
            slug,
            name,
            art,
            owned,
            shop: SHOP_ENABLED ? shop : null,
          }),
        ),
      ),
    ]),
  ) as Record<DressRow, DressOption[]>;

  /* The files behind every card's own picks, in one read. */
  const art = await showcaseArtBySlug([
    ...Object.values(equips),
    ...cards.flatMap((card) => Object.values(card.dress)),
  ]);

  return (
    <OwnShowcase
      cards={cards}
      equips={{
        border: equips.border ?? null,
        pattern: equips.pattern ?? null,
        animation: equips.animation ?? null,
        background: equips.background ?? null,
      }}
      options={options}
      balance={balance}
      art={art}
      legacy={legacy}
      imagesEnabled={imagesEnabled}
      shopHref={SHOP_ENABLED ? "/shop" : null}
      addTile={
        <AddShowcaseForm tile imagesEnabled={imagesEnabled} playerGames={playerGames} />
      }
      addButton={
        <AddShowcaseForm
          cta={SHOWCASE_WORDS.emptyOwnButton}
          imagesEnabled={imagesEnabled}
          playerGames={playerGames}
        />
      }
    />
  );
}
