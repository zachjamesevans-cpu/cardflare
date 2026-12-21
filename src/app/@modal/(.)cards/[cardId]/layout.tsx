import type { ReactNode } from "react";

import { CardModal } from "@/components/cards/card-modal";

/**
 * The blur a card opens on. It is the layout and not the page so that it is
 * up at once, holding the card's shape (loading.tsx) while the card itself
 * is read, and so the card arriving fills it rather than opening it twice.
 */
export default async function CardOverLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ cardId: string }>;
}) {
  const { cardId } = await params;
  return <CardModal cardId={cardId}>{children}</CardModal>;
}
