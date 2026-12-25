import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

import type { StackParams } from "../../App";
import { ActionSheet, type ActionItem } from "../action-menu";
import { demoOn } from "../demo/demo-mode";
import {
  getProfile,
  getShop,
  shopBuy,
  shopBuyBundle,
  shopGift,
  shopGiftsSeen,
  shopWear,
  shopWearBundle,
  shopWish,
  type Profile,
  type ShopBundle,
  type ShopFront,
  type ShopItem,
} from "../api";
import { buyWithMoney, priceLabels, restoreSets, settleOnShopOpen, type MoneyOutcome } from "../cosmetic-iap";
import { BundleArt, ItemArt, RARITY_COLOR, type Look, type ShopOwner } from "../shop-art";
import { NearFilms, useFilmWindow } from "../near-films";
import type { FilmWindow } from "../film-window";

/** How near, in screens, a shop tile's art starts and stops playing. */
const SHOP_FILM_RANGE = { ahead: 0.5, behind: 1 };
import {
  BundleSheet,
  Heart,
  ItemSheet,
  MoneyLabel,
  Price,
  Prices,
  type ShopSheetActions,
} from "../shop-sheets";
import {
  ALL,
  DISMISS,
  FIND_YOUR_STYLE,
  FIND_YOUR_STYLE_INFO,
  GET_THE_REST,
  KIND_LABEL,
  KIND_SINGULAR,
  NOTHING_HERE,
  OWNED,
  PAY_UNAVAILABLE,
  RESTORE_NONE,
  RESTORE_NOTE,
  RESTORE_PURCHASES,
  SETS,
  SHOP_KINDS,
  SHUFFLE,
  SORT_LABEL,
  WEAR,
  WEARING,
  endsInLabel,
  giftedLine,
  restOfSet,
  restoredLine,
  savingLabel,
  sortItems,
  toSpendLabel,
  type ShopKind,
  type ShopSort,
} from "../shop-rules";
import { HeaderBalance } from "../header";
import { WelcomeShopPopup } from "../welcome-notes";
import { colors, gutter, radius, spacing } from "../theme";
import { Muted, Tap } from "../ui";

/**
 * The Shop (2026-12-03), the website's /shop: the founder's "i think our
 * shop should work like discord for cosmetics... opening packs would be
 * good too...", and then (same day) "let people buy any cosmetic with
 * embers, but if they want to buy them outright with money they can".
 * Embers are earned, never sold; every cosmetic and set has both prices.
 *
 * One page, no tabs (2026-12-03). The founder: "remove 'packs' and
 * 'locker' tab from here... i have another idea for how ppl will get
 * packs in the future and it's not through here, and locker is
 * effectively the same button as we have with the magic wand on
 * profile." So: a gift waiting, the featured drop (its sets first, then
 * its pieces, with a live countdown), then Find your style - every
 * cosmetic on sale in a two-column grid with sort, shuffle, kind chips
 * and hearts. A tile opens Try it on: YOU, wearing only that one thing,
 * none of the rest of your look. Wearing what you own is Edit profile's
 * job (the magic wand). The balance is a flame and a number on the
 * header's right, beside the title.
 *
 * Buying outright goes through the App Store at one of a few price
 * points (cosmetic-iap.ts).
 *
 * Every word is in shop-rules.ts, the website's twin.
 */

const KIND_OF_ITEM = (items: ShopItem[]) => new Map(items.map((item) => [item.slug, item]));

