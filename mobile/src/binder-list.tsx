import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Text, View } from "react-native";

import type { BinderSummary } from "./api";
import { RemoteImage } from "./remote-image";
import { EVENT_ONLY_TAG } from "./night-binder-copy";
import { colors, spacing } from "./theme";
import { Tap } from "./ui";

/**
 * Every binder as a tile, two to a row (2026-12-22, the founder: the
 * binder screens "need to be simplified"): the app's half of
 * src/components/binder/binder-list.tsx, same tiles, same words, same
 * order. Not a drawn binder cover ("we tried too hard to make binders
 * look realistic"): its first four cards, two by two, or a plain tile
 * while it is empty. Under it the name, and one quiet line: how many
 * cards, and on the owner's own tiles whether it is up for trade, in
 * the one style (lime words when up, muted otherwise; no pill beside
 * plain text). A visitor is handed only the binders up for trade, so
 * their tiles say the count alone. The owner's order, as the server
 * gives it. A tap opens the binder.
 *
 * `onNew` adds a last tile, the dashed outline of a binder with "New
 * binder" on it, where a full-width button used to lead the list.
 *
 * A night's "Binders they're bringing" uses the same tiles, with
 * "This Night only" on the private ones a player showed to that night;
 * the caller's `onOpen` carries the night along, because a private
 * binder brought to a night opens only through it.
 */
export function BinderList({
  binders,
  yours,
  onOpen,
  onNew,
  eventOnly,
}: {
  binders: (Pick<BinderSummary, "id" | "name" | "count" | "preview"> & {
    forTrade?: boolean;
    /** Shown on the profile without being up for trade. */
    isPublic?: boolean;
  })[];
  yours: boolean;
  onOpen: (binderId: string) => void;
  /** The owner's "New binder" tile, last. */
  onNew?: () => void;
  /** Binders shown by their owner's choice to one night only. */
  eventOnly?: ReadonlySet<string>;
}) {
  const [width, setWidth] = useState(0);
  const gap = spacing(3);
  const tile = width > 0 ? Math.floor((width - gap) / 2) : 0;
  /* The four cards, two by two, at the card's own shape. */
  const cover = { width: Math.round(tile * 0.8), height: 0 };
  const card = Math.floor((cover.width - PREVIEW_GAP) / 2);
  cover.height = 2 * Math.round((card * 88) / 63) + PREVIEW_GAP;

  return (
    <View
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={{ flexDirection: "row", flexWrap: "wrap", columnGap: gap, rowGap: spacing(4) }}
    >
      {tile > 0
        ? binders.map((binder) => {
            const status = eventOnly?.has(binder.id)
              ? { words: EVENT_ONLY_TAG, lit: false }
              : yours
                ? binder.forTrade
                  ? { words: "Up for trade", lit: true }
                  : { words: binder.isPublic ? "On profile" : "Private", lit: false }
                : null;
            return (
              <Tap
                key={binder.id}
                onPress={() => onOpen(binder.id)}
                accessibilityLabel={binder.name}
                style={{ width: tile, alignItems: "center", gap: spacing(1.5) }}
              >
                <Preview urls={binder.preview ?? []} width={cover.width} height={cover.height} card={card} />
                <Text
                  numberOfLines={1}
                  style={{ color: colors.textPrimary, fontWeight: "700", fontSize: 15 }}
                >
                  {binder.name}
                </Text>
                <Text numberOfLines={1} style={{ fontSize: 12, marginTop: -spacing(1) }}>
                  <Text style={{ color: colors.textSecondary }}>
                    {`${binder.count} ${binder.count === 1 ? "card" : "cards"}`}
                  </Text>
                  {status ? (
                    <Text
                      style={{
                        color: status.lit ? colors.accent : colors.textMuted,
                        fontWeight: status.lit ? "700" : "400",
                      }}
                    >
                      {` · ${status.words}`}
                    </Text>
                  ) : null}
                </Text>
              </Tap>
            );
          })
        : null}
      {tile > 0 && onNew ? (
        <Tap
          onPress={onNew}
          accessibilityRole="button"
          accessibilityLabel="New binder"
          style={{ width: tile, alignItems: "center" }}
        >
          <View
            style={{
              width: cover.width,
              height: cover.height,
              borderRadius: CARD_CORNER,
              borderWidth: 1,
              borderStyle: "dashed",
              borderColor: colors.borderStrong,
              alignItems: "center",
              justifyContent: "center",
              gap: 2,
            }}
          >
            <Ionicons name="add" size={28} color={colors.accent} />
            <Text style={{ color: colors.accent, fontSize: 12, fontWeight: "600" }}>
              New binder
            </Text>
          </View>
        </Tap>
      ) : null}
    </View>
  );
}

const PREVIEW_GAP = 3;
const CARD_CORNER = 6;

/**
 * A binder as what is in it: its first four cards two by two, the
 * places past the last card left as faint tiles, and an empty binder a
 * plain tile. No drawn cover, no zipper.
 */
function Preview({
  urls,
  width,
  height,
  card,
}: {
  urls: string[];
  width: number;
  height: number;
  /** One card's width. */
  card: number;
}) {
  const cardHeight = Math.round((card * 88) / 63);
  if (urls.length === 0) {
    return (
      <View
        style={{
          width,
          height,
          borderRadius: CARD_CORNER,
          backgroundColor: colors.elevated,
        }}
      />
    );
  }
  return (
    <View style={{ width, height, flexDirection: "row", flexWrap: "wrap", gap: PREVIEW_GAP }}>
      {[0, 1, 2, 3].map((index) =>
        urls[index] ? (
          <RemoteImage
            key={index}
            uri={urls[index]}
            contentFit="cover"
            style={{ width: card, height: cardHeight, borderRadius: 4 }}
          />
        ) : (
          <View
            key={index}
            style={{
              width: card,
              height: cardHeight,
              borderRadius: 4,
              backgroundColor: colors.elevated,
            }}
          />
        ),
      )}
    </View>
  );
}
