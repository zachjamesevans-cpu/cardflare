import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { useTabReset } from "../tab-reset";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, RefreshControl, ScrollView, Text, View } from "react-native";

import type { StackParams } from "../../App";
import {
  getLocal,
  listLocalThreads,
  openLocalThread,
  setLocalRadius,
  storedAccessToken,
  type LocalFeed,
  type LocalFlare,
  type LocalThread,
} from "../api";
import { cachedPlayerId, readCache, writeCache } from "../cache";
import { LOCAL_RADII, MESSAGE_MAX_LENGTH, agoLabel, milesLabel } from "../local-shared";
import { haveLocationPermission, requestCoords, type Coords } from "../location";
import { NearbyLocationAsk } from "../nearby-location-ask";
import { PlayerAvatar } from "../player-avatar";
import { QuantityBadge } from "../quantity-badge";
import { MySupportRows, SupportQueueView, SupportTabs, useSupport } from "../support";
import { StoreConversationRows, useStoreConversations } from "../store-conversations";
import type { InboxTab } from "../support-copy";
import { colors, gutter, radius, spacing } from "../theme";
import { useTabBarInset } from "../glass";
import {
  Body,
  Button,
  Card,
  CardImage,
  ErrorLine,
  Input,
  Muted,
  Tap,
  Title,
  type ZoomCard,
} from "../ui";
import { SendButton } from "../send-button";
import { previewWithoutPostLink } from "../post-link";
import { refreshTick } from "../refresh-tick";
import { setUnreadMessages, totalUnread } from "../unread-messages";

/**
 * Local — the tab that took Room's place in the bar.
 *
 * The founder's reframe: Room was a screen for four nights a month, and
 * the live room rides the Feed as a banner now. This slot goes to the
 * other twenty-six days: every Flare posted at a store near you, and
 * the conversations they start. "I have this" is the hinge — it opens a
 * thread tied to that exact card, and it is deliberately the ONLY way
 * to message anybody.
 *
 * Location follows the standing rules: a granted permission sends
 * coordinates that ride one request and are never stored; otherwise the
 * profile ZIP's centroid answers; with neither, the screen IS the ask.
 * Distance arrives as a number the server computed — no coordinate of
 * any store or player ever reaches the app.
 */

type Row =
  | { kind: "radius" }
  | { kind: "threads-heading" }
  | { kind: "thread"; thread: LocalThread }
  | { kind: "flares-heading" }
  | { kind: "flare"; flare: LocalFlare }
  | { kind: "group"; flares: LocalFlare[] }
  | { kind: "empty" }
  | { kind: "no-threads" };