export function ShopScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const { width } = useWindowDimensions();

  const [shop, setShop] = useState<ShopFront | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [failed, setFailed] = useState(false);
  /* What you wear, moved before the server answers (optimistic). */
  const [look, setLook] = useState<Look>({});

  const [openItem, setOpenItem] = useState<string | null>(null);
  const [openBundle, setOpenBundle] = useState<string | null>(null);
  const [kind, setKind] = useState<ShopKind | null>(null);
  const [sort, setSort] = useState<ShopSort>("for-you");
  const [seed, setSeed] = useState(0);
  /*
   * SHOP_FILMS (2026-12-25): every drawn cosmetic plays in a web view of
   * its own, and the shop ran all of them at once. The founder: "the
   * store graphics runs at like 5 frames per second". Now only art near
   * the screen plays, the way the Feed does it (film-window.ts), with a
   * tighter reach for a grid this dense: from half a screen ahead, let go
   * a screen behind. `films` is the page's own sections; `gridFilms` the
   * tiles of Find your style, whose places are measured inside the grid.
   */
  const films = useFilmWindow(SHOP_FILM_RANGE);
  const gridFilms = useFilmWindow(SHOP_FILM_RANGE);
  const [styleAt, setStyleAt] = useState(0);
  /* The grid's place inside its section; with the section's place, where
     the tiles start on the page. */
  const gridAt = useRef(0);
  useEffect(() => {
    gridFilms.listAt(styleAt + gridAt.current);
  }, [gridFilms, styleAt]);
  const [sorting, setSorting] = useState(false);
  const [giftGone, setGiftGone] = useState(false);
  /* The welcome popup, closed: once, whatever a refresh says after. */
  const [welcomeGone, setWelcomeGone] = useState(false);
  const [now, setNow] = useState(Date.now());
  /* Apple's price strings for the points, once the store answers. */
  const [moneyLabels, setMoneyLabels] = useState<Record<string, string>>({});
  /* Each set's own product, asked of the store once the floor is in. */
  const setProducts = (shop?.bundles ?? [])
    .flatMap((each) => (each.money ? [each.money.appleProductId] : []))
    .sort()
    .join(",");
  useEffect(() => {
    if (!setProducts) return;
    let alive = true;
    priceLabels(setProducts.split(","))
      .then((labels) => alive && setMoneyLabels(labels))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [setProducts]);
  const moneyLabel = useCallback(
    (point: { appleProductId: string; label: string }) => moneyLabels[point.appleProductId] ?? point.label,
    [moneyLabels],
  );

  /* The look the server has: profile first, then the shop's own ticks. */
  const lookFrom = useCallback((front: ShopFront, me: Profile | null): Look => {
    const next: Look = {};
    for (const key of SHOP_KINDS) next[key] = (me?.equips?.[key] ?? null) as string | null;
    for (const item of [...front.locker, ...front.items]) {
      if (item.worn) next[item.kind] = item.slug;
    }
    return next;
  }, []);

  const load = useCallback(async () => {
    try {
      const [front, me] = await Promise.all([
        getShop(),
        getProfile()
          .then((result) => result.profile)
          .catch(() => null),
      ]);
      /* Demo mode lays the real account's own wardrobe into what you own
         from the profile it has just read: ask once more, locally. */
      const shown = demoOn() ? await getShop().catch(() => front) : front;
      setShop(shown);
      if (me) setProfile(me);
      setLook(lookFrom(shown, me));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [lookFrom]);

  /* After a buy or a gift: the floor alone, quickly, so the sheet's
     Buy turns into Wear without waiting on the profile. */
  const profileRef = useRef<Profile | null>(null);
  profileRef.current = profile;
  const refreshShop = useCallback(async () => {
    try {
      const front = await getShop();
      setShop(front);
      setLook((current) => ({ ...lookFrom(front, profileRef.current), ...current }));
    } catch {
      /* The next focus re-reads it. */
    }
  }, [lookFrom]);

  useFocusEffect(
    useCallback(() => {
      void load();
      /* Anything paid and never confirmed is settled whenever the shop
         opens, as PAY_UNCONFIRMED promises, and then shows owned. */
      void settleOnShopOpen().then((slugs) => {
        if (slugs) void refreshShop();
      });
    }, [load, refreshShop]),
  );

  /* The countdown ticks once a minute. */
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);


  /* The balance, on the header's right beside the title: what you can
     spend, never the earned badge. */
  const balance = shop?.balance ?? null;
  useEffect(() => {
    navigation.setOptions({
      headerRight: () =>
        balance === null ? null : <HeaderBalance amount={balance} label={toSpendLabel(balance)} />,
    });
  }, [navigation, balance]);

  const owner: ShopOwner = useMemo(
    () => ({
      playerId: profile?.playerId ?? "you",
      displayName: profile?.displayName ?? "You",
      avatarUrl: profile?.avatarUrl ?? null,
      frame: profile?.equipped.avatarFrame ?? null,
      /* A card of theirs to dress: the showcase first, then a Flare. */
      cardImage:
        profile?.showcase.find((card) => card.imageUrl)?.imageUrl ??
        profile?.flares?.find((flare) => flare.imageUrl)?.imageUrl ??
        null,
      ringArt:
        profile?.wear?.ring && profile.wear.ringArt
          ? { slug: profile.wear.ring, art: profile.wear.ringArt }
          : null,
      auraArt:
        profile?.wear?.aura && profile.wear.auraArt
          ? { slug: profile.wear.aura, art: profile.wear.auraArt }
          : null,
      /* Every drawn item on the floor and among what you own, so tiles,
         bundles and try-on draw the file, not a stand-in. */
      art: Object.fromEntries(
        [...(shop?.items ?? []), ...(shop?.locker ?? [])].flatMap((item) =>
          item.art ? [[item.slug, item.art] as const] : [],
        ),
      ),
    }),
    [profile, shop],
  );

  /* ---- Moves ------------------------------------------------------ */

  const patchItems = (slugs: string[], patch: Partial<ShopItem>) =>
    setShop((front) => {
      if (!front) return front;
      const fix = (item: ShopItem) => (slugs.includes(item.slug) ? { ...item, ...patch } : item);
      return { ...front, items: front.items.map(fix), locker: front.locker.map(fix) };
    });

  /** Wear or take off, optimistically: the look moves now, back on a no. */
  const wear = useCallback(async (on: ShopKind, slug: string | null): Promise<boolean> => {
    let before: string | null = null;
    setLook((current) => {
      before = current[on] ?? null;
      return { ...current, [on]: slug };
    });
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const ok = await shopWear(on, slug)
      .then((answer) => answer.ok)
      .catch(() => false);
    if (!ok) setLook((current) => ({ ...current, [on]: before }));
    return ok;
  }, []);

  /**
   * A money purchase's ending. Bought: owned NOW, from the server's own
   * answer (the slugs it handed over), and the floor re-read behind it.
   * It used to await that re-read before the sheet heard "bought", one
   * more full shop read on top of the confirm.
   */
  const afterMoney = async (
    outcome: MoneyOutcome,
    bundleSlug?: string,
  ): Promise<MoneyOutcome> => {
    if (outcome.kind === "bought") {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      patchItems(outcome.slugs, { owned: true });
      if (bundleSlug) {
        setShop((front) =>
          front
            ? {
                ...front,
                bundles: front.bundles.map((each) =>
                  each.slug === bundleSlug ? { ...each, owned: true } : each,
                ),
              }
            : front,
        );
      }
      void refreshShop();
    } else if (outcome.kind === "earlier") {
      /* An older purchase came through instead: show it owned. */
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      patchItems(outcome.slugs, { owned: true });
      void refreshShop();
    } else if (outcome.kind !== "cancelled") {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      /* Whatever it was, what you own may have moved: re-read it. */
      void refreshShop();
    }
    return outcome;
  };

  const actions: ShopSheetActions = {
    balance: shop?.balance ?? 0,
    /* An older server leaves it out, and never refused: allowed. */
    canGift: shop?.canGift ?? true,
    buyMoney: async (item, onPaid) => {
      if (!item.money || !profile?.playerId) return { kind: "unavailable" };
      const outcome = await buyWithMoney(profile.playerId, { slug: item.slug }, item.money, onPaid);
      /* An item already owned answers with no slugs: it is still owned. */
      return afterMoney(
        outcome.kind === "bought" && outcome.slugs.length === 0
          ? { kind: "bought", slugs: [item.slug] }
          : outcome,
      );
    },
    buyBundleMoney: async (bundle, onPaid) => {
      if (!bundle.money || !profile?.playerId) return { kind: "unavailable" };
      return afterMoney(
        await buyWithMoney(profile.playerId, { bundle: bundle.slug }, bundle.money, onPaid),
        bundle.slug,
      );
    },
    buy: async (item) => {
      const { outcome } = await shopBuy(item.slug);
      if (outcome === "bought" || outcome === "owned") {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        await refreshShop();
      } else {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      }
      return outcome;
    },
    buyBundle: async (bundle) => {
      const { outcome } = await shopBuyBundle(bundle.slug);
      if (outcome === "bought" || outcome === "owned") {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        await refreshShop();
      } else {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      }
      return outcome;
    },
    wear: (item, on) => wear(item.kind, on ? item.slug : null),
    wearBundle: async (bundle) => {
      const bySlug = KIND_OF_ITEM([...(shop?.locker ?? []), ...(shop?.items ?? [])]);
      const before = look;
      setLook((current) => {
        const next = { ...current };
        for (const slug of bundle.items) {
          const item = bySlug.get(slug);
          if (item?.owned) next[item.kind] = slug;
        }
        return next;
      });
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      const ok = await shopWearBundle(bundle.slug)
        .then((answer) => answer.ok)
        .catch(() => false);
      if (!ok) setLook(before);
      return ok;
    },
    wish: (item, on) => {
      patchItems([item.slug], { wished: on });
      void shopWish(item.slug, on).catch(() => patchItems([item.slug], { wished: !on }));
    },
    gift: async (item, to, note) => {
      const { outcome } = await shopGift(item.slug, to.playerId, note);
      if (outcome === "sent") {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        void refreshShop();
      }
      return outcome;
    },
    toPro: () => {
      setOpenItem(null);
      setOpenBundle(null);
      navigation.navigate("Pro");
    },
  };

  /* ---- Drawing ---------------------------------------------------- */

  if (!shop) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.canvas, padding: spacing(6) }}>
        {failed ? (
          <Muted>Could not load the shop. Go back and try again.</Muted>
        ) : (
          <ActivityIndicator color={colors.accent} />
        )}
      </View>
    );
  }

  const all = KIND_OF_ITEM([...shop.locker, ...shop.items]);
  /* Feeds both windows the page's scroll (see SHOP_FILMS). */
  const scrolled = (top: number) => {
    films.scrolledTo(top);
    gridFilms.scrolledTo(top);
  };
  const sized = (height: number) => {
    films.sized(height);
    gridFilms.sized(height);
  };
  const item = openItem ? (all.get(openItem) ?? null) : null;
  const bundle = openBundle ? (shop.bundles.find((each) => each.slug === openBundle) ?? null) : null;
  const piecesOf = (each: ShopBundle) =>
    each.items.flatMap((slug) => {
      const found = all.get(slug);
      return found ? [found] : [];
    });

  return (
    <MoneyLabel.Provider value={moneyLabel}>
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ScrollView
        contentContainerStyle={{ paddingTop: spacing(2), paddingBottom: spacing(12), gap: spacing(5) }}
        scrollEventThrottle={64}
        onScroll={(event) => scrolled(event.nativeEvent.contentOffset.y)}
        onLayout={(event) => sized(event.nativeEvent.layout.height)}
      >
        {shop.gifts[0] && !giftGone ? (
          <GiftBanner
            line={giftedLine(shop.gifts[0].fromName, shop.gifts[0].name)}
            note={shop.gifts[0].note}
            onWear={() => {
              const gift = all.get(shop.gifts[0].slug);
              if (gift) void wear(gift.kind, gift.slug);
              setGiftGone(true);
              void shopGiftsSeen().catch(() => {});
            }}
            onDismiss={() => {
              setGiftGone(true);
              void shopGiftsSeen().catch(() => {});
            }}
          />
        ) : null}

        {shop.drop ? (
          <NearFilms films={films} first>
          <DropHero
            shop={shop}
            owner={owner}
            now={now}
            all={all}
            piecesOf={piecesOf}
            look={look}
            onBundle={(each) => setOpenBundle(each.slug)}
            onItem={(each) => setOpenItem(each.slug)}
          />
          </NearFilms>
        ) : null}

        <View onLayout={(event) => setStyleAt(event.nativeEvent.layout.y)}>
        <FindYourStyle
          films={gridFilms}
          onGridAt={(y) => {
            gridAt.current = y;
            gridFilms.listAt(styleAt + y);
          }}
          items={shop.items}
          owner={owner}
          look={look}
          kind={kind}
          sort={sort}
          seed={seed}
          onKind={setKind}
          onSort={() => setSorting(true)}
          onShuffle={() => {
            setSort("for-you");
            setSeed((value) => value + 1);
          }}
          onOpen={(each) => setOpenItem(each.slug)}
          onWish={(each) => actions.wish(each, !each.wished)}
          width={width}
        />
        </View>

        <NearFilms films={films}>
        <SetsRow
          bundles={shop.bundles.filter((each) => !shop.drop?.bundles.includes(each.slug))}
          owner={owner}
          piecesOf={piecesOf}
          look={look}
          onBundle={(each) => setOpenBundle(each.slug)}
        />
        </NearFilms>

        <RestoreRow onRestored={() => void refreshShop()} />
      </ScrollView>

      {/* The welcome gift's popup, a new player's first visit, once
          (welcome-notes.tsx). The website shows the same. */}
      {shop.welcome && !welcomeGone ? (
        <WelcomeShopPopup amount={shop.welcome} onClose={() => setWelcomeGone(true)} />
      ) : null}
      {item ? (
        <ItemSheet item={item} owner={owner} look={look} actions={actions} onClose={() => setOpenItem(null)} />
      ) : null}
      {bundle ? (
        <BundleSheet
          bundle={bundle}
          pieces={piecesOf(bundle)}
          owner={owner}
          look={look}
          actions={actions}
          onClose={() => setOpenBundle(null)}
        />
      ) : null}
      <ActionSheet
        items={
          sorting
            ? (Object.keys(SORT_LABEL) as ShopSort[]).map(
                (key): ActionItem => ({
                  key,
                  label: SORT_LABEL[key],
                  icon: key === sort ? "checkmark" : "swap-vertical-outline",
                  onPress: () => setSort(key),
                }),
              )
            : null
        }
        onClose={() => setSorting(false)}
      />
    </View>
    </MoneyLabel.Provider>
  );
}

