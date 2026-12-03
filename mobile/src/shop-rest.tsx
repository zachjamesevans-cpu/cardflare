import { Text, View } from "react-native";

import type { ShopItem } from "./api";
import { alreadyHaveLine, GET_THE_REST, OR, restPieceLabel, type PricePoint } from "./shop-rules";
import { colors, spacing } from "./theme";
import { Button } from "./ui";

/**
 * "Get the rest" (2026-12-02, the founder approved): a set owned in
 * part has no whole-set money price, because Apple sells only the
 * price points and the set's own one no longer fits what is left. So
 * its money half is each missing piece on its own, at that piece's own
 * price, through the same purchase as buying the piece alone
 * ("Inferno · $4.99"). The Embers button under it keeps the set's
 * discount on what is left. The website's BuyButtons `rest` says the
 * same words in the same order (restOfSet, shop-rules.ts).
 */
export function GetTheRest({
  have,
  missing,
  busy,
  disabled,
  onPiece,
  label,
}: {
  /** The pieces already owned. */
  have: ShopItem[];
  /** The pieces still to get. */
  missing: ShopItem[];
  /** The piece whose purchase is running, if any. */
  busy: string | null;
  disabled: boolean;
  onPiece: (piece: ShopItem) => void;
  /** How a price point is said here (shop-sheets MoneyLabel). */
  label: (point: PricePoint) => string;
}) {
  const sold = missing.filter((piece) => piece.money);
  if (sold.length === 0) return null;
  return (
    <View style={{ gap: spacing(2) }}>
      <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "800" }}>{GET_THE_REST}</Text>
      <Text style={{ color: colors.textMuted, fontSize: 13 }}>
        {alreadyHaveLine(have.map((piece) => piece.name))}
      </Text>
      {sold.map((piece) => (
        <Button
          key={piece.slug}
          variant="secondary"
          label={restPieceLabel(piece.name, label(piece.money!))}
          onPress={() => onPiece(piece)}
          busy={busy === piece.slug}
          disabled={disabled}
        />
      ))}
      <Text style={{ alignSelf: "center", color: colors.textMuted, fontSize: 13, fontWeight: "600" }}>{OR}</Text>
    </View>
  );
}
