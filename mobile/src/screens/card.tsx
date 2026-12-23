import { StackActions, useFocusEffect, useNavigation } from "@react-navigation/native";
import * as Haptics from "expo-haptics";
import { CartToast } from "../cart-toast";
import { addToCart, cartCount, copiesInCart, useFlareCart } from "../flare-cart";
import { FlaredTag } from "../flared-mark";
import { artFlared, cardFlared, useMyFlares } from "../my-flares";
import { ArtCarousel } from "../art-carousel";
import { openComposer } from "../open-composer";
import { Tour, useTourTarget } from "../tour";
import { FloatBackdrop } from "../float-backdrop";
import { artFor, type MentionArt } from "../mention-art";
import { SwipeToClose } from "../sheet-swipe";
import { FLARE_BUTTON, FlareButton } from "../flare-button";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { loadCardPrices } from "../price-cache";
import { CardPricesPanel } from "../card-prices";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, {
  Easing,
  Extrapolation,
  FadeIn,
  interpolate,
  runOnJS,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import type { StackParams } from "../../App";
import {
  ApiError,
  addToShowcase,
  friendlyError,
  getCardPage,
  openDirectThread,
  serverMessage,
  type CardPage,
  type CardPagePlayer,
} from "../api";
import { demandLine } from "../demand-copy";
import { cachedPlayerId, readCache, writeCache } from "../cache";
import { displayCardName } from "../card-name";
import { gameShortName } from "../games";
import { HUNTS_ENABLED } from "../hunts-enabled";
import { SHOWCASE_WORDS } from "../showcase-dress";
import { CHAT_CARDS_COPY } from "../chat-cards-copy";
import { addPick, catalogueKey, isPicked } from "../chat-pick";
import {
  beginShowcaseAdd,
  failShowcaseAdd,
  rereadShowcaseAdd,
  settleShowcaseAdd,
} from "../showcase-pick";
import { PlayerAvatar } from "../player-avatar";
import { colors, gutter, radius, spacing } from "../theme";
import {
  AsyncButton,
  Button,
  CardImage,
  ErrorLine,
  Loading,
  Muted,
  Tap,
  Title,
} from "../ui";

/**
 * One card, whole: the website's /cards/[cardId], reached from a
 * search result.
 *
 * Top to bottom, the same on both platforms: the card itself, what
 * you have to do with it, who has it near you, who is hunting it, and
 * which stores have it in the case. Every row comes from the page
 * object the server built; nothing on this screen is made up, and an
 * empty section says so in words rather than drawing a placeholder.
 */

/** "About 3 mi": a store's distance, whole miles. */
export function aboutMiles(miles: number): string {
  return `About ${Math.max(1, Math.round(miles))} mi`;
}

export function CardScreen({
  cardId,
  showcase = false,
  chatPick = false,
  printingId,
  origin,
}: {
  cardId: string;
  /** Where a comment's card name was tapped: the card grows out of it. */
  origin?: { x: number; y: number };
  /** Open on the art of this printing: a card mention's exact printing. */
  printingId?: string | null;
  /** Opened from a conversation's "+" search: "Add to your picks" for
      the art on show, then back to the search (chat-pick.ts). */
  chatPick?: boolean;
  /** Opened from the Showcase's Add a card: "Add to showcase" for the
      art on show, then back to the profile (showcase-pick.ts). */
  showcase?: boolean;
}) {
  /* Prices are asked for the moment the card is opened, beside the card
     itself, not after it has drawn (src/price-cache.ts). */
  useEffect(() => {
    void loadCardPrices(cardId);
  }, [cardId]);
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const pull = useContext(PullContext);
  const [page, setPage] = useState<CardPage | null>(null);
  /* Which art the carousel shows once swiped; -1 until then. Until a
     swipe it is the art holding the printing opened on (a card mention's,
     matched by its id, never by name), worked out in the same render the
     page arrives in, so the first frame is already that art: no frame
     on the first art and a slide across (2026-12-23). */
  const [swipedTo, setArtAt] = useState(-1);
  useEffect(() => setArtAt(-1), [cardId]);
  const openedAt = Math.max(
    0,
    printingId
      ? (page?.card.arts ?? []).findIndex((art) => (art.printingIds ?? []).includes(printingId))
      : 0,
  );
  const artAt = swipedTo >= 0 ? swipedTo : openedAt;
  /* What is known of the card before its page: the mention's own art
     (mention-art.ts), drawn at once in the art's place. */
  const known = artFor({ cardId, printingId: printingId ?? null });
  /* Re-render when your Flares arrive, for "On your Flares". */
  useMyFlares();
  /* The cart (flare-cart.ts), and what the + just added, for its toast. */
  useFlareCart();
  const [added, setAdded] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  /* The first card a new player opens: the + and the arts (tour.tsx).
     Up here with every other hook, above the loading return: below it,
     the first render after loading had two hooks more than the one
     before it, and React threw on every card. */
  const tourAdd = useTourTarget("card", "add");
  const tourArts = useTourTarget("card", "arts");

  /* The card a fresh read has painted, so a slow disk read never
     paints an older page over it. */
  const freshFor = useRef<string | null>(null);

  /*
   * The page as last seen, painted at once: the screen opened on a
   * spinner every time, for art and a name that never change. Kept by
   * card under the signed-in player's id (the page says what YOU have
   * to do with it), so a guest has none and the next account on this
   * phone never reads it. The fresh read below lands over it.
   */
  useEffect(() => {
    let live = true;
    void (async () => {
      const viewer = await cachedPlayerId();
      if (!viewer) return;
      const cached = await readCache<CardPage>("card", viewer, cardId);
      if (live && cached?.card && freshFor.current !== cardId) {
        setPage((current) => current ?? cached);
      }
    })();
    return () => {
      live = false;
    };
  }, [cardId]);

  const load = useCallback(async () => {
    try {
      const { page: fresh } = await getCardPage(cardId);
      freshFor.current = cardId;
      setPage(fresh);
      setError(null);
      const viewer = await cachedPlayerId();
      if (viewer) void writeCache("card", viewer, fresh, cardId);
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 404) {
        /* Gone: the last look goes too, from the screen and the phone. */
        freshFor.current = cardId;
        setPage(null);
        setMissing(true);
        const viewer = await cachedPlayerId();
        if (viewer) void writeCache("card", viewer, null, cardId);
      } else setError(friendlyError(caught));
    }
  }, [cardId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (!page && known && !missing && !error) {
    /* The card already in hand: its art where the carousel will put it,
       its name, and quiet room for the rest, never a spinner. */
    return (
      <CardOverlay origin={origin} known={known} ready={false}>
        <ScrollView
          style={{ flex: 1, backgroundColor: "transparent" }}
          scrollEnabled={false}
          contentContainerStyle={{
            paddingHorizontal: gutter,
            paddingTop: insets.top + spacing(12),
            gap: spacing(4),
            flexGrow: 1,
          }}
        >
          <View style={{ alignItems: "center", gap: spacing(3) }}>
            {/* The carousel's own shape: the art, then its label and dots,
                so nothing under it moves when the page lands. */}
            <View style={{ alignItems: "center", gap: spacing(2) }}>
              <View style={{ height: Math.round((Math.min(240, screenWidth - gutter * 2) * 88) / 63) }} />
              {printingId ? (
                <View style={{ alignItems: "center", gap: spacing(1.5) }}>
                  <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: "600" }}>
                    {known.label ?? " "}
                  </Text>
                  <View style={{ height: 6 }} />
                </View>
              ) : null}
            </View>
            <View style={{ alignItems: "center", gap: spacing(1) }}>
              <Title>{displayCardName(known.name, known.number)}</Title>
              <Text style={{ color: colors.textMuted, fontSize: 13, minHeight: 20 }}>
                {known.number}
              </Text>
            </View>
          </View>
          <Skeleton height={140} />
          <Skeleton height={96} />
        </ScrollView>
      </CardOverlay>
    );
  }

  if (!page) {
    return (
      <CardOverlay origin={origin}>
      <View
        style={{
          flex: 1,
          /* A sheet fitted to its contents starts at this, not a sliver. */
          minHeight: 420,
          backgroundColor: "transparent",
          paddingHorizontal: gutter,
          paddingVertical: spacing(4),
        }}
      >
        {missing ? (
          <Muted>No such card.</Muted>
        ) : error ? (
          <View style={{ gap: spacing(3) }}>
            <Muted>{`This card could not be opened. ${error}`}</Muted>
            <AsyncButton
              label="Try again"
              pendingLabel="Retrying…"
              onPress={() => load()}
            />
          </View>
        ) : (
          <Loading />
        )}
      </View>
      </CardOverlay>
    );
  }

  const { card, you, located, holders, hunters, stores } = page;
  const standing = demandLine(page.demand);
  /* The provider's name, without a bracketed number printed below it. */
  const name = displayCardName(card.name, card.number);
  /* Large, but never wider than a card reads comfortably. */
  const artWidth = Math.min(240, screenWidth - gutter * 2);
  /* The arts to swipe; an older server sends only the one. */
  const arts =
    card.arts && card.arts.length > 0
      ? card.arts
      : card.imageUrl
        ? [{ imageUrl: card.imageUrl, label: "", variants: [] }]
        : [];
  /* "On your Flares" for the art on show: the server's word for this
     card, else what the app already holds (my-flares.ts). */
  const shownPrintings = arts[artAt]?.printingIds ?? [];
  const wantedPrintings = page?.you?.wantedPrintings;
  /* The printing a + adds: the art on show's first; null without arts. */
  const shownPrinting = arts[artAt]?.printingIds?.[0] ?? null;
  const shownCopies = copiesInCart(card.cardId, shownPrinting);
  const onYourFlares =
    wantedPrintings !== undefined
      ? wantedPrintings.some(
          (printing) =>
            printing === null ||
            shownPrintings.length === 0 ||
            shownPrintings.includes(printing),
        )
      : shownPrintings.length > 0
        ? artFlared(card.cardId, shownPrintings)
        : cardFlared(card.cardId);

  return (
    <CardOverlay origin={origin} known={known}>
    <ScrollView
      style={{ flex: 1, backgroundColor: "transparent" }}
      /* Pulled down past the top and let go: closed, like a photo. */
      onScrollEndDrag={(event) => {
        if (event.nativeEvent.contentOffset.y < -90) navigation.goBack();
      }}
      /* The pull follows the finger, and the conversation behind shows
         through more the further it goes (CardOverlay). */
      scrollEventThrottle={16}
      onScroll={(event) => {
        pull.value = Math.min(0, event.nativeEvent.contentOffset.y);
      }}
      contentContainerStyle={{
        paddingHorizontal: gutter,
        paddingTop: insets.top + spacing(12),
        gap: spacing(4),
        /* The closing space below fills the screen's rest (flexGrow). */
        flexGrow: 1,
        paddingBottom: 0,
      }}
    >
      {/* The card: the art large and centred, tap to read it at full
          size like every other card in the app, then the name, the
          number and the game under it. */}
      <View style={{ alignItems: "center", gap: spacing(3) }}>
        {/* Every art of the card, swiped (art-carousel.tsx); the sheet's
            full width, past the gutter, so a page is one art. */}
        {arts.length === 0 ? (
          <CardImage imageUrl={null} width={artWidth} name={name} cardNumber={card.number} />
        ) : (
        <View
          ref={arts.length > 1 ? tourArts : undefined}
          collapsable={false}
          style={{ marginHorizontal: -gutter }}
        >
          <ArtCarousel
            arts={arts}
            name={name}
            cardNumber={card.number}
            pageWidth={screenWidth}
            artWidth={artWidth}
            index={Math.min(artAt, Math.max(0, arts.length - 1))}
            onIndex={setArtAt}
          />
        </View>
        )}
        <View style={{ alignItems: "center", gap: spacing(1) }}>
          <Title>{name}</Title>
          {/* The art on show is on your Flares: a "Flared" tag on the
              number's own line, following the carousel. On that line, not
              one of its own, so swiping between arts never moves the
              prices below (the founder: "the height changes on the market
              price"). */}
          <View
            style={{ flexDirection: "row", alignItems: "center", gap: spacing(2), minHeight: 20 }}
          >
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>
              {`${card.number} · ${gameShortName(card.game)}`}
            </Text>
            {onYourFlares ? <FlaredTag small={false} /> : null}
          </View>
          {/* "12 hunting · 3 have it for trade": the two lists below,
              counted. What a price would say, without one. Same line
              on the website's card page. */}
          {standing ? (
            <Text
              style={{ color: colors.textSecondary, fontSize: 14, fontWeight: "600" }}
            >
              {standing}
            </Text>
          ) : null}
        </View>
      </View>

      {/* From the Showcase's Add a card: the art on show goes up - swipe
          to an alt art first to put that one up - and the card closes
          back onto the profile, past the search, at once: the card is
          already on the grid (showcase-pick.ts) while the write runs
          behind it, and a refusal takes it back off with the reason
          under the grid. The website's card view has the same button in
          the same place. */}
      {/* From a conversation's "+": the art on show joins the picks -
          swipe to an alt art first to pick that one - and the card
          closes back onto the search to pick more. The website's card
          view has the same button. */}
      {chatPick ? (
        <Button
          label={
            isPicked(catalogueKey(card.cardId, shownPrinting))
              ? CHAT_CARDS_COPY.added
              : CHAT_CARDS_COPY.addThis
          }
          onPress={() => {
            addPick({
              key: catalogueKey(card.cardId, shownPrinting),
              cardId: card.cardId,
              printingId: shownPrinting,
              name: card.name,
              number: card.number,
              imageUrl: arts[artAt]?.imageUrl ?? card.imageUrl ?? null,
              entryId: null,
              from: null,
              quantity: 1,
              max: 99,
            });
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
              () => {},
            );
            navigation.goBack();
          }}
        />
      ) : null}

      {showcase ? (
        <Button
          label={SHOWCASE_WORDS.addThis}
          onPress={() => {
            const printingId = shownPrinting;
            const key = beginShowcaseAdd({
              cardId: card.cardId,
              printingId,
              name: card.name,
              number: card.number,
              imageUrl: arts[artAt]?.imageUrl ?? card.imageUrl ?? null,
              position: Number.MAX_SAFE_INTEGER,
              frame: null,
              holo: null,
              note: null,
              dress: {},
            });
            /* Null: this art is already on its way up; just go back. */
            if (key) {
              addToShowcase(card.cardId, printingId).then(
                (result) => {
                  if (result.id) settleShowcaseAdd(key, result.id);
                  else rereadShowcaseAdd(key);
                },
                (caught: unknown) => {
                  const code = caught instanceof ApiError ? caught.code : "";
                  Haptics.notificationAsync(
                    Haptics.NotificationFeedbackType.Error,
                  ).catch(() => {});
                  failShowcaseAdd(
                    key,
                    code === "full"
                      ? SHOWCASE_WORDS.full
                      : code === "duplicate"
                        ? SHOWCASE_WORDS.already
                        : SHOWCASE_WORDS.failed,
                  );
                },
              );
            }
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
              () => {},
            );
            /* The card, then the search under it. */
            navigation.dispatch(StackActions.pop(2));
          }}
        />
      ) : null}

      {/* Market prices from Scrydex, loaded after the card: the
          website's panel, the same spot (src/card-prices.tsx). */}
      <CardPricesPanel
        cardId={card.cardId}
        variants={arts[artAt]?.variants}
        onPick={(variant) => {
          const at = arts.findIndex((art) => art.variants.includes(variant));
          if (at >= 0) setArtAt(at);
        }}
      />

      {/* You: one line per true fact, then the one control. Nothing of
          this when signed out; the server sends `you` as null. */}
      {you ? (
        <View style={{ gap: spacing(2), alignItems: "center" }}>
          {you.inTradeBinder ? <Fact>In your trade binder</Fact> : null}
          {/* With Hunts hidden (hunts-enabled.ts) the card never names one. */}
          {HUNTS_ENABLED && you.onHunt ? (
            <Tap
              onPress={() =>
                navigation.navigate("Hunt", { huntId: you.onHunt?.huntId ?? "" })
              }
              accessibilityLabel={`Open hunt ${you.onHunt.name}`}
            >
              <Text style={{ color: colors.textPrimary, fontSize: 14 }}>
                {"On your hunt: "}
                <Text style={{ color: colors.accent, fontWeight: "700" }}>
                  {you.onHunt.name}
                </Text>
              </Text>
            </Tap>
          ) : null}
        </View>
      ) : null}

      {/* Each list only when it has someone in it, led by how many: no
          line that only says "nobody". The founder: "i don't like all
          that text at the bottom". */}
      {holders.length > 0 ? (
      <Section heading={countHeading(holders.length, "player has it", "players have it", located ? "near you" : null)}>
        {(
          holders.map((holder, index) => (
            <HolderRow
              key={holder.player.playerId}
              first={index === 0}
              player={holder.player}
              milesLabel={holder.milesLabel}
            />
          ))
        )}
      </Section>
      ) : null}

      {hunters.length > 0 ? (
      <Section heading={countHeading(hunters.length, "player hunting it", "players hunting it", null)}>
        {(
          hunters.map((hunter, index) => (
            <Row
              key={`${hunter.player.playerId}-${hunter.postId ?? hunter.huntId ?? index}`}
              first={index === 0}
              label={`Open ${hunter.player.displayName}'s ${hunter.postId ? "Flare" : HUNTS_ENABLED ? "hunt" : "profile"}`}
              onPress={
                hunter.postId
                  ? () =>
                      navigation.navigate("FlarePost", { postId: hunter.postId ?? "" })
                  : hunter.huntId
                    ? HUNTS_ENABLED
                      ? () => navigation.navigate("Hunt", { huntId: hunter.huntId ?? "" })
                      : () =>
                          navigation.navigate("PlayerProfile", {
                            playerId: hunter.player.playerId,
                          })
                    : undefined
              }
            >
              <PlayerAvatar
                displayName={hunter.player.displayName}
                seed={hunter.player.playerId}
                avatarUrl={hunter.player.avatarUrl}
                frame={hunter.player.frame}
                ring={hunter.player.ring}
                size={32}
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Name name={hunter.player.displayName} milesLabel={hunter.milesLabel} />
                <Text
                  numberOfLines={1}
                  style={{ color: colors.textMuted, fontSize: 12 }}
                >
                  {`Wants ${hunter.quantity}`}
                  {hunter.printingLabel ? ` · ${hunter.printingLabel}` : ""}
                </Text>
              </View>
            </Row>
          ))
        )}
      </Section>
      ) : null}

      {stores.length > 0 ? (
      <Section heading={countHeading(stores.length, "store has it", "stores have it", located ? "nearby" : null)}>
        {(
          stores.map((store, index) => (
            <Row
              key={store.storeId}
              first={index === 0}
              label={`Open ${store.name}`}
              onPress={() =>
                navigation.navigate("StoreProfile", { storeId: store.storeId })
              }
            >
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  numberOfLines={1}
                  style={{ color: colors.textPrimary, fontWeight: "600" }}
                >
                  {store.name}
                </Text>
                <Text
                  numberOfLines={1}
                  style={{ color: colors.textMuted, fontSize: 12 }}
                >
                  {[store.city, store.miles !== null ? aboutMiles(store.miles) : null]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              </View>
              <Chip label={store.inCase ? "In the case" : "Counter has it"} />
            </Row>
          ))
        )}
      </Section>
      ) : null}
      {/* The empty space under the last section closes the card, the way
          a tap off a photo does: the founder, "you should be able to tap
          the bottom empty section to close it". It fills whatever room is
          left, and at least a thumb's height. */}
      <Pressable
        accessibilityLabel="Close"
        onPress={() => navigation.goBack()}
        style={{ flexGrow: 1, minHeight: spacing(24) }}
      />
    </ScrollView>
    {/* The Flare button, for THIS card: the composer, the card already
        in it (flare-button.tsx). It replaced "Post a Flare for it". */}
    {/*
     * The + puts the art on show in your Flare, like a cart, without
     * sliding the composer up: the founder, "when pressing the + button,
     * it just has ... similar function to how when you add something to
     * cart, it just tallies up, then you can view 'full cart'." It stays
     * a +: every tap is one more copy, worn as "×4" ("you should be able
     * to tap the + button 4 times quickly to add 4 copies"). The toast's
     * "View Flare" opens it. Each art is its own card ("all alternate
     * arts need to be treated as separate").
     */}
    <FlareButton
      label={
        shownCopies > 0
          ? `Add another ${name}, ${shownCopies} in your Flare`
          : `Add ${name} to your Flare`
      }
      copies={shownCopies}
      outerRef={tourAdd}
      onPress={() => {
        const art = arts[artAt];
        void addToCart({
          cardId: card.cardId,
          name: card.name,
          cardNumber: card.number,
          imageUrl: art?.imageUrl ?? card.imageUrl,
          printings: arts.flatMap((each) =>
            (each.printingIds ?? []).map((id) => ({
              id,
              label: each.label || null,
              imageUrl: each.imageUrl,
            })),
          ),
          printingId: shownPrinting,
          quantity: 1,
        }).then(({ outcome, copies }) => {
          if (outcome !== "added") return;
          if (copies === 1)
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          const what = arts.length > 1 && art?.label ? `${card.name} · ${art.label}` : card.name;
          setAdded(copies > 1 ? `${what} ×${copies}` : what);
        });
      }}
      style={{ right: gutter + spacing(1), bottom: insets.bottom + spacing(4) }}
    />
    <CartToast
      line={added}
      count={cartCount()}
      onView={() => {
        setAdded(null);
        openComposer(navigation);
      }}
      onGone={() => setAdded(null)}
      style={{
        left: gutter,
        right: gutter + spacing(1) + FLARE_BUTTON + spacing(3),
        bottom: insets.bottom + spacing(4) + 4,
      }}
    />
    {/* The first card a new player opens: what the + and the arts do. */}
    <Tour id="card" />
    </CardOverlay>
  );
}