/** "Maya sent you Sakura", the note, Wear and dismiss. */
function GiftBanner({
  line,
  note,
  onWear,
  onDismiss,
}: {
  line: string;
  note: string | null;
  onWear: () => void;
  onDismiss: () => void;
}) {
  return (
    <View
      style={{
        marginHorizontal: gutter,
        flexDirection: "row",
        alignItems: "center",
        gap: spacing(3),
        borderRadius: radius.card,
        borderWidth: 1,
        borderColor: colors.rose,
        backgroundColor: colors.elevated,
        padding: spacing(3),
      }}
    >
      <Ionicons name="gift" size={24} color={colors.rose} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "800" }}>{line}</Text>
        {note ? (
          <Text style={{ color: colors.textSecondary, fontSize: 13 }} numberOfLines={2}>
            {`"${note}"`}
          </Text>
        ) : null}
      </View>
      <Tap
        onPress={onWear}
        accessibilityLabel={WEAR}
        style={{
          borderRadius: 999,
          backgroundColor: colors.accent,
          paddingHorizontal: spacing(3.5),
          paddingVertical: spacing(1.5),
        }}
      >
        <Text style={{ color: colors.accentContrast, fontSize: 14, fontWeight: "800" }}>{WEAR}</Text>
      </Tap>
      <Tap onPress={onDismiss} hitSlop={10} accessibilityLabel={DISMISS}>
        <Ionicons name="close" size={20} color={colors.textMuted} />
      </Tap>
    </View>
  );
}

