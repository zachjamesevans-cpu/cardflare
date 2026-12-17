import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";

import type { StackParams } from "../../App";
import {
  type GoingPerson,
  type NightItem,
  type NightMatches,
  getNightMatches,
} from "../api";
import { useLabFlag } from "../lab-flags";
import { demoOn } from "../demo/demo-mode";
import { demoNightMatches } from "./lab-demo";
import { RemoteImage } from "../remote-image";
import { colors, gutter, radius, spacing } from "../theme";
import { Tap } from "../ui";

/**
 * ENHANCED EVENTS and WHAT TO BRING (experiments "events" and "bring",
 * src/lab-flags.ts).
 *
 * Everything comes from GET /api/v1/nights/:id/matches, the night
 * matcher the website already uses (src/lib/events/night-matches.ts):
 * blocks excluded, private binders only through the owner's own opt-in
 * for that night. It answers any signed-in player, so the numbers show
 * before an RSVP.
 *
 * What to bring's ticks stay on this phone (AsyncStorage). The server
 * has its own `packed` column (PUT .../packed); the experiment does not
 * write it, so trying the list changes nothing anybody else can see.
 */

const TTL_MS = 2 * 60 * 1000;
const cache = new Map<string, { at: number; value: Promise<NightMatches | null> }>();