export function LocalScreen({
  threadsOnly = false,
}: {
  /** Local switched off: the conversations people already had, and
      nothing near-you at all. See src/local-enabled.ts. */
  threadsOnly?: boolean;
}) {
  /* Tapping Messages again: back to the top (tab-reset.ts). */
  const threadList = useRef<FlatList<Row>>(null);
  useTabReset(() => threadList.current?.scrollToOffset({ offset: 0, animated: true }));
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const tabInset = useTabBarInset();

  const [feed, setFeed] = useState<LocalFeed | null>(null);
  const [threads, setThreads] = useState<LocalThread[]>([]);
  /* Talking to cardflare (src/support.tsx): your conversations and, for
     support access, the Support and Suggestions inboxes. */
  const support = useSupport();
  /* Stores you have written to (the store inbox, 2026-12-25). */
  const storeRows = useStoreConversations();
  const [box, setBox] = useState<InboxTab>("inbox");
  /* True once the list is known - from the last visit's copy or a fresh
     read - so "no conversations yet" never flashes before the real list
     lands. */
  const [threadsKnown, setThreadsKnown] = useState(false);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  /* Set once a fresh read has painted, so a slow disk read never paints
     an older list over it. */
  const fresh = useRef(false);

  /*
   * The last visit's conversations, painted at once. The founder:
   * "messages takes a second to load too. please make sure that stays
   * cached". The list started empty on every open and waited for the
   * network; now the disk copy shows while the fresh read lands over it.
   */
  useEffect(() => {
    let live = true;
    void (async () => {
      const playerId = await cachedPlayerId();
      if (!playerId) return;
      const cached = await readCache<LocalThread[]>("threads", playerId);
      if (!live || !cached || fresh.current) return;
      setThreads(cached);
      setThreadsKnown(true);
      setSignedIn((was) => was ?? true);
    })();
    return () => {
      live = false;
    };
  }, []);
  const [refreshing, setRefreshing] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  /*
   * The coordinate this feed was read with, kept for as long as the tab
   * is mounted. Posting needs an origin too, and the profile ZIP is not
   * the only one Local accepts — reading it from a device and then being
   * told to go and type five digits before posting was a dead end of
   * exactly the kind this tab exists to remove. Never persisted.
   */
  const [at, setAt] = useState<Coords | null>(null);

  const load = useCallback(
    async (isCurrent: () => boolean = () => true) => {
      const token = await storedAccessToken();
      if (!isCurrent()) return;
      if (!token) {
        setSignedIn(false);
        return;
      }
      setSignedIn(true);

      /* A permission we already hold is used quietly; the screen never
       pops the system dialog on its own — the ask card does that. */
      let coords: Coords | null = null;
      if (!threadsOnly && (await haveLocationPermission())) {
        const outcome = await requestCoords();
        if (outcome.status === "granted") coords = outcome.coords;
      }
      if (!isCurrent()) return;
      setAt(coords);

      try {
        const [nextFeed, nextThreads] = await Promise.all([
          threadsOnly ? null : getLocal(coords),
          listLocalThreads(),
        ]);
        if (!isCurrent()) return;
        fresh.current = true;
        setFeed(nextFeed);
        setThreads(nextThreads.threads);
        setThreadsKnown(true);
        setFailure(null);
        /* The Messages tab's dot is counted from this same list, so it
           is set from here rather than read again (App.tsx skips its own
           refresh when Messages comes into focus). */
        setUnreadMessages(totalUnread(nextThreads.threads));
        const playerId = await cachedPlayerId();
        if (playerId) void writeCache("threads", playerId, nextThreads.threads);
      } catch {
        if (!isCurrent()) return;
        setFailure(
          threadsOnly
            ? "Messages could not load. Pull to try again."
            : "Local could not load. Pull to try again.",
        );
      }
    },
    [threadsOnly],
  );

  useFocusEffect(
    useCallback(() => {
      let current = true;
      void load(() => current);
      return () => {
        current = false;
      };
    }, [load]),
  );

  const refresh = async () => {
    refreshTick();
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  };

  if (signedIn === false) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.canvas,
          paddingHorizontal: gutter,
          paddingVertical: spacing(4),
        }}
      >
        <Card>
          <Title>{threadsOnly ? "Messages" : "Flares near you"}</Title>
          <Body>
            {threadsOnly
              ? "Your conversations about cards live here. Sign in to read them."
              : "Local shows every Flare posted near you, and lets you message the poster when you have the card. Sign in and it lights up."}
          </Body>
          <Button label="Sign in" onPress={() => navigation.navigate("SignIn")} />
        </Card>
      </View>
    );
  }

  if (feed && feed.source === "none") {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.canvas,
          paddingHorizontal: gutter,
          paddingVertical: spacing(4),
        }}
      >
        <Card>
          <Title>Flares near you</Title>
          <Body>
            Local shows every Flare posted near you, and you can message the poster when
            you have the card. It just needs to know roughly where you are, once.
          </Body>
          <NearbyLocationAsk onDone={() => void load()} intro={null} />
        </Card>
      </View>
    );
  }

  /* Inbox · Support · Suggestions (2026-11-29): the switcher for an
     account with support access, and everyone's own conversations with
     cardflare above the rest. Messages only, never Local's near-you view. */
  const showSupport = threadsOnly;
  const supportHeader = showSupport ? (
    <View style={{ gap: spacing(3), marginBottom: spacing(3) }}>
      {support.state?.access ? (
        <SupportTabs
          current={box}
          onChange={setBox}
          unread={{
            support: support.state.unread.support,
            suggestions: support.state.unread.suggestions,
          }}
        />
      ) : null}
      {box === "inbox" ? <MySupportRows rows={support.state?.conversations ?? []} /> : null}
      {box === "inbox" ? <StoreConversationRows rows={storeRows} /> : null}
    </View>
  ) : null;

  if (showSupport && box !== "inbox") {
    return (
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.canvas }}
        contentContainerStyle={{
          paddingHorizontal: gutter,
          paddingVertical: spacing(4),
          paddingBottom: spacing(4) + tabInset,
        }}
      >
        {supportHeader}
        <SupportQueueView queue={box} />
      </ScrollView>
    );
  }

  const rows: Row[] = [];
  if (feed) rows.push({ kind: "radius" });
  if (threads.length > 0) {
    if (!threadsOnly) rows.push({ kind: "threads-heading" });
    for (const thread of threads) rows.push({ kind: "thread", thread });
  } else if (threadsOnly && signedIn && threadsKnown) {
    rows.push({ kind: "no-threads" });
  }
  if (feed) {
    rows.push({ kind: "flares-heading" });
    if (feed.flares.length === 0) rows.push({ kind: "empty" });

    /*
     * Cards posted together stay together.
     *
     * The board has grouped a pasted deck under one folder since
     * `posted_batch` arrived — "decks posted in one paste group together,
     * not thirty loose rows" — and Local now carries the same batch id,
     * so it can do the same thing rather than scrolling somebody's whole
     * deck past everybody nearby one card at a time.
     */
    const seen = new Set<string>();
    for (const flare of feed.flares) {
      if (!flare.batchId) {
        rows.push({ kind: "flare", flare });
        continue;
      }
      if (seen.has(flare.batchId)) continue;
      seen.add(flare.batchId);

      const group = feed.flares.filter((other) => other.batchId === flare.batchId);
      if (group.length === 1) rows.push({ kind: "flare", flare });
      else rows.push({ kind: "group", flares: group });
    }
  }

  return (
    <FlatList
      ref={threadList}
      style={{ flex: 1, backgroundColor: colors.canvas }}
      contentContainerStyle={{
        paddingHorizontal: gutter,
        paddingVertical: spacing(4),
        gap: spacing(3),
        /* Clear of the floating tab bar. */
        paddingBottom: spacing(4) + tabInset,
      }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      data={rows}
      keyExtractor={(row, index) =>
        row.kind === "thread"
          ? row.thread.threadId
          : row.kind === "flare"
            ? row.flare.flareId
            : `${row.kind}-${index}`
      }
      ListHeaderComponent={
        <>
          {supportHeader}
          {failure ? <ErrorLine message={failure} /> : null}
        </>
      }
      renderItem={({ item }) => {
        switch (item.kind) {
          case "radius":
            return <RadiusRow current={feed!.radius} onSaved={() => void load()} />;
          case "threads-heading":
            return <Heading text="Messages" />;
          case "no-threads":
            return (
              <Card>
                <Title>No conversations yet</Title>
                <Body>
                  When somebody answers one of your Flares, the conversation lands here.
                </Body>
              </Card>
            );
          case "thread":
            return (
              <ThreadRow
                thread={item.thread}
                onOpen={() =>
                  navigation.navigate("LocalThread", { threadId: item.thread.threadId })
                }
              />
            );
          case "flares-heading":
            return <Heading text="Wanted near you" />;
          case "empty":
            return (
              <Card>
                <Title>Nothing on the boards within {feed!.radius} miles</Title>
                <Body>
                  Post the card you are looking for and anyone nearby can answer. Flares
                  posted at a store near you land here too.
                </Body>
              </Card>
            );
          case "group":
            return (
              <FlareGroup
                flares={item.flares}
                onThreadOpened={(threadId) =>
                  navigation.navigate("LocalThread", { threadId })
                }
              />
            );
          case "flare":
            return (
              <FlareRow
                flare={item.flare}
                onThreadOpened={(threadId) =>
                  navigation.navigate("LocalThread", { threadId })
                }
              />
            );
        }
      }}
    />
  );
}