const BUNDLE_TILE = { w: 250, h: 300 };
const DROP_TILE = { w: 160, h: 300 };

/** The featured drop: its name, its line, its clock, and its rail. */
function DropHero({
  shop,
  owner,
  now,
  all,
  piecesOf,
  look,
  onBundle,
  onItem,
}: {
  shop: ShopFront;
  owner: ShopOwner;
  now: number;
  all: Map<string, ShopItem>;
  piecesOf: (bundle: ShopBundle) => ShopItem[];
  look: Look;
  onBundle: (bundle: ShopBundle) => void;
  onItem: (item: ShopItem) => void;
}) {
  const drop = shop.drop;
  if (!drop) return null;
  const ends = endsInLabel(drop.endsAt, now);
  const bundles = drop.bundles.flatMap((slug) => shop.bundles.filter((each) => each.slug === slug));
  const singles = drop.items.flatMap((slug) => {
    const found = all.get(slug);
    return found ? [found] : [];
  });

  return (
    <View style={{ gap: spacing(3) }}>
      <LinearGradient
        colors={[colors.emberDeep, colors.galaxyDeep, colors.frostDeep]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{
          marginHorizontal: gutter,
          borderRadius: radius.card,
          padding: spacing(4),
          gap: spacing(1.5),
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text style={{ color: colors.textPrimary, fontSize: 12, fontWeight: "800", letterSpacing: 1.5, opacity: 0.85 }}>
            NEW DROP
          </Text>
          {ends ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: spacing(1),
                borderRadius: 999,
                backgroundColor: colors.scrim,
                paddingHorizontal: spacing(2.5),
                paddingVertical: spacing(1),
              }}
            >
              <Ionicons name="time-outline" size={13} color={colors.textPrimary} />
              <Text style={{ color: colors.textPrimary, fontSize: 12, fontWeight: "700", fontVariant: ["tabular-nums"] }}>
                {ends}
              </Text>
            </View>
          ) : null}
        </View>
        <Text style={{ color: colors.textPrimary, fontSize: 32, fontWeight: "900" }}>{drop.name}</Text>
        <Text style={{ color: colors.textPrimary, fontSize: 15, opacity: 0.9 }}>{drop.tagline}</Text>
      </LinearGradient>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing(3), paddingHorizontal: gutter }}
      >
        {bundles.map((each) => (
          <BundleTile key={each.slug} each={each} owner={owner} piecesOf={piecesOf} look={look} onBundle={onBundle} />
        ))}
        {singles.map((each) => (
          <Tap
            key={each.slug}
            onPress={() => onItem(each)}
            accessibilityLabel={each.name}
            style={{
              width: DROP_TILE.w,
              height: DROP_TILE.h,
              borderRadius: radius.card,
              borderWidth: 1,
              borderColor: RARITY_COLOR[each.rarity],
              backgroundColor: colors.surface,
              overflow: "hidden",
            }}
          >
            <ItemArt owner={owner} kind={each.kind} slug={each.slug} width={DROP_TILE.w - 2} height={DROP_TILE.h - 92} />
            <View style={{ padding: spacing(3), gap: 2 }}>
              <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "800" }}>
                {each.name}
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>{KIND_SINGULAR[each.kind]}</Text>
              <TileStatus item={each} worn={look[each.kind] === each.slug} />
            </View>
          </Tap>
        ))}
      </ScrollView>
    </View>
  );
}

