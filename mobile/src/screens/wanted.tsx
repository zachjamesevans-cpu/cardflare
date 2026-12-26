import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";

import type { StackParams } from "../../App";
import {
  getNearbyMatches,
  markMatchesSeen,
  openDirectThread,
  serverMessage,
  storedAccessToken,
  type MatchPerson,
  type NearbyMatchCard,
  type NearbyMatchesPage,
} from "../api";
import { avatarOverhang } from "../avatar-geometry";
import { mentionLabel, type CardMention } from "../card-mentions";
import {
  hasLine,
  MATCHES_EARLIER,
  MATCHES_EMPTY,
  MATCHES_NEW,
  matchDraft,
  NEARBY_MATCHES,
  shortMiles,
  wantsLine,
} from "../nearby-shared";
import { PlayerAvatar } from "../player-avatar";
import { colors, gutter, spacing } from "../theme";
import { CardImage, ErrorLine, Loading, Tap } from "../ui";

/** A row's face, and the room its worn ring needs past the picture. */
const FACE = 44;
const OVERHANG = Math.min(avatarOverhang(FACE), spacing(3));
/** The cards at a row's end: a quarter bigger than before, two at most. */
const THUMB = 38;

/**
 * NEARBY MATCHES (2026-12-26): one ranked list of the people near you
 * who match you, either way. Agreed with the founder after a design
 * review: one list, not two tabs (somebody who has your want AND wants
 * your card is the best thing here, and tabs split them), two-way
 * trades first, New then Earlier, the cards named on the row.
 *
 * The ROW is the tap: the conversation with them, the first line written
 * with the cards as @ mentions, never sent until you send it. A card
 * opens the card; the face opens the profile. No sheet in between, no
 * buttons on the rows, no prices: CardFlare finds the interest, the two
 * of them set the terms.
 *
 * Reached from the row at the top of Nearby, the daily push and its
 * inbox row. The website's /feed/wanted is the same list.
 */
export function WantedNearYouScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const [page, setPage] = useState<NearbyMatchesPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seen = useRef(false);
  /* The first load's New/Earlier, by player, for the life of the screen. */
  const firstNew = useRef<Map<string, boolean> | null>(null);

  useEffect(() => {
    navigation.setOptions({ title: NEARBY_MATCHES });
  }, [navigation]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const next = await getNearbyMatches();
      /*
       * New stays new for the whole visit. The list reloads on focus and
       * the server has marked everything seen by then, so coming back
       * from a chat would move every row under Earlier. The first load
       * decides each person's heading; somebody who turns up later keeps
       * the server's word.
       */
      if (!firstNew.current) {
        firstNew.current = new Map(next.people.map((person) => [person.player.playerId, person.isNew]));
      }
      const kept = firstNew.current;
      setPage({
        ...next,
        people: next.people.map((person) => ({
          ...person,
          isNew: kept.get(person.player.playerId) ?? person.isNew,
        })),
      });
      /* What was new is drawn as new this visit; from now on it is earlier. */
      if (!seen.current) {
        seen.current = true;
        void markMatchesSeen().catch(() => {});
      }
    } catch (caught) {
      setError(serverMessage(caught) ?? "Could not load this. Try again in a moment.");
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  /* The row: the conversation, the first line written. */
  const open = async (person: MatchPerson) => {
    if (!(await storedAccessToken())) {
      navigation.navigate("SignIn");
      return;
    }
    const first = person.player.displayName.split(" ")[0];
    const has = person.has[0] ?? null;
    const wants = person.wants[0] ?? null;
    const hasLabel = has ? mentionLabel(has.cardName, has.printingLabel) : null;
    const wantsLabel = wants ? mentionLabel(wants.cardName, wants.printingLabel) : null;
    const mentions: CardMention[] = [];
    if (has && hasLabel) mentions.push({ label: hasLabel, cardId: has.cardId, printingId: has.printingId });
    if (wants && wantsLabel && wantsLabel !== hasLabel)
      mentions.push({ label: wantsLabel, cardId: wants.cardId, printingId: wants.printingId });
    try {
      const threadId = person.threadId ?? (await openDirectThread(person.player.playerId)).threadId;
      if (!threadId) return;
      navigation.navigate("LocalThread", {
        threadId,
        draft: matchDraft(first, hasLabel, wantsLabel),
        draftMentions: mentions,
      });
    } catch (caught) {
      setError(serverMessage(caught) ?? "Could not open the conversation.");
    }
  };

  const fresh = page?.people.filter((person) => person.isNew) ?? [];
  const earlier = page?.people.filter((person) => !person.isNew) ?? [];
  const row = (person: MatchPerson) => (
    <MatchRow
      key={person.player.playerId}
      person={person}
      onPress={() => void open(person)}
      onFace={() => navigation.navigate("PlayerProfile", { playerId: person.player.playerId })}
      onCard={(card) => navigation.navigate("Card", { cardId: card.cardId, printingId: card.printingId })}
    />
  );

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.canvas }}
      contentContainerStyle={{ paddingHorizontal: gutter, paddingTop: spacing(1), paddingBottom: spacing(10) }}
    >
      <ErrorLine message={error} />
      {!page && !error ? <Loading /> : null}
      {page && page.people.length === 0 ? (
        <Text style={{ color: colors.textMuted, fontSize: 14, textAlign: "center", paddingVertical: spacing(12) }}>
          {MATCHES_EMPTY}
        </Text>
      ) : null}
      {fresh.length > 0 ? <Heading>{MATCHES_NEW}</Heading> : null}
      {fresh.map(row)}
      {fresh.length > 0 && earlier.length > 0 ? <Heading>{MATCHES_EARLIER}</Heading> : null}
      {earlier.map(row)}
    </ScrollView>
  );
}