/* How far the card page is pulled down past its top (negative), for the
   backdrop to fade with it. */
const PullContext = createContext<SharedValue<number>>({ value: 0 } as SharedValue<number>);

/** Grey room for a section still on its way: the space it will take. */
function Skeleton({ height }: { height: number }) {
  return (
    <Animated.View
      entering={FadeIn.duration(180)}
      style={{ height, borderRadius: radius.card, backgroundColor: "rgba(255,255,255,0.05)" }}
    />
  );
}

/**
 * The card over the screen behind, blurred and dimmed. A pull down, a tap
 * on the empty space under the card, or a swipe in from the left edge
 * closes it. No close button.
 *
 * Opened from a comment's card name (`origin`, 2026-12-23, "one tap to
 * inspect, one swipe to return"): no fade of the route's own. The card
 * grows out of the name on one spring while the conversation dims and
 * blurs behind it, and closing shrinks it back into the name. The art
 * known before the page (`known`) is drawn in the carousel's place from
 * the first frame and hands over to it once the page is there.
 */
function CardOverlay({
  children,
  origin,
  known,
  ready = true,
}: {
  children: ReactNode;
  origin?: { x: number; y: number };
  known?: MentionArt | null;
  /** The page itself is drawn (its carousel under the known art). */
  ready?: boolean;
}) {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const dragX = useSharedValue(0);
  const pull = useSharedValue(0);
  /* 0 at the name, 1 open. Without an origin the route fades as before. */
  const shown = useSharedValue(origin ? 0 : 1);
  const artWidth = Math.min(240, width - gutter * 2);
  const artHeight = Math.round((artWidth * 88) / 63);
  const artTop = insets.top + spacing(12);

  useEffect(() => {
    if (!origin) return;
    shown.value = reduceMotion
      ? withTiming(1, { duration: 150 })
      : withSpring(1, { damping: 28, stiffness: 320, mass: 0.9 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Every way out (a pull, the left edge, a tap, a button) shrinks the
     card back into its name first, then leaves. */
  const leaving = useRef(false);
  useEffect(() => {
    if (!origin) return;
    return navigation.addListener("beforeRemove", (event) => {
      if (leaving.current) return;
      event.preventDefault();
      leaving.current = true;
      const go = () => navigation.dispatch(event.data.action);
      shown.value = withTiming(
        0,
        { duration: reduceMotion ? 150 : 240, easing: Easing.out(Easing.cubic) },
        (done) => {
          if (done) runOnJS(go)();
        },
      );
    });
  }, [navigation, origin, reduceMotion, shown]);

  const backdropFade = useAnimatedStyle(() => ({
    opacity:
      shown.value *
      interpolate(dragX.value, [0, width * 0.8], [1, 0], Extrapolation.CLAMP) *
      interpolate(pull.value, [-260, 0], [0.35, 1], Extrapolation.CLAMP),
  }));
  /* From the name: the card's middle starts on the tap, small. */
  const grow = useAnimatedStyle(() => {
    if (!origin) return {};
    const fromX = origin.x - width / 2;
    const fromY = origin.y - (artTop + artHeight / 2);
    const p = shown.value;
    return {
      opacity: interpolate(p, [0, 0.25], [0, 1], Extrapolation.CLAMP),
      transform: reduceMotion
        ? []
        : [
            { translateX: fromX * (1 - p) },
            { translateY: fromY * (1 - p) },
            { scale: interpolate(p, [0, 1], [0.12, 1]) },
          ],
    };
  });
  /* The known art hands over to the carousel's once the page is drawn:
     the same picture in the same place, so only a decode is hidden. */
  const handOver = useSharedValue(1);
  useEffect(() => {
    if (ready) handOver.value = withDelay(120, withTiming(0, { duration: 180 }));
  }, [ready, handOver]);
  const knownStyle = useAnimatedStyle(() => ({ opacity: handOver.value }));

  return (
    <PullContext.Provider value={pull}>
      <View style={{ flex: 1 }}>
        {/* The blur and the dark follow the card in and out, and thin as
            it is pulled or swiped away, so the screen behind comes back
            with it rather than all at once. */}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, backdropFade]}>
          <FloatBackdrop />
        </Animated.View>
        <Animated.View style={[{ flex: 1 }, grow]}>
          <SwipeToClose
            onClose={() => navigation.goBack()}
            pullZone={0}
            dragX={dragX}
            style={{ flex: 1 }}
          >
            {children}
          </SwipeToClose>
          {known?.imageUrl ? (
            <Animated.View
              pointerEvents="none"
              style={[
                { position: "absolute", top: artTop, left: (width - artWidth) / 2 },
                knownStyle,
              ]}
            >
              <CardImage
                imageUrl={known.imageUrl}
                width={artWidth}
                name={known.name}
                cardNumber={known.number}
              />
            </Animated.View>
          ) : null}
        </Animated.View>
      </View>
    </PullContext.Provider>
  );
}

/** One true fact about you and this card, as a plain line. */
function Fact({ children }: { children: ReactNode }) {
  return <Text style={{ color: colors.textPrimary, fontSize: 14 }}>{children}</Text>;
}

/** A heading, then its rows or its one honest empty line. */
/** "3 players have it near you", "1 player hunting it". */
function countHeading(
  count: number,
  one: string,
  many: string,
  where: string | null,
): string {
  return [String(count), count === 1 ? one : many, where].filter(Boolean).join(" ");
}

function Section({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <View style={{ gap: spacing(2) }}>
      {/* Centred like everything above it; the rows stay left, to scan. */}
      <View style={{ alignItems: "center" }}>
        <Title>{heading}</Title>
      </View>
      <View>{children}</View>
    </View>
  );
}

/** The name, with the distance after it when the viewer is located. */
function Name({ name, milesLabel }: { name: string; milesLabel: string | null }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(1.5) }}>
      <Text
        numberOfLines={1}
        style={{ color: colors.textPrimary, fontWeight: "600", flexShrink: 1 }}
      >
        {name}
      </Text>
      {milesLabel ? (
        <Text style={{ color: colors.textMuted, fontSize: 12 }}>{milesLabel}</Text>
      ) : null}
    </View>
  );
}