/** One set's tile: its pieces together, its name, and what it costs. */
function BundleTile({
  each,
  owner,
  piecesOf,
  look,
  onBundle,
}: {
  each: ShopBundle;
  owner: ShopOwner;
  piecesOf: (bundle: ShopBundle) => ShopItem[];
  look: Look;
  onBundle: (bundle: ShopBundle) => void;
}) {
  const pieces = piecesOf(each);
  const saving = savingLabel(each.price, each.fullPrice);
  const worn = each.owned && pieces.every((piece) => look[piece.kind] === piece.slug);
  return (
      <Tap
        onPress={() => onBundle(each)}
        accessibilityLabel={each.name}
        style={{
          width: BUNDLE_TILE.w,
          height: BUNDLE_TILE.h,
          borderRadius: radius.card,
          borderWidth: 1,
          borderColor: colors.borderStrong,
          backgroundColor: colors.surface,
          overflow: "hidden",
        }}
      >
        <BundleArt
          owner={owner}
          pieces={pieces.map((piece) => ({ kind: piece.kind, slug: piece.slug }))}
          width={BUNDLE_TILE.w}
          height={BUNDLE_TILE.h - 74}
        />
        <View style={{ padding: spacing(3), gap: spacing(1) }}>
          <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: "900" }}>
            {each.name}
          </Text>
          {each.owned ? (
            <Text style={{ color: worn ? colors.accent : colors.textSecondary, fontSize: 14, fontWeight: "700" }}>
              {worn ? WEARING : OWNED}
            </Text>
          ) : (
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
              <Prices price={each.price} money={each.money} />
              {saving ? (
                <Text style={{ color: colors.success, fontSize: 14, fontWeight: "800" }}>{saving}</Text>
              ) : null}
              {/* Owned in part: no set price in money, the rest
                  piece by piece (restOfSet). */}
              {restOfSet(pieces) ? (
                <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: "700" }}>
                  {GET_THE_REST}
                </Text>
              ) : null}
            </View>
          )}
        </View>
      </Tap>
  );
}