/**
 * Saying what you are hunting, from wherever you are.
 *
 * The founder's brief for Local was "should be intuitive", and every
 * decision here is a subtraction to earn that: no room to join, no code
 * to scan, no store to pick, no form. Type a name or a number, tap the
 * card, it is up. One copy, happy to trade, is the assumption — the
 * common case should cost two taps, and the uncommon one can be edited
 * from the row afterwards.
 *
 * This posts. It never publishes a saved want: a list kept at home is
 * private, and choosing to be visible is the whole difference.
 */
function Heading({ text }: { text: string }) {
  return (
    <Text
      style={{
        color: colors.textSecondary,
        fontSize: 12,
        fontWeight: "700",
        letterSpacing: 1,
        textTransform: "uppercase",
        marginTop: spacing(2),
      }}
    >
      {text}
    </Text>
  );
}

/** The distances Local offers, as chips. Saving reloads the list. */
function RadiusRow({ current, onSaved }: { current: number; onSaved: () => void }) {
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState(current);

  const choose = async (radius: number) => {
    if (busy || radius === chosen) return;
    setChosen(radius);
    setBusy(true);
    try {
      await setLocalRadius(radius);
      onSaved();
    } catch {
      setChosen(current);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
      <Muted>Within</Muted>
      {LOCAL_RADII.map((radius) => (
        <Tap
          key={radius}
          onPress={() => void choose(radius)}
          disabled={busy}
          style={{
            paddingHorizontal: spacing(3),
            paddingVertical: spacing(1),
            borderRadius: 999,
            borderWidth: 1,
            borderColor: chosen === radius ? colors.accent : colors.borderStrong,
            backgroundColor: chosen === radius ? colors.accent : "transparent",
          }}
        >
          <Text
            style={{
              fontSize: 13,
              fontWeight: "700",
              color: chosen === radius ? colors.accentContrast : colors.textSecondary,
            }}
          >
            {radius} mi
          </Text>
        </Tap>
      ))}
    </View>
  );
}

/**
 * One conversation, one person: Instagram's Messages row. The founder
 * (2026-10-04): "Conversation should be person. Like this, showing
 * their profile pic." So the row is their face, their name, and the
 * last thing said; a card offer lives inside the conversation as a
 * message, never on the row. Unread is a dot, not a count. Plain rows,
 * no Card box, the way the screenshot reads.
 */
function ThreadRow({ thread, onOpen }: { thread: LocalThread; onOpen: () => void }) {
  const unread = thread.unread > 0;
  /* One line: a message can run to five now, and its line breaks would
     otherwise cut the preview off at the first of them. */
  const preview = previewWithoutPostLink(
    (thread.lastMessagePreview ?? "").replace(/\s+/g, " ").trim(),
  );
  return (
    <Tap onPress={onOpen}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: spacing(3),
          paddingVertical: spacing(1),
        }}
      >
        <PlayerAvatar
          displayName={thread.withName}
          seed={thread.withPlayerId}
          avatarUrl={thread.withAvatarUrl}
          size={56}
        />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            numberOfLines={1}
            style={{
              color: colors.textPrimary,
              fontSize: 15,
              fontWeight: unread ? "700" : "500",
            }}
          >
            {thread.withName}
          </Text>
          <View style={{ flexDirection: "row", marginTop: 2 }}>
            <Text
              numberOfLines={1}
              style={{
                flexShrink: 1,
                color: unread ? colors.textPrimary : colors.textSecondary,
                fontSize: 13,
                fontWeight: unread ? "600" : "400",
              }}
            >
              {thread.lastFromYou ? "You: " + preview : preview}
            </Text>
            <Text
              style={{
                color: unread ? colors.textPrimary : colors.textSecondary,
                fontSize: 13,
                fontWeight: unread ? "600" : "400",
              }}
            >
              {" · "}
              {agoLabel(thread.lastMessageAt)}
            </Text>
          </View>
        </View>
        {unread ? (
          <View
            accessibilityLabel="Unread"
            style={{
              width: 10,
              height: 10,
              borderRadius: 5,
              backgroundColor: colors.accent,
            }}
          />
        ) : null}
      </View>
    </Tap>
  );
}

