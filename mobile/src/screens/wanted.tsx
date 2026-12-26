import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useCallback, useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { StackParams } from "../../App";
import { DotsButton, SheetBackdrop } from "../action-menu";
import {
  getHaveNearYou,
  getWantedNearYou,
  serverMessage,
  setLocalTrade,
  type HavePerson,
  type NearbyMatch,
  type WantedGroup,
  type WantedPage,
} from "../api";
import { HeldRing } from "../held-ring";
import { answerDraft, WANTED_PRIVATE_LINE, wantedCountLine } from "../nearby-shared";
import { SwipeToClose } from "../sheet-swipe";
import { colors, gutter, radius, spacing } from "../theme";
import { Button, Card, CardImage, ErrorLine, Loading, Muted, Tap } from "../ui";
import { avatarOverhang } from "../avatar-geometry";
import { HaveSection, PERSON_AVATAR, PersonRow } from "../wanted-near-you";

/* Room for the widest thing a row's avatar can wear (PERSON_AVATAR),
   up to the sheet's own padding: the list borrows that back, and the
   last points of the widest glow are a whisper nobody misses. */
const OVERHANG = Math.min(avatarOverhang(PERSON_AVATAR), spacing(4));

const COLUMNS = 3;
const GAP = spacing(3);

/**
 * "Wanted near you", as your binder: the cards of yours somebody near
 * you wants, in a grid, each wearing how many people want it. Tap one
 * and its people slide up. The founder, of the list this replaced:
 * "seems like a lot of info for someone." The first screen is card art
 * and numbers; people appear only for the card you picked. The
 * website's page is the same (src/app/feed/wanted/page.tsx).
 *
 * Most wanted first, and closest first inside a card: the order a
 * person would pick, so there is nothing to sort.
 *
 * LIVE: read again every time the screen comes into view, so somebody
 * who took their Flare down is gone from it.
 *
 * Below the grid, "Have cards you want": people near you whose public
 * trade binders or Flares hold cards you want, each with Message.
 * `show: "have"` (the daily digest's tap about them) puts it first.
 */
export function WantedNearYouScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const route = useRoute<RouteProp<StackParams, "WantedNearYou">>();
  const { width } = useWindowDimensions();
  const [page, setPage] = useState<WantedPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [openCard, setOpenCard] = useState<string | null>(route.params?.cardId ?? null);
  const [have, setHave] = useState<HavePerson[]>([]);
  const haveFirst = route.params?.show === "have";

  const load = useCallback(async () => {
    setError(null);
    /* The second section is extra: if it cannot be read, the grid
       still shows and the section stays away. */
    void getHaveNearYou()
      .then((result) => setHave(result.people))
      .catch(() => {});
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

  const tile = Math.floor((width - gutter * 2 - GAP * (COLUMNS - 1)) / COLUMNS);
  const open = page?.groups.find((group) => group.card.cardId === openCard) ?? null;

  return (
    <>
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.canvas }}
        contentContainerStyle={{ padding: gutter, gap: spacing(4), paddingBottom: spacing(10) }}
      >
        {page && page.totalPeople > 0 ? (
          <View style={{ gap: 2 }}>
            <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "600" }}>
              {wantedCountLine(page.totalPeople)}
            </Text>
            <Muted>{WANTED_PRIVATE_LINE}</Muted>
          </View>
        ) : null}

        <ErrorLine message={error} />
        {!page && !error ? <Loading /> : null}

        {haveFirst ? (
          <HaveSection
            people={have}
            onOpenProfile={(playerId) => navigation.navigate("PlayerProfile", { playerId })}
          />
        ) : null}

        {page && page.groups.length === 0 ? (
          <Card style={{ alignItems: "center", paddingVertical: spacing(10) }}>
            <Ionicons name="location-outline" size={24} color={colors.textMuted} />
            <Muted>
              Nobody near you is looking for your cards right now. When someone is, they
              show up here.
            </Muted>
          </Card>
        ) : null}

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: GAP }}>
          {page?.groups.map((group) => (
            <WantedTile
              key={group.card.cardId}
              group={group}
              width={tile}
              onPress={() => setOpenCard(group.card.cardId)}
            />
          ))}
        </View>

        {page && page.nextOffset !== null ? (
          <Button
            label="Show more cards"
            variant="secondary"
            busy={more}
            onPress={() => void loadMore()}
          />
        ) : null}

        {!haveFirst ? (
          <HaveSection
            people={have}
            onOpenProfile={(playerId) => navigation.navigate("PlayerProfile", { playerId })}
          />
        ) : null}
      </ScrollView>

      {open ? (
        <PeopleForCard
          group={open}
          onClose={() => setOpenCard(null)}
          onOpenThread={(threadId) => {
            setOpenCard(null);
            navigation.navigate("LocalThread", { threadId });
          }}
          onCompose={(person) => {
            setOpenCard(null);
            navigation.navigate("NewMessage", {
              ask: person.ask,
              withName: person.wanter.displayName,
              withPlayerId: person.wanter.playerId,
              withAvatarUrl: person.wanter.avatarUrl,
              cardName: person.card.cardName,
              imageUrl: person.card.imageUrl,
              draft: answerDraft(person.card.cardName),
            });
          }}
          onStopped={() => {
            setOpenCard(null);
            void load();
          }}
        />
      ) : null}
    </>
  );
}

