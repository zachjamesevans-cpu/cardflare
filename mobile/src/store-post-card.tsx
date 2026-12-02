import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useState } from "react";
import { Text, View } from "react-native";

import type { StackParams } from "../App";
import { setGoing, storedAccessToken, type FeedEntry } from "./api";
import { markFeedStale } from "./feed-refresh";
import { agoFrom } from "./flare-feed-card";
import { PostSocialRow } from "./post-social";
import { RemoteImage } from "./remote-image";
import { colors, radius, spacing } from "./theme";
import { Tap } from "./ui";
import { VerifiedMark } from "./verified-mark";

/**
 * A store's post on the Feed, drawn as the post a Flare is.
 *
 * The founder: "a store announcing 'OP-12 prerelease Saturday, 20
 * seats' as a Flare-shaped post to its followers. This is the thing
 * that makes following worth it." The website's card, drawn natively
 * (src/components/feed/store-post-card.tsx): the logo where the face
 * goes, the store's name with its Verified mark, "posted an update" in
 * the accent where a Flare says "is hunting", the time on the right.
 * Then the picture when there is one, the title, the words, and when
 * the post is about an event night, "I'll be there" with how many
 * already are. The heart and the bubble are the same ones every post
 * has.
 */

type StorePost = Extract<FeedEntry, { kind: "storePost" }>;

/** "Opens Friday, Oct 3, 7:00 PM", in the store's own clock. */
export function opensAtLabel(iso: string, timeZone: string): string {
  return `Opens ${new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(new Date(iso))}`;
}

/** "Saturday, Oct 4 · 12:00 PM": when the night is. */
export function eventDateLabel(iso: string, timeZone: string): string {
  const date = new Date(iso);
  const day = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
    timeZone,
  }).format(date);
  const time = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(date);
  return `${day} · ${time}`;
}

export function goingLabel(count: number): string {
  return `${count} going`;
}

/** The logo, a rounded square, or the storefront glyph for a shop with none. */
export function StoreLogo({
  uri,
  size = 44,
}: {
  uri: string | null | undefined;
  size?: number;
}) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.27),
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.elevated,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      {uri ? (
        <RemoteImage uri={uri} style={{ width: size, height: size }} />
      ) : (
        <MaterialCommunityIcons
          name="storefront-outline"
          size={Math.round(size * 0.5)}
          color={colors.textMuted}
        />
      )}
    </View>
  );
}

/** The header every store post wears, on the Feed and on its own screen. */
export function StorePostHeader({
  name,
  logoUrl,
  verified,
  postedAt,
  onOpenStore,
}: {
  name: string;
  logoUrl: string | null;
  verified: boolean;
  postedAt: string;
  onOpenStore: () => void;
}) {
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: spacing(3) }}>
      {/* The flex lives on this wrapper, not on the Tap; see flare-feed-card. */}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Tap
          onPress={onOpenStore}
          accessibilityLabel={`Open ${name}`}
          style={{ flexDirection: "row", alignItems: "center", gap: spacing(2.5) }}
        >
          <StoreLogo uri={logoUrl} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: spacing(1.5) }}
            >
              <Text
                numberOfLines={1}
                style={{
                  color: colors.textPrimary,
                  fontSize: 17,
                  fontWeight: "800",
                  flexShrink: 1,
                }}
              >
                {name}
              </Text>
              {verified ? <VerifiedMark size={16} /> : null}
            </View>
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: spacing(1.5) }}
            >
              <MaterialCommunityIcons
                name="bullhorn-outline"
                size={17}
                color={colors.accent}
              />
              <Text style={{ color: colors.accent, fontSize: 14, fontWeight: "600" }}>
                posted an update
              </Text>
            </View>
          </View>
        </Tap>
      </View>
      <Text style={{ color: colors.textMuted, fontSize: 13, flexShrink: 0 }}>
        {agoFrom(postedAt)}
      </Text>
    </View>
  );
}

/** The picture, the title and the words: what the store said. */
export function StorePostBody({
  title,
  body,
  imageUrl,
}: {
  title: string;
  body: string | null;
  imageUrl: string | null;
}) {
  return (
    <>
      {imageUrl ? (
        <RemoteImage
          uri={imageUrl}
          style={{
            width: "100%",
            aspectRatio: 16 / 9,
            borderRadius: radius.card,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.elevated,
          }}
        />
      ) : null}
      <View style={{ gap: spacing(1) }}>
        <Text
          style={{
            color: colors.textPrimary,
            fontSize: 16,
            fontWeight: "700",
            lineHeight: 21,
          }}
        >
          {title}
        </Text>
        {body ? (
          <Text style={{ color: colors.textSecondary, fontSize: 14, lineHeight: 20 }}>
            {body}
          </Text>
        ) : null}
      </View>
    </>
  );
}

