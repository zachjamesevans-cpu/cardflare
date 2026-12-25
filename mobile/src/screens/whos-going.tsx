import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";

import type { StackParams } from "../../App";
import * as Haptics from "expo-haptics";
import { ApiError, getWhosGoing, setGoing, type GoingList, type GoingPerson } from "../api";
import { markFeedStale } from "../feed-refresh";
import { useLabFlag } from "../lab-flags";
import { LabGroupHeading, labGoingGroups, useNightMatches } from "../lab/events-lab";
import { BinderCover } from "../binder-cover";
import {
  GOING_LOCKED,
  hasLine,
  moreBindersLine,
  NO_TRADE_BINDER,
  NOBODY_GOING_YET,
  SIGN_IN_TO_SEE_GOING,
} from "../going-copy";
import { PlayerAvatar } from "../player-avatar";
import { colors, gutter, radius, spacing } from "../theme";
import { AsyncButton, Button, Card, ErrorLine, Muted, Tap, Title } from "../ui";

type Nav = NativeStackNavigationProp<StackParams>;

/**
 * Who's going (2026-12-01). The founder: tap "14 going" and see "all
 * people that are going, their profile pic, and the binder they're
 * bringing ... default to their trade binder for less friction". The
 * website's /e/[code]/going, the same rows in the same order: you, then
 * people with cards you're looking for, then people you follow.
 */
export function WhosGoingScreen({ code }: { code: string }) {
  const navigation = useNavigation<Nav>();
  const [list, setList] = useState<GoingList | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "guest" | "failed">("loading");
  /* Bumped after "I'll be there", so the list is read again, unlocked. */
  const [attempt, setAttempt] = useState(0);
  const [goingError, setGoingError] = useState<string | null>(null);
  /* Experiment "events": grouped by how you could trade. */
  const labEvents = useLabFlag("events");
  const labMatches = useNightMatches(list?.event.id ?? null, labEvents && !list?.locked);

  useEffect(() => {
    let live = true;
    getWhosGoing(code)
      .then((answer) => {
        if (!live) return;
        setList(answer);
        setState("ready");
      })
      .catch((caught) => {
        if (!live) return;
        setState(caught instanceof ApiError && caught.status === 401 ? "guest" : "failed");
      });
    return () => {
      live = false;
    };
  }, [code, attempt]);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.canvas }}
      contentContainerStyle={{ padding: gutter, gap: spacing(3) }}
    >
      {state === "loading" ? <ActivityIndicator color={colors.accent} /> : null}
      {state === "failed" ? <ErrorLine message="Could not load who's going." /> : null}
      {state === "guest" ? (
        <Card>
          <Muted>{SIGN_IN_TO_SEE_GOING}</Muted>
          <Button label="Sign in" onPress={() => navigation.navigate("SignIn")} />
        </Card>
      ) : null}
      {list ? (
        <>
          <Title>{list.event.name}</Title>
          {/* Not going yourself: how many, and nobody named (2026-12-01). */}
          {list.locked ? (
            <Card>
              <Text style={{ color: colors.textPrimary, fontSize: 22, fontWeight: "800", fontVariant: ["tabular-nums"] }}>
                {`${list.count ?? 0} going`}
              </Text>
              <Muted>{GOING_LOCKED}</Muted>
              {/* Say it here and the list opens (2026-12-24): no trip
                  back to the event to find the button. */}
              <AsyncButton
                label="I'll be there"
                pendingLabel="Saving…"
                onPress={async () => {
                  setGoingError(null);
                  try {
                    await setGoing(list.event.id, true);
                    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                    markFeedStale();
                    setAttempt((n) => n + 1);
                  } catch {
                    setGoingError("Could not save that. Try again.");
                  }
                }}
              />
              <ErrorLine message={goingError} />
            </Card>
          ) : list.people.length === 0 ? (
            <Muted>{NOBODY_GOING_YET}</Muted>
          ) : null}
          {(labEvents && labMatches
            ? labGoingGroups(list.people, labMatches)
            : [{ label: null, people: list.people }]
          ).map((group) => (
            <View key={group.label ?? "all"} style={{ gap: spacing(3) }}>
              {group.label ? <LabGroupHeading label={group.label} /> : null}
              {group.people.map((person) => (
                <GoingRow
                  key={person.playerId}
                  person={person}
                  navigation={navigation}
                  queue={list.people
                    .filter((entry) => entry.binder && !entry.you)
                    .map(
                      (entry) =>
                        `${entry.playerId}:${entry.binder?.id}:${encodeURIComponent(entry.displayName)}`,
                    )
                    .join(",")}
                />
              ))}
            </View>
          ))}
        </>
      ) : null}
    </ScrollView>
  );
}

const THUMB = { width: 30, height: 42 };

function GoingRow({
  person,
  navigation,
  queue,
}: {
  person: GoingPerson;
  navigation: Nav;
  queue: string;
}) {
  const has = hasLine(person.has);
  const more = moreBindersLine(person.moreBinders);
  const binder = person.binder;
  return (
    <View
      style={{
        gap: spacing(2.5),
        borderRadius: radius.panel,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
        padding: spacing(3),
      }}
    >
      <Tap
        onPress={() => navigation.navigate("PlayerProfile", { playerId: person.playerId })}
        accessibilityLabel={has ? `${person.displayName}, ${has}` : person.displayName}
        style={{ flexDirection: "row", alignItems: "center", gap: spacing(3) }}
      >
        <PlayerAvatar
          displayName={person.displayName}
          seed={person.playerId}
          avatarUrl={person.avatarUrl}
          size={44}
        />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            numberOfLines={1}
            style={{ color: colors.textPrimary, fontSize: 16, fontWeight: "700" }}
          >
            {person.you ? "You" : person.displayName}
          </Text>
          {has ? (
            <Text style={{ color: colors.accent, fontSize: 13, fontWeight: "700" }}>{has}</Text>
          ) : null}
        </View>
      </Tap>

      {binder ? (
        <Tap
          onPress={() =>
            navigation.navigate("Binder", {
              playerId: person.playerId,
              binderId: binder.id,
              /* Cards you are hunting first, and the next person's
                 binder a tap away (2026-12-02). */
              matches: person.has > 0,
              queue,
            })
          }
          accessibilityLabel={`${binder.name}, ${binder.count} cards`}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: spacing(3),
            borderRadius: radius.control,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.elevated,
            padding: spacing(2),
          }}
        >
          <BinderCover cover={binder.cover} plain box={THUMB} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              numberOfLines={1}
              style={{ color: colors.textPrimary, fontSize: 14, fontWeight: "700" }}
            >
              {binder.name}
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: 12 }}>
              {`${binder.count === 1 ? "1 card" : `${binder.count} cards`}${more ? ` · ${more}` : ""}`}
            </Text>
          </View>
          <View style={{ flexDirection: "row", gap: 4 }}>
            {binder.cards.map((card) =>
              card.imageUrl ? (
                <Image
                  key={card.cardId}
                  source={{ uri: card.imageUrl }}
                  accessibilityLabel={card.cardName}
                  contentFit="cover"
                  style={{ ...THUMB, borderRadius: 3 }}
                />
              ) : null,
            )}
          </View>
        </Tap>
      ) : (
        <Text style={{ color: colors.textMuted, fontSize: 13 }}>{NO_TRADE_BINDER}</Text>
      )}
    </View>
  );
}
