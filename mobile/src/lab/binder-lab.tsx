import { Ionicons } from "@expo/vector-icons";
import { Image as ExpoImage } from "expo-image";
import { useEffect, useMemo, useState } from "react";
import { Text, TextInput, View } from "react-native";

import { type Binder, type BinderCard } from "../api";
import { POCKETS_PER_PAGE } from "../pocket-math";
import { RemoteImage } from "../remote-image";
import { colors, spacing } from "../theme";
import { Tap } from "../ui";
import { theyWantFromYou } from "./match-data";

/**
 * ENHANCED BINDERS (experiment "binders", src/lab-flags.ts).
 *
 * Pieces the binder screen draws only while the switch is on. The
 * nine-pocket pages stay the default and stay untouched; these sit
 * around them: one compact line of facts, a search with Matches only
 * and a grid view, page arrows for a long binder, and the next and
 * previous pages' pictures fetched before they are turned to.
 */

/** "Maya · 148 cards · 17 pages", the facts the pill does not say. */
export function labBinderFacts(binder: Binder, pages: number): string {
  const bits = [
    binder.yours ? null : binder.ownerName,
    `${binder.count} ${binder.count === 1 ? "card" : "cards"}`,
    `${pages} ${pages === 1 ? "page" : "pages"}`,
  ];
  return bits.filter(Boolean).join(" · ");
}

/**
 * Visibility and trading are two facts; the pill says one word for
 * both. This says each plainly, for the owner.
 */
export function labPrivacyLine(binder: Binder): string {
  if (binder.forTrade) return "Public · cards matched with players nearby";
  if (binder.isPublic) return "Public on your profile · not up for trade";
  return "Private · only you can see it";
}

/** The two context lines on somebody else's binder. */
export function LabBinderContext({ binder }: { binder: Binder }) {
  const [theyWant, setTheyWant] = useState<number | null>(null);
  useEffect(() => {
    if (binder.yours) return;
    let live = true;
    void theyWantFromYou(binder.ownerId).then((wants) => {
      if (live) setTheyWant(wants.length);
    });
    return () => {
      live = false;
    };
  }, [binder.ownerId, binder.yours]);
  if (binder.yours) return null;
  const lines: string[] = [];
  if (binder.onYourHunts > 0) {
    lines.push(
      `${binder.onYourHunts} ${binder.onYourHunts === 1 ? "card matches" : "cards match"} your Flares`,
    );
  }
  if (theyWant) {
    lines.push(`You have ${theyWant} ${theyWant === 1 ? "card" : "cards"} they want`);
  }
  if (lines.length === 0) return null;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing(3) }}>
      {lines.map((line) => (
        <View key={line} style={{ flexDirection: "row", alignItems: "center", gap: spacing(1) }}>
          <Ionicons name="flame" size={13} color={colors.accent} />
          <Text style={{ color: colors.accent, fontSize: 13, fontWeight: "700" }}>{line}</Text>
        </View>
      ))}
    </View>
  );
}

/** Search, Matches only, and the grid switch: one quiet row. */
export function LabBinderTools({
  query,
  onQuery,
  matchesOnly,
  onMatchesOnly,
  matchCount,
  grid,
  onGrid,
}: {
  query: string;
  onQuery: (next: string) => void;
  matchesOnly: boolean;
  onMatchesOnly: (next: boolean) => void;
  /** Cards on the viewer's Flares; 0 hides the chip. */
  matchCount: number;
  grid: boolean;
  onGrid: (next: boolean) => void;
}) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
      <View
        style={{
          flex: 1,
          flexDirection: "row",
          alignItems: "center",
          gap: spacing(1.5),
          height: 36,
          paddingHorizontal: spacing(3),
          borderRadius: 999,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface,
        }}
      >
        <Ionicons name="search" size={15} color={colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={onQuery}
          placeholder="Search this binder"
          placeholderTextColor={colors.textMuted}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          clearButtonMode="while-editing"
          accessibilityLabel="Search this binder"
          style={{ flex: 1, color: colors.textPrimary, fontSize: 14, paddingVertical: 0 }}
        />
      </View>
      {matchCount > 0 ? (
        <Tap
          onPress={() => onMatchesOnly(!matchesOnly)}
          accessibilityRole="button"
          accessibilityState={{ selected: matchesOnly }}
          accessibilityLabel={`Matches only, ${matchCount}`}
          hitSlop={4}
          style={{
            height: 36,
            flexDirection: "row",
            alignItems: "center",
            gap: spacing(1),
            paddingHorizontal: spacing(3),
            borderRadius: 999,
            borderWidth: 1,
            borderColor: matchesOnly ? colors.accent : colors.border,
            backgroundColor: matchesOnly ? colors.accent : colors.surface,
          }}
        >
          <Ionicons
            name="flame"
            size={13}
            color={matchesOnly ? colors.accentContrast : colors.accent}
          />
          <Text
            style={{
              color: matchesOnly ? colors.accentContrast : colors.textPrimary,
              fontSize: 13,
              fontWeight: "700",
            }}
          >
            {matchCount}
          </Text>
        </Tap>
      ) : null}
      <Tap
        onPress={() => onGrid(!grid)}
        accessibilityRole="button"
        accessibilityLabel={grid ? "Show binder pages" : "Show as a grid"}
        hitSlop={4}
        style={{
          width: 36,
          height: 36,
          borderRadius: 18,
          alignItems: "center",
          justifyContent: "center",
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface,
        }}
      >
        <Ionicons
          name={grid ? "book-outline" : "grid-outline"}
          size={16}
          color={colors.textPrimary}
        />
      </Tap>
    </View>
  );
}

