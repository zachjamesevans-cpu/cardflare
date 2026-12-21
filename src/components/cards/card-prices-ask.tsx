"use client";

import { useEffect, useState } from "react";

import type { CardPrices } from "@/lib/cards/price-shape";

import { CardPricesPanel, CardPricesSkeleton } from "./card-prices";

/** A card's prices asked for from the browser: see StoredCardPrices. */
export function CardPricesAsk({ cardId }: { cardId: string }) {
  const [prices, setPrices] = useState<CardPrices | null>(null);

  useEffect(() => {
    let live = true;
    fetch(`/api/v1/cards/${encodeURIComponent(cardId)}/prices`)
      .then((response) =>
        response.ok ? (response.json() as Promise<{ prices: CardPrices }>) : null,
      )
      .then((answer) => {
        if (live) setPrices(answer?.prices ?? { state: "unavailable" });
      })
      .catch(() => {
        if (live) setPrices({ state: "unavailable" });
      });
    return () => {
      live = false;
    };
  }, [cardId]);

  return prices ? (
    <CardPricesPanel cardId={cardId} prices={prices} />
  ) : (
    <CardPricesSkeleton />
  );
}
