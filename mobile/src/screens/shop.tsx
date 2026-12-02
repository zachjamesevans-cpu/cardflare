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
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";

import type { StackParams } from "../../App";
import { ActionSheet, type ActionItem } from "../action-menu";
import { demoOn } from "../demo/demo-mode";
import {
  getPacks,
  getProfile,
  getShop,
  shopBuy,
  shopBuyBundle,
  shopGift,
  shopGiftsSeen,
  shopWear,
  shopWearBundle,
  shopWish,
  type PackSeries,
  type Profile,
  type SealedPack,
  type Wardrobe,
  type ShopBundle,
  type ShopFront,
  type ShopItem,
} from "../api";
import { buyWithMoney, priceLabels, type MoneyOutcome } from "../cosmetic-iap";
import { packItemLabels } from "../pack-labels";
import { PackShopSection } from "../pack-shop";
import { BundleArt, ItemArt, RARITY_COLOR, type Look, type ShopOwner } from "../shop-art";
import { Locker } from "../shop-locker";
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
  KIND_LABEL,
  KIND_SINGULAR,
  NOTHING_HERE,
  OWNED,
  PACKS_INTRO,
  SHOP_KINDS,
  SHOP_TABS,
  SHUFFLE,
  SORT_LABEL,
  TO_SPEND,
  WEAR,
  WEARING,
  bundleSize,
  endsInLabel,
  giftedLine,
  savingLabel,
  sortItems,
  type ShopKind,
  type ShopSort,
  type ShopTab,
} from "../shop-rules";
import { colors, gutter, radius, spacing } from "../theme";
import { Muted, Tap } from "../ui";

/**
 * The Shop (2026-12-03), the website's /shop: the founder's "i think our
 * shop should work like discord for cosmetics... opening packs would be
 * good too...", and then (same day) "let people buy any cosmetic with
 * embers, but if they want to buy them outright with money they can".
 * Embers are earned, never sold; every cosmetic and set has both prices.
 *
 * Three tabs, swiped or tapped, in the website's order and words:
 *
 * - Shop: a gift waiting, the featured drop (its sets first, then its
 *   pieces, with a live countdown), then Find your style - every
 *   cosmetic on sale in a two-column grid with sort, shuffle, kind
 *   chips and hearts. A tile opens Try it on: YOU, wearing only that
 *   one thing, none of the rest of your look.
 * - Packs: sealed packs, bought and torn open (pack-shop.tsx).
 * - Locker: how cosmetics are applied now - you pinned at the top, a
 *   row per kind of what you own, a tap wears it (shop-locker.tsx).
 *
 * Buying outright goes through the App Store at one of a few price
 * points (cosmetic-iap.ts).
 *
 * Every word is in shop-rules.ts, the website's twin.
 */

const KIND_OF_ITEM = (items: ShopItem[]) => new Map(items.map((item) => [item.slug, item]));

