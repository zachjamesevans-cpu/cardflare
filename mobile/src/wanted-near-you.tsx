import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useState } from "react";
import { Text, View } from "react-native";

import { getNearbyMatches, type NearbyMatch, type NearbyMatchesPage, type WantedSummary } from "./api";
import { MatchMark } from "./match-mark";
import {
  MATCHES,
  matchesEntryLine,
  WANTED_HEADING,
  WANTED_PRIVATE_LINE,
  wantedCountLine,
} from "./nearby-shared";
import { PlayerAvatar } from "./player-avatar";
import { colors, spacing } from "./theme";
import { Button, Card, CardImage, Tap } from "./ui";

/** "14 people · closest under 2 mi away", for one card's line. */
export function peopleLine(count: number, nearestLabel: string): string {
  return `${count} ${count === 1 ? "person" : "people"} · closest ${nearestLabel
    .charAt(0)
    .toLowerCase()}${nearestLabel.slice(1)}`;
}

/**
 * WANTED NEAR YOU, on the Feed: the three cards of yours the most
 * people near you want, a few faces on each, and the way into the
 * whole list. The same size whether three people are looking or three
 * hundred - the founder: "we need a way to consolidate that screen so
 * that it's not overwhelming." The website draws the same card
 * (src/components/nearby/wanted-summary.tsx).
 */
export function WantedSummaryCard({
  summary,
  onOpen,
}: {
  summary: WantedSummary;
  /** With a card: open the screen on that card's people. */
  onOpen: (cardId?: string) => void;
}) {
  return (
    <Card style={{ borderColor: `${colors.accent}66` }}>
      <View style={{ gap: 2 }}>
        <Text
          style={{
            color: colors.accent,
            fontSize: 11,
            fontWeight: "700",
            letterSpacing: 1.6,
            textTransform: "uppercase",
          }}
        >
          {WANTED_HEADING}
        </Text>
        <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: "600" }}>
          {wantedCountLine(summary.totalPeople)}
        </Text>
        <Text style={{ color: colors.textMuted, fontSize: 12 }}>{WANTED_PRIVATE_LINE}</Text>
      </View>

      <View style={{ gap: spacing(3) }}>
        {summary.groups.map((group) => (
          <Tap
            key={group.card.cardId}
            accessibilityLabel={`${group.card.cardName}, ${peopleLine(group.count, group.nearestLabel)}`}
            onPress={() => onOpen(group.card.cardId)}
            style={{ flexDirection: "row", alignItems: "center", gap: spacing(3) }}
          >
            <View>
              <CardImage
                imageUrl={group.card.imageUrl}
                width={44}
                name={group.card.cardName}
                cardNumber={group.card.cardNumber}
                youHave={{ kind: group.card.match, count: 0 }}
              />
              <MatchMark match={group.card.match} />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text
                numberOfLines={1}
                style={{ color: colors.textPrimary, fontSize: 14, fontWeight: "600" }}
              >
                {group.card.cardName}
              </Text>
              <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 12 }}>
                {peopleLine(group.count, group.nearestLabel)}
              </Text>
            </View>
            <Faces faces={group.faces} count={group.count} />
          </Tap>
        ))}
      </View>

      <Button
        label={
          summary.totalCards > summary.groups.length
            ? `See all ${summary.totalCards} cards`
            : "See everyone"
        }
        variant="secondary"
        onPress={() => onOpen()}
      />
    </Card>
  );
}

/** A few faces, overlapped, and "+11" for the rest. */
function Faces({ faces, count }: { faces: NearbyMatch["wanter"][]; count: number }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      {faces.map((face, index) => (
        <View
          key={face.playerId}
          style={{
            marginLeft: index === 0 ? 0 : -8,
            borderRadius: 999,
            borderWidth: 2,
            borderColor: colors.surface,
          }}
        >
          <PlayerAvatar
            displayName={face.displayName}
            seed={face.playerId}
            avatarUrl={face.avatarUrl}
            frame={face.frame}
            size={26}
          />
        </View>
      ))}
      {count > faces.length ? (
        <Text
          style={{
            marginLeft: spacing(1.5),
            color: colors.textMuted,
            fontSize: 12,
            fontWeight: "600",
          }}
        >
          {`+${count - faces.length}`}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * The message icon at the end of a row. Outlined: tap to write. Filled:
 * a conversation exists, and the tap opens it.
 */
export function MessageIcon({
  messaged,
  label,
  onPress,
}: {
  messaged: boolean;
  label: string;
  onPress: () => void;
}) {
  return (
    <Tap
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        width: 40,
        height: 40,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: messaged ? `${colors.accent}66` : colors.borderStrong,
        backgroundColor: messaged ? colors.accentTint : "transparent",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Ionicons
        name={messaged ? "chatbubble" : "chatbubble-outline"}
        size={19}
        color={colors.accent}
      />
    </Tap>
  );
}

/* The Feed's "Wanted near you" card is off (2026-12-26): Nearby matches
   has one home, the row at the top of Nearby, plus the daily push and
   its inbox row. The card's code stays for now behind this switch. */
export const WANTED_SUMMARY_ON_FEED = false;

/**
 * THE MATCHES ROW at the top of Nearby (2026-12-26): a few faces,
 * "Matches · 3 new" and a chevron, into Nearby matches. Lime only on the
 * new count, the one place it is used on this feature. Hidden when
 * nobody near you matches you. Read again whenever Nearby comes into
 * view, so a match you just opened stops counting as new.
 */
export function MatchesEntry({ onOpen }: { onOpen: () => void }) {
  const [page, setPage] = useState<NearbyMatchesPage | null>(null);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      getNearbyMatches(true)
        .then((next) => {
          if (live) setPage(next);
        })
        .catch(() => {});
      return () => {
        live = false;
      };
    }, []),
  );
  if (!page || page.total === 0) return null;
  const fresh = page.newCount > 0;
  return (
    <Tap
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={matchesEntryLine(page.newCount, page.total)}
      style={{ flexDirection: "row", alignItems: "center", gap: spacing(3), paddingVertical: spacing(2) }}
    >
      <Faces faces={page.faces.map((face) => ({ ...face, ring: null, aura: null, ringArt: null, auraArt: null }))} count={page.faces.length} />
      <Text style={{ flex: 1, color: colors.textPrimary, fontSize: 15, fontWeight: "600" }}>
        {MATCHES}
        <Text style={{ color: fresh ? colors.accent : colors.textMuted, fontWeight: fresh ? "700" : "400" }}>
          {fresh ? ` · ${page.newCount} new` : ` · ${page.total}`}
        </Text>
      </Text>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Tap>
  );
}
