import { useFocusEffect, useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import type { StackParams } from "../../App";
import { ActionSheet, type ActionItem } from "../action-menu";
import {
  getHaveNearYou,
  getWantedNearYou,
  openDirectThread,
  serverMessage,
  setLocalTrade,
  storedAccessToken,
  type HavePerson,
  type NearbyMatch,
  type WantedGroup,
  type WantedPage,
} from "../api";
import { avatarOverhang } from "../avatar-geometry";
import {
  answerDraft,
  HAVE_EMPTY,
  NEAR_YOU_TITLE,
  NOT_TRADING,
  personLine,
  TAB_HAVE,
  TAB_WANT,
  tabLabel,
  WANT_EMPTY,
  WANTED_PRIVATE_LINE,
  type NearYouTab,
} from "../nearby-shared";
import { PlayerAvatar } from "../player-avatar";
import { colors, gutter, spacing } from "../theme";
import { CardImage, ErrorLine, Loading, Tap } from "../ui";

/** A row's face, and the room its worn ring needs past the picture. */
const FACE = 44;
const OVERHANG = Math.min(avatarOverhang(FACE), spacing(3));
/** The little cards at a row's end. */
const THUMB = 30;

/**
 * NEAR YOU (2026-12-26, the redesign): one list of people, two tabs.
 * The founder, of the people list stacked on a card grid it replaces:
 * "this looks like hot ass", then "app needs to be sleek and sexy.
 * unified design language."
 *
 * "Have your wants": people near you whose public trade binders or open
 * Flares hold cards you want. "Want your cards": people near you hunting
 * cards from your binder, one row per person however many cards. Every
 * row is the same: their face, their name, the cards and how far, the
 * cards themselves small at the end. The ROW is the button: it opens the
 * conversation (the one you have, or a new one about the card). The face
 * opens their profile. "Not trading this anymore" is a long press.
 *
 * The daily digest's tap lands on the tab it was about (`show`). The
 * website's /feed/wanted is the same page with the same words.
 */
export function WantedNearYouScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const route = useRoute<RouteProp<StackParams, "WantedNearYou">>();
  const [page, setPage] = useState<WantedPage | null>(null);
  const [have, setHave] = useState<HavePerson[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [menu, setMenu] = useState<ActionItem[] | null>(null);
  const [tab, setTab] = useState<NearYouTab>(route.params?.show === "have" ? "have" : "want");

  useEffect(() => {
    navigation.setOptions({ title: NEAR_YOU_TITLE });
  }, [navigation]);

  const load = useCallback(async () => {
    setError(null);
    void getHaveNearYou()
      .then((result) => setHave(result.people))
      .catch(() => setHave((current) => current ?? []));
    try {
      setPage(await getWantedNearYou("most", 0));
    } catch (caught) {
      setError(serverMessage(caught) ?? "Could not load this. Try again in a moment.");
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const loadMore = async () => {
    if (!page || page.nextOffset === null || more) return;
    setMore(true);
    try {
      const next = await getWantedNearYou("most", page.nextOffset);
      setPage({ ...next, groups: [...page.groups, ...next.groups] });
    } catch (caught) {
      setError(serverMessage(caught) ?? "Could not load more.");
    } finally {
      setMore(false);
    }
  };

  const wanters = useMemo(() => peopleOf(page?.groups ?? []), [page]);

  /* A row opens a conversation: the one you have, or a new one. */
  const openWanter = (person: WantPerson) => {
    const first = person.asks[0];
    if (person.threadId) {
      navigation.navigate("LocalThread", { threadId: person.threadId });
      return;
    }
    navigation.navigate("NewMessage", {
      ask: first.match.ask,
      withName: person.wanter.displayName,
      withPlayerId: person.wanter.playerId,
      withAvatarUrl: person.wanter.avatarUrl,
      cardName: first.match.card.cardName,
      imageUrl: first.match.card.imageUrl,
      draft: answerDraft(first.match.card.cardName),
    });
  };

  const openHaver = async (person: HavePerson) => {
    if (!(await storedAccessToken())) {
      navigation.navigate("SignIn");
      return;
    }
    try {
      const result = await openDirectThread(person.player.playerId);
      if (result.threadId) navigation.navigate("LocalThread", { threadId: result.threadId });
    } catch (caught) {
      setError(serverMessage(caught) ?? "Could not open the conversation.");
    }
  };

  /* Long press: stop trading one of the cards they asked about. */
  const manage = (person: WantPerson) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setMenu(
      person.asks.map(({ match, group }) => ({
        key: group.haveEntryId,
        label: NOT_TRADING(match.card.cardName),
        icon: "close-circle-outline",
        onPress: () => {
          void setLocalTrade(group.haveEntryId, false)
            .then(() => load())
            .catch((caught) => setError(serverMessage(caught) ?? "Could not save that."));
        },
      })),
    );
  };

  const openProfile = (playerId: string) => navigation.navigate("PlayerProfile", { playerId });
  const haveCount = have?.length ?? 0;
  const loading = tab === "want" ? !page && !error : have === null;

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <TabStrip
        tab={tab}
        onTab={setTab}
        haveLabel={tabLabel(TAB_HAVE, haveCount)}
        wantLabel={tabLabel(TAB_WANT, wanters.length)}
      />
      <ScrollView contentContainerStyle={{ paddingHorizontal: gutter, paddingTop: spacing(2), paddingBottom: spacing(10) }}>
        <ErrorLine message={error} />
        {loading ? <Loading /> : null}

        {tab === "have" && have
          ? have.length === 0
            ? <Empty line={HAVE_EMPTY} />
            : have.map((person) => (
                <PersonListRow
                  key={person.player.playerId}
                  face={person.player}
                  name={person.player.displayName}
                  line={personLine(person.cards.map((card) => card.cardName), person.miles)}
                  cards={person.cards.map((card) => ({ id: card.cardId, name: card.cardName, imageUrl: card.imageUrl }))}
                  onPress={() => void openHaver(person)}
                  onFace={() => openProfile(person.player.playerId)}
                />
              ))
          : null}

        {tab === "want" && page
          ? wanters.length === 0
            ? <Empty line={WANT_EMPTY} />
            : wanters.map((person) => (
                <PersonListRow
                  key={person.wanter.playerId}
                  face={person.wanter}
                  name={person.wanter.displayName}
                  line={personLine(person.asks.map(({ match }) => match.card.cardName), person.miles)}
                  note={person.note}
                  cards={person.asks.map(({ match }) => ({
                    id: match.card.cardId,
                    name: match.card.cardName,
                    imageUrl: match.card.imageUrl,
                  }))}
                  onPress={() => openWanter(person)}
                  onFace={() => openProfile(person.wanter.playerId)}
                  onLongPress={() => manage(person)}
                />
              ))
          : null}

        {tab === "want" && page && page.nextOffset !== null ? (
          <Tap
            onPress={() => void loadMore()}
            disabled={more}
            style={{ alignItems: "center", paddingVertical: spacing(4), opacity: more ? 0.5 : 1 }}
          >
            <Text style={{ color: colors.textSecondary, fontSize: 14, fontWeight: "600" }}>
              Show more
            </Text>
          </Tap>
        ) : null}

        <Text style={{ color: colors.textMuted, fontSize: 12, textAlign: "center", marginTop: spacing(6) }}>
          {WANTED_PRIVATE_LINE}
        </Text>
      </ScrollView>
      <ActionSheet items={menu} onClose={() => setMenu(null)} />
    </View>
  );
}

/** One wanter, with every card of yours they asked about. */
interface WantPerson {
  wanter: NearbyMatch["wanter"];
  miles: number;
  note: string | null;
  threadId: string | null;
  asks: { match: NearbyMatch; group: WantedGroup }[];
}

/** The grid's groups (by card) turned into people, closest first. */
function peopleOf(groups: WantedGroup[]): WantPerson[] {
  const byPlayer = new Map<string, WantPerson>();
  for (const group of groups) {
    for (const match of group.people) {
      const key = match.wanter.playerId;
      const person =
        byPlayer.get(key) ??
        ({ wanter: match.wanter, miles: match.miles, note: null, threadId: null, asks: [] } as WantPerson);
      person.asks.push({ match, group });
      person.miles = Math.min(person.miles, match.miles);
      person.note = person.note ?? match.note ?? null;
      person.threadId = person.threadId ?? match.threadId;
      byPlayer.set(key, person);
    }
  }
  return [...byPlayer.values()].sort((a, b) => b.asks.length - a.asks.length || a.miles - b.miles);
}

/** The two tabs, the store page's strip: words and a lime underline. */
function TabStrip({
  tab,
  onTab,
  haveLabel,
  wantLabel,
}: {
  tab: NearYouTab;
  onTab: (tab: NearYouTab) => void;
  haveLabel: string;
  wantLabel: string;
}) {
  const one = (key: NearYouTab, label: string) => {
    const on = tab === key;
    return (
      <Pressable
        key={key}
        onPress={() => {
          if (!on) void Haptics.selectionAsync().catch(() => {});
          onTab(key);
        }}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        style={{ flex: 1, height: 44, alignItems: "center", justifyContent: "center" }}
      >
        <Text style={{ color: on ? colors.textPrimary : colors.textMuted, fontSize: 14, fontWeight: on ? "700" : "500" }}>
          {label}
        </Text>
        <View
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: 2,
            backgroundColor: on ? colors.accent : "transparent",
          }}
        />
      </Pressable>
    );
  };
  return (
    <View
      accessibilityRole="tablist"
      style={{ flexDirection: "row", borderBottomWidth: 1, borderBottomColor: colors.border }}
    >
      {one("have", haveLabel)}
      {one("want", wantLabel)}
    </View>
  );
}