/** Does a card answer the search: its name, number or printing. */
export function labCardMatches(card: BinderCard, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [card.name, card.number, card.printingLabel ?? ""].some((field) =>
    field.toLowerCase().includes(q),
  );
}

/**
 * Page arrows and "3 / 17" for a binder of more than three pages; the
 * dots stay for a short one, where they read at a glance.
 */
export function LabPageNav({
  at,
  of,
  onTurn,
}: {
  at: number;
  of: number;
  onTurn: (index: number) => void;
}) {
  const arrow = (icon: "chevron-back" | "chevron-forward", to: number, label: string) => {
    const off = to < 0 || to >= of;
    return (
      <Tap
        onPress={() => onTurn(to)}
        disabled={off}
        accessibilityRole="button"
        accessibilityLabel={label}
        hitSlop={8}
        style={{
          width: 44,
          height: 32,
          alignItems: "center",
          justifyContent: "center",
          opacity: off ? 0.3 : 1,
        }}
      >
        <Ionicons name={icon} size={18} color={colors.textPrimary} />
      </Tap>
    );
  };
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center" }}>
      {arrow("chevron-back", at - 1, "Previous page")}
      <Text
        accessibilityLabel={`Page ${at + 1} of ${of}`}
        style={{
          minWidth: 64,
          textAlign: "center",
          color: colors.textSecondary,
          fontSize: 13,
          fontVariant: ["tabular-nums"],
        }}
      >
        {`${at + 1} / ${of}`}
      </Text>
      {arrow("chevron-forward", at + 1, "Next page")}
    </View>
  );
}

/**
 * The compact grid: every card the filters leave, five across, no
 * sleeves and no gaps. A tap goes back to the pages, on that card's
 * page, so everything a pocket does (offer, move, quantity) is still
 * one tap away and is never done twice in two places.
 */
export function LabGrid({
  cards,
  fresh,
  onOpen,
}: {
  cards: readonly BinderCard[];
  fresh: ReadonlySet<string>;
  onOpen: (card: BinderCard) => void;
}) {
  /* Empty: the screen's own "No cards match." line says so. */
  if (cards.length === 0) return null;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing(1.5) }}>
      {cards.map((card) => {
        const lit = card.onYourHunt || fresh.has(card.cardId);
        return (
          <Tap
            key={card.entryId}
            onPress={() => onOpen(card)}
            accessibilityLabel={`${card.name}${card.quantity > 1 ? `, ${card.quantity} copies` : ""}`}
            style={{
              width: "18.4%",
              aspectRatio: 63 / 88,
              borderRadius: 4,
              overflow: "hidden",
              borderWidth: lit ? 1.5 : 1,
              borderColor: lit ? colors.accent : colors.border,
              backgroundColor: colors.elevated,
            }}
          >
            <RemoteImage uri={card.imageUrl} style={{ width: "100%", height: "100%" }} contentFit="contain" />
            {card.quantity > 1 ? (
              <View
                style={{
                  position: "absolute",
                  right: 2,
                  bottom: 2,
                  paddingHorizontal: 4,
                  borderRadius: 999,
                  backgroundColor: "rgba(0,0,0,0.75)",
                }}
              >
                <Text style={{ color: colors.textPrimary, fontSize: 10, fontWeight: "700" }}>
                  {`×${card.quantity}`}
                </Text>
              </View>
            ) : null}
          </Tap>
        );
      })}
    </View>
  );
}

/**
 * The pages either side of the open one, fetched to the disk cache
 * before a thumb gets there (expo-image, the same cache the pockets
 * draw from), so a turn lands on pictures rather than grey.
 */
export function useAdjacentPrefetch(cards: readonly BinderCard[], at: number, on: boolean) {
  const urls = useMemo(() => {
    if (!on) return [];
    const low = (at - 1) * POCKETS_PER_PAGE;
    const high = (at + 2) * POCKETS_PER_PAGE;
    return cards
      .filter((card) => card.pocket >= low && card.pocket < high && card.imageUrl)
      .map((card) => card.imageUrl as string);
  }, [cards, at, on]);
  const key = urls.join("|");
  useEffect(() => {
    if (urls.length === 0) return;
    void ExpoImage.prefetch(urls, "memory-disk").catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}