/**
 * Every set on sale outside the drop above (2026-12-16): a set is never
 * hidden because no drop is running, and a set released later lands
 * here. The website's twin is SetsRow in shop-floor.tsx.
 */
function SetsRow({
  bundles,
  owner,
  piecesOf,
  look,
  onBundle,
}: {
  bundles: ShopBundle[];
  owner: ShopOwner;
  piecesOf: (bundle: ShopBundle) => ShopItem[];
  look: Look;
  onBundle: (bundle: ShopBundle) => void;
}) {
  if (bundles.length === 0) return null;
  return (
    <View style={{ gap: spacing(3) }}>
      <Text style={{ paddingHorizontal: gutter, color: colors.textPrimary, fontSize: 22, fontWeight: "900" }}>{SETS}</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing(3), paddingHorizontal: gutter }}
      >
        {bundles.map((each) => (
          <BundleTile key={each.slug} each={each} owner={owner} piecesOf={piecesOf} look={look} onBundle={onBundle} />
        ))}
      </ScrollView>
    </View>
  );
}

/** Restore purchases: the sets this Apple ID bought, handed back. */
function RestoreRow({ onRestored }: { onRestored: () => void }) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  return (
    <View style={{ paddingHorizontal: gutter, alignItems: "center", gap: spacing(1) }}>
      <Tap
        onPress={() => {
          if (busy) return;
          setBusy(true);
          setSaid(null);
          void restoreSets()
            .then((result) => {
              if (!result) setSaid(PAY_UNAVAILABLE);
              else if (result.restored === 0) setSaid(RESTORE_NONE);
              else {
                setSaid(restoredLine(result.restored));
                onRestored();
              }
            })
            .catch(() => setSaid(RESTORE_NONE))
            .finally(() => setBusy(false));
        }}
        accessibilityRole="button"
        accessibilityLabel={RESTORE_PURCHASES}
        style={{ paddingVertical: spacing(2), paddingHorizontal: spacing(3) }}
      >
        <Text style={{ color: colors.textSecondary, fontSize: 14, fontWeight: "700", opacity: busy ? 0.5 : 1 }}>
          {RESTORE_PURCHASES}
        </Text>
      </Tap>
      <Text style={{ color: colors.textMuted, fontSize: 12, textAlign: "center" }}>{said ?? RESTORE_NOTE}</Text>
    </View>
  );
}