/**
 * Somebody with the card in a binder up for trade: the face and name
 * open their profile, and the Message button opens the conversation
 * the profile's own Message button opens, so there is one way to
 * reach a person and not two that can disagree.
 */
function HolderRow({
  first,
  player,
  milesLabel,
}: {
  first: boolean;
  player: CardPagePlayer;
  milesLabel: string | null;
}) {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const [messaging, setMessaging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const message = async () => {
    if (messaging) return;
    setMessaging(true);
    setError(null);
    try {
      const result = await openDirectThread(player.playerId);
      if (result.ok && result.threadId) {
        navigation.navigate("LocalThread", { threadId: result.threadId });
        return;
      }
      setError(result.message ?? "Could not start the conversation.");
    } catch (caught) {
      setError(serverMessage(caught) ?? "Could not start the conversation.");
    } finally {
      setMessaging(false);
    }
  };

  return (
    <View
      style={{
        gap: spacing(1),
        paddingVertical: spacing(2.5),
        borderTopWidth: first ? 0 : 1,
        borderTopColor: colors.border,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(3) }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Tap
            onPress={() =>
              navigation.navigate("PlayerProfile", { playerId: player.playerId })
            }
            accessibilityLabel={`Open ${player.displayName}'s profile`}
            style={{ flexDirection: "row", alignItems: "center", gap: spacing(3) }}
          >
            <PlayerAvatar
              displayName={player.displayName}
              seed={player.playerId}
              avatarUrl={player.avatarUrl}
              frame={player.frame}
              ring={player.ring}
              size={32}
            />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Name name={player.displayName} milesLabel={milesLabel} />
            </View>
          </Tap>
        </View>
        <Button
          label="Message"
          variant="secondary"
          busy={messaging}
          onPress={() => void message()}
        />
      </View>
      <ErrorLine message={error} />
    </View>
  );
}

/** A result row: a tap, a hairline above every row but the first. */
function Row({
  first,
  label,
  onPress,
  children,
}: {
  first: boolean;
  label: string;
  onPress?: () => void;
  children: ReactNode;
}) {
  return (
    <Tap
      onPress={onPress}
      accessibilityLabel={label}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: spacing(3),
        paddingVertical: spacing(2.5),
        borderTopWidth: first ? 0 : 1,
        borderTopColor: colors.border,
      }}
    >
      {children}
    </Tap>
  );
}

/** "In the case" or "Counter has it", small, at a store row's end. */
function Chip({ label }: { label: string }) {
  return (
    <View
      style={{
        borderRadius: radius.control,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.elevated,
        paddingHorizontal: spacing(2),
        paddingVertical: 2,
      }}
    >
      <Text style={{ color: colors.textSecondary, fontSize: 11, fontWeight: "700" }}>
        {label}
      </Text>
    </View>
  );
}