/**
 * Several cards posted in one act, shown as one post.
 *
 * The founder asked for it and the board already had it: a deck put up
 * together reads as one thing with its cards inside, not as thirty
 * separate rows between other people's. The header carries what the
 * whole group has in common — who, where, how far, when — so each card
 * underneath is just the card.
 *
 * Every image opens the same zoom the rest of the app uses, with the
 * group as its shelf, so a swipe walks the deck.
 */
function FlareGroup({
  flares,
  onThreadOpened,
}: {
  flares: LocalFlare[];
  onThreadOpened: (threadId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const lead = flares[0];
  if (!lead) return null;

  const shelf: ZoomCard[] = flares.map((flare) => ({
    imageUrl: flare.imageUrl,
    name: flare.cardName,
    cardNumber: flare.cardNumber,
    caption: flare.printingLabel,
    note: flare.note,
    lookingFor: flare.quantity,
    direction: flare.intent === "showcase" ? "showcase" : "want",
  }));

  return (
    <Card>
      <Tap onPress={() => setOpen((was) => !was)}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              numberOfLines={1}
              style={{ color: colors.textPrimary, fontWeight: "700" }}
            >
              {lead.deckLabel?.trim() || `${flares.length} cards`}
            </Text>
            <Text
              numberOfLines={1}
              style={{ color: colors.textSecondary, fontSize: 13, marginTop: 2 }}
            >
              {lead.poster.name}
              {lead.isYours ? " (you)" : ""}
              {lead.storeName ? ` · ${lead.storeName}` : ""} · {milesLabel(lead.miles)}{" "}
              · {agoLabel(lead.postedAt)}
            </Text>
          </View>
          <Text style={{ color: colors.textMuted, fontSize: 13 }}>
            {open ? "▴" : `${flares.length} ▾`}
          </Text>
        </View>
      </Tap>

      {/* The faces, always — a group nobody can see into is a headline
          with no story. Tapping one opens the zoom on the whole deck. */}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing(2) }}>
        {flares.map((flare, index) => (
          <CardImage
            key={flare.flareId}
            imageUrl={flare.imageUrl}
            width={48}
            name={flare.cardName}
            cardNumber={flare.cardNumber}
            caption={flare.printingLabel}
            note={flare.note}
            lookingFor={flare.quantity}
            direction={flare.intent === "showcase" ? "showcase" : "want"}
            siblings={shelf}
            position={index}
          />
        ))}
      </View>

      {open
        ? flares.map((flare) => (
            <FlareRow
              key={flare.flareId}
              flare={flare}
              onThreadOpened={onThreadOpened}
            />
          ))
        : null}
    </Card>
  );
}

