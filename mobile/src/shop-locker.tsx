import { Ionicons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { ScrollView, Text, useWindowDimensions, View } from "react-native";

import type { ShopBundle, ShopItem } from "./api";
import { ItemArt, LookPreview, RARITY_COLOR, type Look, type ShopOwner } from "./shop-art";
import {
  FIND_ONE,
  KIND_LABEL,
  LOCKER_INTRO,
  NONE,
  SHOP_KINDS,
  WEAR_SET,
  WEARING,
  bundleSize,
  type ShopKind,
} from "./shop-rules";
import { colors, gutter, radius, spacing } from "./theme";
import { Muted, Tap } from "./ui";

/**
 * The Locker (2026-12-03): how cosmetics are applied, rebuilt. The
 * founder asked for "a full stop cosmetic overhaul including how
 * cosmetics are applied", so there is no draft and no Done here: you,
 * wearing everything, pinned at the top; under it one row per kind of
 * what you own, None first. A tap wears it on the spot (the preview
 * moves before the server answers, and moves back if it says no); a
 * tap on what you are wearing takes it off. The website's Locker tab
 * has the same rows in the same order.
 */

const TILE = 92;

export function Locker({
  owner,
  look,
  locker,
  bundles,
  onWear,
  onWearSet,
  onFind,
}: {
  owner: ShopOwner;
  look: Look;
  locker: ShopItem[];
  /** Bundles you own every piece of: one tap wears the set. */
  bundles: ShopBundle[];
  onWear: (kind: ShopKind, slug: string | null) => void;
  onWearSet: (bundle: ShopBundle) => void;
  /** "Find one in the shop": the Shop tab, filtered to this kind. */
  onFind: (kind: ShopKind) => void;
}) {
  const { width } = useWindowDimensions();

  return (
    <View style={{ flex: 1 }}>
      {/* Pinned: you, as everybody will see you. */}
      <View style={{ paddingHorizontal: gutter, paddingTop: spacing(3), paddingBottom: spacing(2), gap: spacing(2) }}>
        <LookPreview owner={owner} look={look} width={width - gutter * 2} height={200} />
        <Muted>{LOCKER_INTRO}</Muted>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: spacing(12), gap: spacing(4) }}>
        {bundles.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: spacing(2), paddingHorizontal: gutter }}
          >
            {bundles.map((bundle) => {
              const worn = bundle.items.every((slug) => Object.values(look).includes(slug));
              return (
                <Tap
                  key={bundle.slug}
                  onPress={() => onWearSet(bundle)}
                  disabled={worn}
                  accessibilityLabel={`${worn ? WEARING : WEAR_SET}: ${bundle.name}`}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: spacing(2),
                    borderRadius: 999,
                    borderWidth: 1,
                    borderColor: colors.accent,
                    backgroundColor: worn ? colors.accent : colors.accentTint,
                    paddingHorizontal: spacing(3.5),
                    paddingVertical: spacing(2),
                  }}
                >
                  <Ionicons
                    name={worn ? "checkmark" : "layers-outline"}
                    size={16}
                    color={worn ? colors.accentContrast : colors.accent}
                  />
                  <Text
                    style={{
                      color: worn ? colors.accentContrast : colors.accent,
                      fontSize: 14,
                      fontWeight: "700",
                    }}
                  >
                    {`${worn ? WEARING : WEAR_SET}: ${bundleSize(bundle.items.length)} ${bundle.name}`}
                  </Text>
                </Tap>
              );
            })}
          </ScrollView>
        ) : null}

        {SHOP_KINDS.map((kind) => {
          const owned = locker.filter((item) => item.kind === kind);
          const current = look[kind] ?? null;
          return (
            <View key={kind} style={{ gap: spacing(2) }}>
              <Text
                style={{
                  color: colors.textPrimary,
                  fontSize: 16,
                  fontWeight: "800",
                  paddingHorizontal: gutter,
                }}
              >
                {KIND_LABEL[kind]}
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: spacing(2), paddingHorizontal: gutter }}
              >
                <LockerTile label={NONE} on={current === null} onPress={() => onWear(kind, null)}>
                  <Ionicons name="ban-outline" size={28} color={colors.textMuted} />
                </LockerTile>
                {owned.map((item) => {
                  const on = current === item.slug;
                  return (
                    <LockerTile
                      key={item.slug}
                      label={item.name}
                      on={on}
                      accent={RARITY_COLOR[item.rarity]}
                      onPress={() => onWear(kind, on ? null : item.slug)}
                    >
                      <ItemArt owner={owner} kind={kind} slug={item.slug} width={TILE - 4} height={TILE - 4} />
                    </LockerTile>
                  );
                })}
                {owned.length === 0 ? (
                  <Tap
                    onPress={() => onFind(kind)}
                    accessibilityLabel={FIND_ONE}
                    style={{
                      width: TILE * 1.6,
                      height: TILE,
                      borderRadius: radius.control,
                      borderWidth: 1,
                      borderStyle: "dashed",
                      borderColor: colors.borderStrong,
                      alignItems: "center",
                      justifyContent: "center",
                      gap: spacing(1),
                      padding: spacing(2),
                    }}
                  >
                    <Ionicons name="storefront-outline" size={20} color={colors.accent} />
                    <Text style={{ color: colors.accent, fontSize: 13, fontWeight: "700", textAlign: "center" }}>
                      {FIND_ONE}
                    </Text>
                  </Tap>
                ) : null}
              </ScrollView>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

function LockerTile({
  label,
  on,
  accent,
  onPress,
  children,
}: {
  label: string;
  on: boolean;
  accent?: string;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <Tap
      onPress={onPress}
      accessibilityLabel={on ? `${label}, ${WEARING}` : label}
      accessibilityState={{ selected: on }}
      style={{ width: TILE, gap: spacing(1) }}
    >
      <View
        style={{
          width: TILE,
          height: TILE,
          borderRadius: radius.control,
          borderWidth: on ? 2 : 1,
          borderColor: on ? colors.accent : colors.border,
          backgroundColor: on ? colors.accentTint : colors.elevated,
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
        }}
      >
        {children}
        {accent ? (
          <View
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 0,
              height: 3,
              backgroundColor: accent,
              opacity: 0.9,
            }}
          />
        ) : null}
        {on ? (
          <View
            style={{
              position: "absolute",
              right: 4,
              top: 4,
              borderRadius: 999,
              backgroundColor: colors.accent,
              padding: 2,
            }}
          >
            <Ionicons name="checkmark" size={11} color={colors.accentContrast} />
          </View>
        ) : null}
      </View>
      <Text
        numberOfLines={1}
        style={{
          color: on ? colors.textPrimary : colors.textSecondary,
          fontSize: 12,
          fontWeight: on ? "700" : "500",
        }}
      >
        {label}
      </Text>
    </Tap>
  );
}