export function nightMatchesCached(eventId: string): Promise<NightMatches | null> {
  const hit = cache.get(eventId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  /* Demo mode: labelled mock data (lab-demo.ts), never the server. */
  const value = demoOn() ? demoNightMatches() : getNightMatches(eventId).catch(() => null);
  cache.set(eventId, { at: Date.now(), value });
  return value;
}

export function useNightMatches(eventId: string | null, on: boolean): NightMatches | null {
  const [matches, setMatches] = useState<NightMatches | null>(null);
  useEffect(() => {
    if (!on || !eventId) return;
    let live = true;
    void nightMatchesCached(eventId).then((next) => {
      if (live) setMatches(next);
    });
    return () => {
      live = false;
    };
  }, [eventId, on]);
  return matches;
}

const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** Under a night on the Nights list: what is in it for you, before you go. */
export function LabNightPreview({ night }: { night: NightItem }) {
  const events = useLabFlag("events");
  const bring = useLabFlag("bring");
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const matches = useNightMatches(night.eventId, events || bring);
  if (!matches) return null;
  const traders = new Set(matches.theyHave.map((row) => row.player.playerId)).size;
  const stats = events
    ? [
        traders ? n(traders, "trader has cards you want", "traders have cards you want") : null,
        matches.summary.cardsHuntingHere
          ? n(matches.summary.cardsHuntingHere, "card matches your Flares", "cards match your Flares")
          : null,
        matches.summary.mutual ? n(matches.summary.mutual, "mutual match", "mutual matches") : null,
      ].filter(Boolean)
    : [];
  const wanters = new Set(matches.bring.flatMap((card) => card.wantedBy)).size;
  if (stats.length === 0 && !(bring && matches.bring.length > 0)) return null;
  return (
    <View style={{ gap: spacing(1.5), paddingHorizontal: spacing(1), marginTop: -spacing(1) }}>
      {stats.length > 0 ? (
        <Text style={{ color: colors.textSecondary, fontSize: 12, lineHeight: 17 }}>
          {stats.join(" · ")}
        </Text>
      ) : null}
      {bring && matches.bring.length > 0 ? (
        <Tap
          onPress={() => navigation.navigate("LabBring", { eventId: night.eventId, name: night.name })}
          accessibilityRole="link"
          style={{ flexDirection: "row", alignItems: "center", gap: spacing(1.5), minHeight: 32 }}
        >
          <Ionicons name="bag-handle-outline" size={14} color={colors.accent} />
          <Text style={{ flex: 1, color: colors.accent, fontSize: 13, fontWeight: "700" }}>
            {`${n(wanters || matches.bring.length, "person going is", "people going are")} looking for cards you own`}
          </Text>
          <Ionicons name="chevron-forward" size={14} color={colors.accent} />
        </Tap>
      ) : null}
    </View>
  );
}

/**
 * Who's going, in the order that matters for trading: mutual matches,
 * people with cards you want, people who want yours, everyone else.
 * You stay first. Empty groups draw nothing.
 */
export function labGoingGroups(
  people: GoingPerson[],
  matches: NightMatches,
): { label: string | null; people: GoingPerson[] }[] {
  const mutual = new Set(matches.mutual.map((row) => row.player.playerId));
  const wantYours = new Set(matches.theyWant.map((row) => row.player.playerId));
  const you = people.filter((p) => p.you);
  const rest = people.filter((p) => !p.you);
  const groups = [
    { label: null, people: you },
    { label: "Mutual matches", people: rest.filter((p) => mutual.has(p.playerId)) },
    {
      label: "Have cards you want",
      people: rest.filter((p) => !mutual.has(p.playerId) && p.has > 0).sort((a, b) => b.has - a.has),
    },
    {
      label: "Want cards you have",
      people: rest.filter((p) => !mutual.has(p.playerId) && p.has === 0 && wantYours.has(p.playerId)),
    },
    {
      label: "Everyone else",
      people: rest.filter((p) => !mutual.has(p.playerId) && p.has === 0 && !wantYours.has(p.playerId)),
    },
  ];
  return groups.filter((group) => group.people.length > 0);
}

export function LabGroupHeading({ label }: { label: string }) {
  return (
    <Text
      style={{
        color: colors.textMuted,
        fontSize: 12,
        fontWeight: "700",
        letterSpacing: 1.2,
        textTransform: "uppercase",
        marginTop: spacing(2),
      }}
    >
      {label}
    </Text>
  );
}

const packedKey = (eventId: string) => `cardflare.lab.packed.${eventId}`;

/** What to bring: your cards that people going are hunting, as a checklist. */
export function LabBringScreen({ eventId }: { eventId: string }) {
  const matches = useNightMatches(eventId, true);
  const [packed, setPacked] = useState<Set<string>>(new Set());
  useEffect(() => {
    void AsyncStorage.getItem(packedKey(eventId))
      .then((raw) => setPacked(new Set(raw ? (JSON.parse(raw) as string[]) : [])))
      .catch(() => {});
  }, [eventId]);
  const toggle = (cardId: string) => {
    const next = new Set(packed);
    if (next.has(cardId)) next.delete(cardId);
    else next.add(cardId);
    setPacked(next);
    void AsyncStorage.setItem(packedKey(eventId), JSON.stringify([...next])).catch(() => {});
  };
  if (!matches) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.canvas }}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }
  const wanters = new Set(matches.bring.flatMap((card) => card.wantedBy)).size;
  const done = matches.bring.filter((card) => packed.has(card.card.cardId)).length;
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.canvas }}
      contentContainerStyle={{ padding: gutter, gap: spacing(3), paddingBottom: spacing(12) }}
    >
      {matches.bring.length === 0 ? (
        <Text style={{ color: colors.textSecondary, fontSize: 14 }}>
          Nobody going is hunting a card you have yet.
        </Text>
      ) : (
        <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 18 }}>
          {`${n(wanters, "person going is", "people going are")} looking for cards you own. ${done} of ${matches.bring.length} packed.`}
        </Text>
      )}
      <View
        style={{
          borderRadius: radius.card,
          borderWidth: matches.bring.length ? 1 : 0,
          borderColor: colors.border,
          backgroundColor: colors.surface,
          overflow: "hidden",
        }}
      >
        {matches.bring.map((entry, index) => {
          const on = packed.has(entry.card.cardId);
          const names = entry.wantedBy;
          const who =
            names.length <= 2
              ? names.join(" and ")
              : `${names.slice(0, 2).join(", ")} + ${names.length - 2} more`;
          return (
            <Tap
              key={entry.card.cardId}
              onPress={() => toggle(entry.card.cardId)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${entry.card.name}, wanted by ${who}`}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: spacing(3),
                padding: spacing(3),
                borderTopWidth: index === 0 ? 0 : 1,
                borderTopColor: colors.border,
              }}
            >
              <RemoteImage
                uri={entry.card.imageUrl}
                contentFit="contain"
                style={{ width: 36, height: 50, borderRadius: 3, opacity: on ? 0.5 : 1 }}
              />
              <View style={{ flex: 1, gap: 2 }}>
                <Text
                  numberOfLines={1}
                  style={{
                    color: on ? colors.textMuted : colors.textPrimary,
                    fontSize: 14,
                    fontWeight: "700",
                    textDecorationLine: on ? "line-through" : "none",
                  }}
                >
                  {entry.card.name}
                </Text>
                <Text numberOfLines={1} style={{ color: colors.textSecondary, fontSize: 12 }}>
                  {`Wanted by ${who}`}
                </Text>
              </View>
              <Ionicons
                name={on ? "checkmark-circle" : "ellipse-outline"}
                size={24}
                color={on ? colors.accent : colors.borderStrong}
              />
            </Tap>
          );
        })}
      </View>
    </ScrollView>
  );
}