/**
 * One person: face, name, their cards and how far, a line of their own
 * words when they left one, and the cards small at the end. The row is
 * the tap; the face is the profile.
 */
function PersonListRow({
  face,
  name,
  line,
  note,
  cards,
  onPress,
  onFace,
  onLongPress,
}: {
  face: {
    playerId: string;
    displayName: string;
    avatarUrl: string | null;
    frame: string | null;
    ring?: string | null;
    aura?: string | null;
    ringArt?: NearbyMatch["wanter"]["ringArt"];
  };
  name: string;
  line: string;
  note?: string | null;
  cards: { id: string; name: string; imageUrl: string | null }[];
  onPress: () => void;
  onFace: () => void;
  onLongPress?: () => void;
}) {
  return (
    <Tap
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityLabel={`${name}. ${line}. Message`}
      style={{ flexDirection: "row", alignItems: "center", gap: spacing(3), paddingVertical: spacing(2.5) }}
    >
      <Tap onPress={onFace} accessibilityLabel={`${name}'s profile`} hitSlop={4} style={{ padding: OVERHANG / 2 }}>
        <PlayerAvatar
          displayName={face.displayName}
          seed={face.playerId}
          avatarUrl={face.avatarUrl}
          frame={face.frame}
          ring={face.ring ?? null}
          aura={face.aura ?? null}
          ringArt={face.ringArt ?? null}
          size={FACE}
        />
      </Tap>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "600" }}>
          {name}
        </Text>
        <Text numberOfLines={1} style={{ color: colors.textSecondary, fontSize: 13 }}>
          {line}
        </Text>
        {note ? (
          <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 13, fontStyle: "italic" }}>
            {`“${note}”`}
          </Text>
        ) : null}
      </View>
      <View style={{ flexDirection: "row" }} pointerEvents="none">
        {cards.slice(0, 3).map((card, index) => (
          <View key={card.id} style={{ marginLeft: index === 0 ? 0 : -THUMB * 0.45 }}>
            <CardImage imageUrl={card.imageUrl} width={THUMB} name={card.name} cardNumber="" />
          </View>
        ))}
      </View>
    </Tap>
  );
}

function Empty({ line }: { line: string }) {
  return (
    <Text style={{ color: colors.textMuted, fontSize: 14, textAlign: "center", paddingVertical: spacing(12) }}>
      {line}
    </Text>
  );
}