/** One card in the grid: the art, ringed as yours, and how many want it. */
function WantedTile({
  group,
  width,
  onPress,
}: {
  group: WantedGroup;
  width: number;
  onPress: () => void;
}) {
  const count = group.people.length;
  return (
    <Tap
      accessibilityLabel={`${group.card.cardName}, ${count} ${count === 1 ? "person wants" : "people want"} it`}
      onPress={onPress}
    >
      <View>
        <CardImage
          imageUrl={group.card.imageUrl}
          width={width}
          name={group.card.cardName}
          cardNumber={group.card.cardNumber}
          youHave={{ kind: group.card.match, count: 0 }}
        />
        <HeldRing match={group.card.match} />
        <CountBadge count={count} cardWidth={width} />
      </View>
    </Tap>
  );
}

/**
 * The card's corner, the same curve CardImage draws (ui.tsx frame:
 * radius.control / 2). The badge takes it on every corner.
 */
const CARD_CORNER = radius.control / 2;

/**
 * How many people near you want it, tucked INTO the card's top-right
 * corner rather than perched on it. The founder: "i dont like ... how
 * the number of people is clipping into the card - maybe it can be a
 * rounded square instead of a circle. the curves on the corners should
 * match the exact curvature of a card." Flush to the corner, its own
 * corners the card's radius, so the outer one runs along the card's
 * curve and the badge reads as part of the card. The website's grid is
 * the same (src/components/nearby/wanted-list.tsx).
 */
function CountBadge({ count, cardWidth }: { count: number; cardWidth: number }) {
  const side = Math.max(24, Math.round(cardWidth * 0.24));
  return (
    <View
      style={{
        position: "absolute",
        top: 0,
        right: 0,
        minWidth: side,
        height: side,
        paddingHorizontal: 5,
        borderRadius: CARD_CORNER,
        backgroundColor: colors.accent,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text
        style={{
          color: colors.accentContrast,
          fontSize: Math.round(side * 0.5),
          fontWeight: "800",
        }}
      >
        {count}
      </Text>
    </View>
  );
}

/**
 * One card's people, sliding up from the bottom: closest first, the
 * ones already messaged at the foot. "Not trading this anymore" is
 * behind the three dots, out of the way of the thing you came to do.
 */
function PeopleForCard({
  group,
  onClose,
  onOpenThread,
  onCompose,
  onStopped,
}: {
  group: WantedGroup;
  onClose: () => void;
  onOpenThread: (threadId: string) => void;
  onCompose: (person: NearbyMatch) => void;
  onStopped: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const count = group.people.length;

  /* A different card is a fresh sheet. */
  useEffect(() => {
    setMenu(false);
    setError(null);
  }, [group.card.cardId]);

  const stop = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await setLocalTrade(group.haveEntryId, false);
      onStopped();
    } catch (caught) {
      setError(serverMessage(caught) ?? "Could not save that.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <SheetBackdrop />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <Pressable onPress={onClose} style={{ flex: 1, justifyContent: "flex-end" }}>
          <SwipeToClose
            onClose={onClose}
            style={{
              backgroundColor: colors.surface,
              borderTopLeftRadius: radius.panel,
              borderTopRightRadius: radius.panel,
              borderWidth: 1,
              borderColor: colors.border,
              padding: spacing(4),
              paddingBottom: spacing(4) + insets.bottom,
              gap: spacing(3),
              maxHeight: "80%",
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(3) }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  numberOfLines={1}
                  style={{ color: colors.textPrimary, fontSize: 17, fontWeight: "700" }}
                >
                  {group.card.cardName}
                </Text>
                <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                  {`${count} ${count === 1 ? "person wants" : "people want"} this`}
                  {group.card.match === "other-printing" ? " · You have another printing" : ""}
                </Text>
              </View>
              <DotsButton label="More for this card" onPress={() => setMenu(!menu)} />
            </View>

            {menu ? (
              <Tap
                accessibilityLabel={`Not trading ${group.card.cardName} anymore`}
                disabled={busy}
                onPress={() => void stop()}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: spacing(2),
                  borderRadius: radius.control,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.elevated,
                  padding: spacing(3),
                }}
              >
                <Ionicons name="close-circle-outline" size={18} color={colors.textSecondary} />
                <Text style={{ color: colors.textPrimary, fontWeight: "600" }}>
                  {busy ? "Saving…" : "Not trading this anymore"}
                </Text>
              </Tap>
            ) : null}
            <ErrorLine message={error} />

            {/* A scroll view clips at its edge, and a worn ring or aura
                reaches past the picture's: room for it on every side,
                taken back from the margin so the faces still line up
                with the card's name above. */}
            <ScrollView
              keyboardShouldPersistTaps="handled"
              style={{ marginHorizontal: -OVERHANG }}
              contentContainerStyle={{ gap: spacing(3), padding: OVERHANG }}
            >
              {group.people.map((person) => (
                <PersonRow
                  key={`${person.ask.kind}-${person.ask.id}`}
                  person={person}
                  onOpenThread={onOpenThread}
                  onCompose={() => onCompose(person)}
                />
              ))}
            </ScrollView>
          </SwipeToClose>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}