function Heading({ children }: { children: string }) {
  return (
    <Text
      accessibilityRole="header"
      style={{
        color: colors.textPrimary,
        fontSize: 15,
        fontWeight: "700",
        marginTop: spacing(3),
        marginBottom: spacing(1),
      }}
    >
      {children}
    </Text>
  );
}

/**
 * One person: face, name · distance, what they have and what they want
 * (both, for a two-way trade), their own words in one line, and the
 * cards at the end, one from each side for a two-way trade.
 */
function MatchRow({
  person,
  onPress,
  onFace,
  onCard,
}: {
  person: MatchPerson;
  onPress: () => void;
  onFace: () => void;
  onCard: (card: NearbyMatchCard) => void;
}) {
  const name = person.player.displayName;
  const has = hasLine(person.has);
  const wants = wantsLine(person.wants);
  const shown: NearbyMatchCard[] =
    person.kind === "mutual" && person.has[0] && person.wants[0]
      ? [person.has[0], person.wants[0]]
      : (person.has.length > 0 ? person.has : person.wants).slice(0, 2);
  return (
    <Tap
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[name, has, wants, "Message"].filter(Boolean).join(". ")}
      style={{ flexDirection: "row", alignItems: "center", gap: spacing(3), paddingVertical: spacing(2.5) }}
    >
      <Tap onPress={onFace} accessibilityLabel={`${name}'s profile`} hitSlop={4} style={{ padding: OVERHANG / 2 }}>
        <PlayerAvatar
          displayName={name}
          seed={person.player.playerId}
          avatarUrl={person.player.avatarUrl}
          frame={person.player.frame}
          ring={person.player.ring}
          aura={person.player.aura}
          ringArt={person.player.ringArt}
          auraArt={person.player.auraArt}
          size={FACE}
        />
      </Tap>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "600" }}>
          {name}
          <Text style={{ color: colors.textMuted, fontWeight: "400" }}>{` · ${shortMiles(person.miles)}`}</Text>
        </Text>
        {has ? (
          <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 13 }}>
            {has}
          </Text>
        ) : null}
        {wants ? (
          <Text numberOfLines={1} style={{ color: colors.textSecondary, fontSize: 13 }}>
            {wants}
          </Text>
        ) : null}
        {person.note ? (
          <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 13, fontStyle: "italic" }}>
            {`“${person.note}”`}
          </Text>
        ) : null}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(1.5) }}>
        {shown.map((card) => (
          <Tap
            key={`${card.cardId}-${card.printingId ?? ""}`}
            onPress={() => onCard(card)}
            accessibilityLabel={card.cardName}
          >
            <CardImage imageUrl={card.imageUrl} width={THUMB} name={card.cardName} cardNumber={card.cardNumber} />
          </Tap>
        ))}
      </View>
    </Tap>
  );
}