function FlareRow({
  flare,
  onThreadOpened,
}: {
  flare: LocalFlare;
  onThreadOpened: (threadId: string) => void;
}) {
  const [composing, setComposing] = useState(false);

  const accepts =
    flare.acceptsTrade && flare.acceptsCash
      ? "trade or cash"
      : flare.acceptsCash
        ? "cash"
        : "trade";
  /* Only an offer names its direction: a want is what a Flare is, and
     the founder found the want label on every card redundant. */
  const terms = flare.intent === "showcase" ? `Offering · ${accepts}` : accepts;

  return (
    <Card>
      <View style={{ flexDirection: "row", gap: spacing(3) }}>
        {/* The same zoom the rest of the app uses — the founder: "should
            be able to click the images in local to do the same zoom view
            that we have throughout the rest of the app." A flat thumbnail
            here was the one card face in the product that did nothing
            when tapped. */}
        <CardImage
          imageUrl={flare.imageUrl}
          width={48}
          name={flare.cardName}
          cardNumber={flare.cardNumber}
          caption={flare.printingLabel}
          note={flare.note}
          lookingFor={flare.quantity}
          direction={flare.intent === "showcase" ? "showcase" : "want"}
        />

        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
            <Text
              numberOfLines={1}
              style={{ flexShrink: 1, color: colors.textPrimary, fontWeight: "700" }}
            >
              {flare.cardName}
            </Text>
            <QuantityBadge quantity={flare.quantity} size="md" />
          </View>
          <Text
            numberOfLines={1}
            style={{ color: colors.textMuted, fontSize: 12, fontFamily: "Menlo" }}
          >
            {flare.cardNumber}
            {flare.printingLabel ? ` · ${flare.printingLabel}` : ""}
          </Text>
          <Text
            numberOfLines={1}
            style={{ color: colors.textSecondary, fontSize: 13, marginTop: 2 }}
          >
            {flare.poster.name}
            {flare.isYours ? " (you)" : ""}
            {flare.storeName ? ` · ${flare.storeName}` : ""} · {milesLabel(flare.miles)}
          </Text>
          {flare.note ? (
            <Text
              numberOfLines={2}
              style={{ color: colors.textSecondary, fontSize: 13, marginTop: 2 }}
            >
              {flare.note}
            </Text>
          ) : null}
          <Muted>
            {`${terms.charAt(0).toUpperCase()}${terms.slice(1)} · ${agoLabel(flare.postedAt)}`}
          </Muted>
        </View>
      </View>

      {flare.canMessage && !composing && (
        <Button label="I have this" onPress={() => setComposing(true)} />
      )}

      {composing && (
        <Composer
          flare={flare}
          onCancel={() => setComposing(false)}
          onOpened={onThreadOpened}
        />
      )}
    </Card>
  );
}