export function ShopScreen({ initialTab }: { initialTab?: ShopTab }) {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const { width } = useWindowDimensions();
  const [tab, setTab] = useState(() => Math.max(0, SHOP_TABS.indexOf(initialTab ?? "Shop")));
  const pager = useRef<ScrollView>(null);
  const [pagerWidth, setPagerWidth] = useState(width);

  const [shop, setShop] = useState<ShopFront | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [failed, setFailed] = useState(false);
  /* What you wear, moved before the server answers (optimistic). */
  const [look, setLook] = useState<Look>({});
  const [packSeries, setPackSeries] = useState<PackSeries[]>([]);
  /* The older frames, holos and effects: Origin's packs name them. */
  const [wardrobe, setWardrobe] = useState<Wardrobe | null>(null);
  const [sealed, setSealed] = useState<SealedPack[]>([]);

  const [openItem, setOpenItem] = useState<string | null>(null);
  const [openBundle, setOpenBundle] = useState<string | null>(null);
  const [kind, setKind] = useState<ShopKind | null>(null);
  const [sort, setSort] = useState<ShopSort>("for-you");
  const [seed, setSeed] = useState(0);
  const [sorting, setSorting] = useState(false);
  const [giftGone, setGiftGone] = useState(false);
  const [now, setNow] = useState(Date.now());
  /* Apple's price strings for the points, once the store answers. */
  const [moneyLabels, setMoneyLabels] = useState<Record<string, string>>({});
  useEffect(() => {
    let alive = true;
    priceLabels()
      .then((labels) => alive && setMoneyLabels(labels))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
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
          .then((result) => {
            setWardrobe(result.wardrobe);
            return result.profile;
          })
          .catch(() => null),
      ]);
      /* Demo mode lays the real account's own wardrobe into the Locker
         from the profile it has just read: ask once more, locally. */
      const shown = demoOn() ? await getShop().catch(() => front) : front;
      setShop(shown);
      if (me) setProfile(me);
      setLook(lookFrom(shown, me));
      setFailed(false);
    } catch {
      setFailed(true);
    }
    getPacks()
      .then((packs) => {
        setPackSeries(packs.series ?? []);
        setSealed(packs.packs ?? []);
      })
      .catch(() => {});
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
    }, [load]),
  );

  /* The countdown ticks once a minute. */
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);


  const go = (index: number) => {
    setTab(index);
    pager.current?.scrollTo({ x: index * pagerWidth, animated: true });
  };
  /* Land on the asked-for tab once the pager knows its width. */
  const landed = useRef(false);
  useEffect(() => {
    if (landed.current || pagerWidth <= 0) return;
    landed.current = true;
    if (tab > 0) setTimeout(() => pager.current?.scrollTo({ x: tab * pagerWidth, animated: false }), 0);
  }, [pagerWidth, tab]);

  const onPaged = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const index = Math.round(event.nativeEvent.contentOffset.x / Math.max(1, pagerWidth));
    if (index !== tab) setTab(index);
  };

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
      /* Every drawn item on the floor and in the locker, so tiles,
         bundles, try-on and the locker draw the file, not a stand-in. */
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

  /** A money purchase's ending: the floor re-read when it landed. */
  const afterMoney = async (outcome: MoneyOutcome): Promise<MoneyOutcome> => {
    if (outcome.kind === "bought") {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      await refreshShop();
    } else if (outcome.kind !== "cancelled") {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    }
    return outcome;
  };

  const actions: ShopSheetActions = {
    balance: shop?.balance ?? 0,
    buyMoney: async (item) => {
      if (!item.money || !profile?.playerId) return { kind: "unavailable" };
      return afterMoney(await buyWithMoney(profile.playerId, { slug: item.slug }, item.money));
    },
    buyBundleMoney: async (bundle) => {
      if (!bundle.money || !profile?.playerId) return { kind: "unavailable" };
      return afterMoney(await buyWithMoney(profile.playerId, { bundle: bundle.slug }, bundle.money));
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
      {/* The balance: what you can spend, never the earned badge. */}
      <View
        accessibilityLabel={`${shop.balance} Embers ${TO_SPEND}`}
        style={{
          alignSelf: "flex-end",
          flexDirection: "row",
          alignItems: "center",
          gap: spacing(1),
          marginHorizontal: gutter,
          marginTop: spacing(2),
          borderRadius: 999,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.elevated,
          paddingHorizontal: spacing(3),
          paddingVertical: spacing(1),
        }}
      >
        <Ionicons name="flame" size={14} color={colors.accent} />
        <Text
          style={{
            color: colors.accent,
            fontWeight: "800",
            fontSize: 14,
            fontVariant: ["tabular-nums"],
          }}
        >
          {shop.balance.toLocaleString("en-US")}
        </Text>
        <Text style={{ color: colors.textMuted, fontSize: 13 }}>{TO_SPEND}</Text>
      </View>

      {/* The tabs: a segmented strip, swiped or tapped. */}
      <View
        accessibilityRole="tablist"
        style={{
          flexDirection: "row",
          marginHorizontal: gutter,
          marginTop: spacing(2),
          marginBottom: spacing(1),
          padding: 3,
          borderRadius: 999,
          backgroundColor: colors.elevated,
          borderWidth: 1,
          borderColor: colors.border,
        }}
      >
        {SHOP_TABS.map((label, index) => {
          const on = index === tab;
          return (
            <Tap
              key={label}
              onPress={() => go(index)}
              accessibilityRole="tab"
              accessibilityLabel={label}
              accessibilityState={{ selected: on }}
              style={{
                flex: 1,
                alignItems: "center",
                paddingVertical: spacing(2),
                borderRadius: 999,
                backgroundColor: on ? colors.accent : "transparent",
              }}
            >
              <Text
                style={{
                  color: on ? colors.accentContrast : colors.textSecondary,
                  fontSize: 14,
                  fontWeight: on ? "800" : "600",
                }}
              >
                {label}
              </Text>
            </Tap>
          );
        })}
      </View>

      <ScrollView
        ref={pager}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onPaged}
        onLayout={(event) => setPagerWidth(Math.round(event.nativeEvent.layout.width))}
        style={{ flex: 1 }}
      >
        {/* Shop */}
        <View style={{ width: pagerWidth }}>
          <ScrollView contentContainerStyle={{ paddingTop: spacing(2), paddingBottom: spacing(12), gap: spacing(5) }}>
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
            ) : null}

            <FindYourStyle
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
              width={pagerWidth}
            />
          </ScrollView>
        </View>

        {/* Packs */}
        <View style={{ width: pagerWidth }}>
          <ScrollView contentContainerStyle={{ padding: gutter, paddingBottom: spacing(12), gap: spacing(4) }}>
            <Muted>{PACKS_INTRO}</Muted>
            {packSeries.length === 0 ? <ActivityIndicator color={colors.accent} /> : null}
            {packSeries.map((series) => (
              <PackShopSection
                /* Keyed by the set alone: a re-read must not remount it
                   mid-opening. It keeps its own sealed list from here. */
                key={series.id}
                series={series}
                sealed={sealed}
                names={{
                  ...Object.fromEntries([...all.values()].map((each) => [each.slug, each.name])),
                  ...(wardrobe
                    ? packItemLabels([
                        ...wardrobe.avatarFrames.map((item) => ({ ...item, kind: "frame" })),
                        ...wardrobe.cardFrames.map((item) => ({ ...item, kind: "frame" })),
                        ...wardrobe.holos.map((item) => ({ ...item, kind: "holo" })),
                        ...wardrobe.effects.map((item) => ({ ...item, kind: "effect" })),
                      ])
                    : {}),
                  ...(series.names ?? {}),
                }}
                onChanged={() => void load()}
                pro={profile?.pro !== false}
                onPro={() => navigation.navigate("Pro")}
              />
            ))}
          </ScrollView>
        </View>

        {/* Locker */}
        <View style={{ width: pagerWidth }}>
          <Locker
            owner={owner}
            look={look}
            locker={shop.locker}
            bundles={shop.bundles.filter((each) => each.owned)}
            onWear={(on, slug) => void wear(on, slug)}
            onWearSet={(each) => void actions.wearBundle(each)}
            onFind={(on) => {
              setKind(on);
              go(0);
            }}
          />
        </View>
      </ScrollView>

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
        {bundles.map((each) => {
          const pieces = piecesOf(each);
          const saving = savingLabel(each.price, each.fullPrice);
          const worn = each.owned && pieces.every((piece) => look[piece.kind] === piece.slug);
          return (
            <Tap
              key={each.slug}
              onPress={() => onBundle(each)}
              accessibilityLabel={`${bundleSize(each.items.length)} ${each.name}`}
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
                  {`${bundleSize(each.items.length)} ${each.name}`}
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
                  </View>
                )}
              </View>
            </Tap>
          );
        })}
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

/** Price, Owned or Wearing: a tile's last line. */
function TileStatus({ item, worn }: { item: ShopItem; worn: boolean }) {
  if (worn) return <Text style={{ color: colors.accent, fontSize: 13, fontWeight: "800" }}>{WEARING}</Text>;
  if (item.owned) return <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: "700" }}>{OWNED}</Text>;
  return <Prices price={item.price} money={item.money} size={14} />;
}

/** The grid: sort, shuffle, kind chips, two tiles a row. */
function FindYourStyle({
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
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap, paddingHorizontal: gutter }}>
          {shown.map((item) => (
            <Tap
              key={item.slug}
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
          ))}
        </View>
      )}
    </View>
  );
}
