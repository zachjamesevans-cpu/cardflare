import { cardPrices, storedPrices } from "@/lib/cards/prices";

import { CardPricesPanel } from "./card-prices";
import { CardPricesAsk } from "./card-prices-ask";

/** The card sheet's prices, read on the server and streamed in. */
export async function CardPricesSection({ cardId }: { cardId: string }) {
  return <CardPricesPanel cardId={cardId} prices={await cardPrices(cardId)} />;
}

/**
 * The same on the card's own page, which crawlers and link previews open
 * too: drawn from the price we hold, and a missing one is asked for by
 * the browser, so no robot spends a Scrydex credit (2026-12-21).
 */
export async function StoredCardPrices({ cardId }: { cardId: string }) {
  const prices = await storedPrices(cardId);
  return prices ? (
    <CardPricesPanel cardId={cardId} prices={prices} />
  ) : (
    <CardPricesAsk cardId={cardId} />
  );
}