export function StorePostCard({
  item,
  onOpenStore,
  onLike,
  onOpenThread,
}: {
  item: StorePost;
  onOpenStore: (storeId: string) => void;
  onLike: (liked: boolean) => Promise<unknown>;
  onOpenThread: () => void;
}) {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  /*
   * Going, on and off (2026-12-01). The founder: "clicking it again
   * should uncheck it and remove u from the trade binder list", and
   * "clicking going should just add u to the list of ppl ... and ur
   * trade binder is visible" - no room opens, no Flares go up; those
   * wait for the walk-in. Flipped at once, the server's answer after.
   */
  const [going, setGoingState] = useState(item.going);
  const [count, setCount] = useState(item.event?.playersIn ?? 0);
  const [busy, setBusy] = useState(false);

  const toggle = async () => {
    const eventId = item.event?.id;
    if (!eventId || busy) return;
    if (!(await storedAccessToken())) {
      navigation.navigate("SignIn");
      return;
    }
    const next = !going;
    const before = { going, count };
    setGoingState(next);
    setCount(Math.max(0, count + (next ? 1 : -1)));
    setBusy(true);
    try {
      const answer = await setGoing(eventId, next);
      setGoingState(answer.youGoing);
      setCount(answer.goingCount);
      markFeedStale();
    } catch {
      setGoingState(before.going);
      setCount(before.count);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View
      style={{
        backgroundColor: colors.surface,
        borderColor: colors.border,
        borderWidth: 1,
        borderRadius: radius.panel,
        padding: spacing(3),
        gap: spacing(2.5),
      }}
    >
      <StorePostHeader
        name={item.storeName}
        logoUrl={item.logoUrl}
        verified={item.verified}
        postedAt={item.postedAt}
        onOpenStore={() => onOpenStore(item.storeId)}
      />

      <StorePostBody title={item.title} body={item.body} imageUrl={item.imageUrl} />

      {/* The event night it is about: "I'll be there" while the board is
          taking Flares, and when it will be until then. */}
      {item.event ? (
        <View
          style={{
            gap: spacing(2),
            borderRadius: radius.card,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.elevated,
            padding: spacing(3),
          }}
        >
          <View style={{ gap: 2 }}>
            <Text
              numberOfLines={1}
              style={{ color: colors.textPrimary, fontSize: 14, fontWeight: "600" }}
            >
              {item.event.name}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Ionicons name="calendar-outline" size={13} color={colors.textMuted} />
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                {eventDateLabel(item.event.startsAt, item.event.timeZone)}
              </Text>
            </View>
          </View>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              flexWrap: "wrap",
              gap: spacing(3),
            }}
          >
            {item.event.open && item.event.id ? (
              <Tap
                onPress={() => void toggle()}
                disabled={busy}
                accessibilityRole="button"
                accessibilityState={{ selected: going }}
                accessibilityLabel={going ? "Going. Tap to stop going" : "I'll be there"}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: spacing(1.5),
                  borderRadius: radius.control,
                  borderWidth: 1,
                  borderColor: going ? colors.border : colors.accent,
                  backgroundColor: going ? colors.surface : colors.accent,
                  paddingHorizontal: spacing(4),
                  minHeight: 44,
                  opacity: busy ? 0.7 : 1,
                }}
              >
                {going ? (
                  <Ionicons name="checkmark" size={17} color={colors.textPrimary} />
                ) : null}
                <Text
                  style={{
                    color: going ? colors.textPrimary : colors.accentContrast,
                    fontSize: 15,
                    fontWeight: "700",
                  }}
                >
                  {going ? "Going" : "I'll be there"}
                </Text>
              </Tap>
            ) : (
              <Text
                style={{ color: colors.textSecondary, fontSize: 14, fontWeight: "500" }}
              >
                {opensAtLabel(item.event.opensAt, item.event.timeZone)}
              </Text>
            )}
            {/* Tap for Who's going (2026-12-01): everyone, and the
                binder they're bringing. */}
            <Tap
              onPress={() => {
                if (item.event) navigation.navigate("WhosGoing", { code: item.event.code });
              }}
              accessibilityRole="button"
              accessibilityLabel={`${goingLabel(count)}, see who's going`}
              style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
            >
              <Ionicons name="people-outline" size={16} color={colors.textMuted} />
              <Text style={{ color: colors.textSecondary, fontSize: 14 }}>
                {goingLabel(count)}
              </Text>
              <Ionicons name="chevron-forward" size={14} color={colors.textMuted} />
            </Tap>
          </View>
        </View>
      ) : null}

      <PostSocialRow
        likes={item.likes}
        liked={item.liked}
        comments={item.comments}
        onLike={onLike}
        onOpenThread={onOpenThread}
      />
    </View>
  );
}