/** Price, Owned or Wearing: a tile's last line. */
function TileStatus({ item, worn }: { item: ShopItem; worn: boolean }) {
  if (worn) return <Text style={{ color: colors.accent, fontSize: 13, fontWeight: "800" }}>{WEARING}</Text>;
  if (item.owned) return <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: "700" }}>{OWNED}</Text>;
  return <Prices price={item.price} money={item.money} size={14} />;
}

/** The grid: sort, shuffle, kind chips, two tiles a row. */
function FindYourStyle({
  films,
  onGridAt,
  items,
  owner,
  look,
  kind,
  sort,
  seed,
  onKind,
  onSort,
  onShuffle,
  onOpen,
  onWish,
  width,
}: {
  films: FilmWindow;
  onGridAt: (y: number) => void;
  items: ShopItem[];
  owner: ShopOwner;
  look: Look;
  kind: ShopKind | null;
  sort: ShopSort;
  seed: number;
  onKind: (kind: ShopKind | null) => void;
  onSort: () => void;
  onShuffle: () => void;
  onOpen: (item: ShopItem) => void;
  onWish: (item: ShopItem) => void;
  width: number;
}) {
  const shown = useMemo(
    () => sortItems(kind ? items.filter((item) => item.kind === kind) : items, sort, seed),
    [items, kind, sort, seed],
  );
  const kinds = SHOP_KINDS.filter((each) => items.some((item) => item.kind === each));
  const gap = spacing(3);
  const tile = Math.floor((width - gutter * 2 - gap) / 2);
  const art = Math.round(tile * 0.9);

  const chip = (label: string, on: boolean, onPress: () => void, key: string) => (
    <Tap
      key={key}
      onPress={onPress}
      accessibilityLabel={label}
      accessibilityState={{ selected: on }}
      style={{
        borderRadius: 999,
        borderWidth: 1,
        borderColor: on ? colors.accent : colors.border,
        backgroundColor: on ? colors.accentTint : colors.elevated,
        paddingHorizontal: spacing(3.5),
        paddingVertical: spacing(2),
      }}
    >
      <Text style={{ color: on ? colors.accent : colors.textSecondary, fontSize: 14, fontWeight: "600" }}>{label}</Text>
    </Tap>
  );

  return (
    <View style={{ gap: spacing(3) }}>
      <View style={{ paddingHorizontal: gutter, gap: spacing(1) }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
          <Text style={{ flex: 1, color: colors.textPrimary, fontSize: 22, fontWeight: "900" }}>{FIND_YOUR_STYLE}</Text>
          <Tap
            onPress={onSort}
            accessibilityLabel={SORT_LABEL[sort]}
            style={{ flexDirection: "row", alignItems: "center", gap: spacing(1), padding: spacing(1) }}
          >
            <Ionicons name="swap-vertical" size={16} color={colors.textSecondary} />
            <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: "700" }}>{SORT_LABEL[sort]}</Text>
          </Tap>
          <Tap
            onPress={onShuffle}
            accessibilityLabel={SHUFFLE}
            style={{ flexDirection: "row", alignItems: "center", gap: spacing(1), padding: spacing(1) }}
          >
            <Ionicons name="shuffle" size={16} color={colors.textSecondary} />
            <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: "700" }}>{SHUFFLE}</Text>
          </Tap>
        </View>
        <Muted>{FIND_YOUR_STYLE_INFO}</Muted>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing(2), paddingHorizontal: gutter }}
      >
        {chip(ALL, kind === null, () => onKind(null), "all")}
        {kinds.map((each) => chip(KIND_LABEL[each], kind === each, () => onKind(each), each))}
      </ScrollView>

      {shown.length === 0 ? (
        <View style={{ paddingHorizontal: gutter }}>
          <Muted>{NOTHING_HERE}</Muted>
        </View>
      ) : (
        <View
          style={{ flexDirection: "row", flexWrap: "wrap", gap, paddingHorizontal: gutter }}
          onLayout={(event) => onGridAt(event.nativeEvent.layout.y)}
        >
          {shown.map((item, index) => (
            <NearFilms key={item.slug} films={films} first={index < 6} style={{ width: tile }}>
            <Tap
              onPress={() => onOpen(item)}
              accessibilityLabel={item.name}
              style={{
                width: tile,
                borderRadius: radius.card,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.surface,
                overflow: "hidden",
              }}
            >
              <View style={{ height: art, backgroundColor: colors.elevated }}>
                <ItemArt owner={owner} kind={item.kind} slug={item.slug} width={tile - 2} height={art} />
                {/* The rarity's accent along the art's foot. */}
                <View
                  style={{
                    position: "absolute",
                    left: 0,
                    right: 0,
                    bottom: 0,
                    height: 3,
                    backgroundColor: RARITY_COLOR[item.rarity],
                  }}
                />
                {item.isNew ? (
                  <View
                    style={{
                      position: "absolute",
                      left: spacing(2),
                      top: spacing(2),
                      borderRadius: 999,
                      backgroundColor: colors.accent,
                      paddingHorizontal: spacing(2),
                      paddingVertical: 2,
                    }}
                  >
                    <Text style={{ color: colors.accentContrast, fontSize: 10, fontWeight: "900" }}>NEW</Text>
                  </View>
                ) : null}
                <View style={{ position: "absolute", right: spacing(2), top: spacing(2) }}>
                  <Heart on={item.wished} onPress={() => onWish(item)} />
                </View>
              </View>
              <View style={{ padding: spacing(3), gap: 2 }}>
                <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "800" }}>
                  {item.name}
                </Text>
                <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 12 }}>
                  {KIND_SINGULAR[item.kind]}
                </Text>
                <View style={{ marginTop: spacing(1) }}>
                  <TileStatus item={item} worn={look[item.kind] === item.slug} />
                </View>
              </View>
            </Tap>
            </NearFilms>
          ))}
        </View>
      )}
    </View>
  );
}