/** The first message. Sending it is what creates the conversation. */
function Composer({
  flare,
  onCancel,
  onOpened,
}: {
  flare: LocalFlare;
  onCancel: () => void;
  onOpened: (threadId: string) => void;
}) {
  const [body, setBody] = useState(`I have ${flare.cardName}. `);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    setError(null);
    try {
      const result = await openLocalThread(flare.flareId, body.trim());
      if (result.ok && result.threadId) {
        onOpened(result.threadId);
        return;
      }
      setError(result.message ?? "Could not start the conversation.");
    } catch {
      setError("Could not start the conversation.");
    }
  };

  return (
    <View style={{ gap: spacing(2) }}>
      <Input
        value={body}
        onChangeText={setBody}
        multiline
        maxLength={MESSAGE_MAX_LENGTH}
        placeholder="Say what you have"
      />
      <View style={{ flexDirection: "row", gap: spacing(2) }}>
        <View style={{ flex: 1 }}>
          <SendButton label="Send" pendingLabel="Sending…" onPress={send} empty={!body.trim()} />
        </View>
        <View style={{ flex: 1 }}>
          <Button label="Cancel" variant="secondary" onPress={onCancel} />
        </View>
      </View>
      <ErrorLine message={error} />
      <Muted>
        Goes to {flare.poster.name} only. Meet at the store; never send money to
        somebody you have not met.
      </Muted>
    </View>
  );
}
