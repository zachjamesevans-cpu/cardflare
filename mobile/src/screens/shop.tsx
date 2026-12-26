import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Dimensions,
  InteractionManager,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
  type TextStyle,
  type ViewStyle,
} from "react-native";

import type { StackParams } from "../../App";
import { ActionSheet, type ActionItem } from "../action-menu";
import { cachedPlayerId, readCache, writeCache } from "../cache";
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
  type ShopGift,
  type ShopItem,
} from "../api";
import { buyWithMoney, priceLabels, restoreSets, settleOnShopOpen, type MoneyOutcome } from "../cosmetic-iap";
import { BundleArt, ItemArt, RARITY_COLOR, type Look, type ShopOwner } from "../shop-art";
import { NearFilms, useFilmWindow } from "../near-films";
import { useShopSeen } from "../shop-seen";
import type { FilmWindow } from "../film-window";

/** How near, in screens, a shop tile's art starts and stops playing. */
const SHOP_FILM_RANGE = { ahead: 0.5, behind: 1 };
/*
 * Find your style's tiles, drawn a batch at a time (2026-12-25): the
 * grid is below the fold and was every cosmetic on sale at once, each
 * tile its own Skia canvas, built in the same frame as the drop at the
 * top. The first batch is small when a drop leads the page (the drop is
 * what is seen first), grows once that first frame is done, then grows
 * as the scroll nears the grid's end.
 */
const GRID_FIRST_UNDER_DROP = 4;
const GRID_BATCH = 8;
import {
  BundleSheet,
  Heart,
  ItemSheet,
  MoneyLabel,
  Prices,
  type ShopSheetActions,
} from "../shop-sheets";
import {
  ALL,
  FIND_YOUR_STYLE,
  GET_THE_REST,
  KIND_LABEL,
  KIND_SINGULAR,
  NEW_TAG,
  NOTHING_HERE,
  OWNED,
  PAY_UNAVAILABLE,
  RESTORE_NONE,
  RESTORE_NOTE,
  RESTORE_PURCHASES,
  SETS,
  SHOP_KINDS,
  SORT_LABEL,
  WEARING,
  endsInLabel,
  featuredSlugs,
  giftedLine,
  restOfSet,
  restoredLine,
  showsNew,
  sortItems,
  toSpendLabel,
  type ShopKind,
  type ShopSort,
} from "../shop-rules";
import { FilterChip } from "../filter-chip";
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
 * cosmetic on sale in a two-column grid with a sort, kind chips and
 * hearts.
 *
 * Decluttered 2026-12-25 (the design audit, founder-approved), the
 * website's same changes in shop-floor.tsx: the gift banner (note, Wear,
 * close) is one row that opens the gift's own preview; the drop says
 * its name and how long is left, no kicker above it and no tagline; a price
 * reads "450 Embers or $9.99"; Find your style lost its explainer and
 * the Shuffle button.
 *
 * And it no longer opens on a spinner. It waited on the shop AND the
 * whole profile (the heavy read: milestones, wardrobe) before drawing
 * anything, then in demo mode read the shop once more. Now last
 * visit's floor and profile paint at once (cache.ts), the floor draws
 * the moment the shop answers, and the profile only fills in the face. A tile opens Try it on: YOU, wearing only that one thing,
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

  const [openItem, setOpenItemSlug] = useState<string | null>(null);
  /* Opening a piece is seeing it: its tile stops saying NEW (showsNew). */
  const { seen, markSeen } = useShopSeen();
  const setOpenItem = useCallback(
    (slug: string | null) => {
      if (slug) markSeen(slug);
      setOpenItemSlug(slug);
    },
    [markSeen],
  );
  const [openBundle, setOpenBundle] = useState<string | null>(null);
  const [kind, setKind] = useState<ShopKind | null>(null);
  const [sort, setSort] = useState<ShopSort>("for-you");
  /* Whether the floor on screen is this visit's, not last visit's paint
     (cache.ts: a paint, never a source of truth). A sheet buys and
     wears, so it opens only on a fresh floor: tapped during the paint,
     it opens the moment the fresh one lands. */
  const [fresh, setFresh] = useState(false);
  /* Gifts opened on this visit; the server has them as seen behind. */
  const [viewedGifts, setViewedGifts] = useState<string[]>([]);
  const [openGift, setOpenGift] = useState<ShopGift | null>(null);
  /* How many of Find your style's tiles are drawn (GRID_BATCH). */
  const [gridLimit, setGridLimit] = useState(GRID_BATCH);
  /* Whether the page's first frame is done (the drop drawn). */
  const [gridWarm, setGridWarm] = useState(false);
  const gridBottom = useRef(0);
  /* Where the grid ended when it last grew: one batch per new end. */
  const grewAt = useRef(-1);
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

  const shopRef = useRef<ShopFront | null>(null);
  shopRef.current = shop;
  const profileRef = useRef<Profile | null>(null);
  profileRef.current = profile;

  /*
   * The opening read. It used to await the shop and the profile together
   * and nothing drew until BOTH answered: the profile is the app's
   * heaviest read (milestones paid, the wardrobe built), so the floor,
   * which was ready first, sat behind a spinner for it. Now the floor
   * draws the moment it lands and the profile fills in the face after.
   */
  const load = useCallback(async () => {
    const floor = getShop(true).then((front) => {
      setShop(front);
      setLook(lookFrom(front, profileRef.current));
      setFresh(true);
      setFailed(false);
      /* Remembered for next visit's first frame. Never demo's made-up
         floor, which would paint over the real one later. */
      if (!demoOn()) {
        void cachedPlayerId().then((id) => {
          if (id) void writeCache("shop", id, front);
        });
      }
      return front;
    });
    const me = getProfile()
      .then((result) => result.profile)
      .catch(() => null);
    try {
      const [front, profileNow] = await Promise.all([floor, me]);
      if (profileNow) setProfile(profileNow);
      /* Demo mode lays the real account's own wardrobe into what you own
         from the profile it has just read: ask once more, locally. */
      const shown = demoOn() ? await getShop().catch(() => front) : front;
      if (shown !== front) setShop(shown);
      setLook(lookFrom(shown, profileNow ?? profileRef.current));
    } catch {
      setFailed(true);
    }
  }, [lookFrom]);

  /*
   * Last visit's floor and profile, painted before this one answers:
   * the header's balance, the drop and the grid in the first frame. The
   * profile is the one the Profile tab keeps (screens/profile.tsx).
   * Only if it wins the race; never in demo mode.
   */
  useEffect(() => {
    let live = true;
    void (async () => {
      if (demoOn()) return;
      const id = await cachedPlayerId();
      if (!id || !live) return;
      const [paint, me] = await Promise.all([
        readCache<ShopFront>("shop", id),
        readCache<{ profile: Profile }>("profile", id),
      ]);
      if (!live) return;
      if (me?.profile && !profileRef.current) setProfile(me.profile);
      if (paint && !shopRef.current) {
        setShop(paint);
        setLook(lookFrom(paint, me?.profile ?? null));
      }
    })();
    return () => {
      live = false;
    };
  }, [lookFrom]);

  /* After a buy or a gift: the floor alone, quickly, so the sheet's
     Buy turns into Wear without waiting on the profile. */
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

  /* Under a drop, the grid starts with a few tiles so the drop's first
     frame is its own, and fills its first batch once that frame is done. */
  const hasDrop = Boolean(shop?.drop);
  useEffect(() => {
    if (!hasDrop) return;
    const task = InteractionManager.runAfterInteractions(() => setGridWarm(true));
    return () => task.cancel();
  }, [hasDrop]);


  /* The balance, on the header's right beside the title: what you can
     spend, never the earned badge. Known before the shop answers: last
     visit's floor, else the profile's own balance, the same column
     (players.embers_balance) the shop reads. */
  const balance = shop?.balance ?? profile?.embersBalance ?? null;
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
      /* No profile yet: a plain face, never a "Y" for "You". */
      standIn: !profile,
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
    /* Nothing remembered yet (a first visit): the floor's shape, still,
       under the header and its balance, until the shop answers. */
    return <ShopSkeleton failed={failed} width={width} films={gridFilms} />;
  }

  const all = KIND_OF_ITEM([...shop.locker, ...shop.items]);
  /* What the drop above already shows: never tagged NEW below it. */
  const featured = featuredSlugs(shop.drop, shop.bundles);
  /* Feeds both windows the page's scroll (see SHOP_FILMS). */
  const scrolled = (top: number) => {
    films.scrolledTo(top);
    gridFilms.scrolledTo(top);
    /* The next batch of tiles once the grid's end is a screen away. */
    const screen = Dimensions.get("window").height;
    if (top + screen * 2 > styleAt + gridBottom.current && grewAt.current !== gridBottom.current) {
      grewAt.current = gridBottom.current;
      setGridLimit((now) => (now < shop.items.length ? now + GRID_BATCH : now));
    }
  };
  const sized = (height: number) => {
    films.sized(height);
    gridFilms.sized(height);
  };
  /* Sheets open only on a fresh floor (see `fresh`). */
  const item = openItem && fresh ? (all.get(openItem) ?? null) : null;
  const bundle =
    openBundle && fresh ? (shop.bundles.find((each) => each.slug === openBundle) ?? null) : null;
  /* The newest gift not yet opened, one row at a time; a gift whose
     cosmetic is not on this floor has no preview to open, so no row. */
  const gift = shop.gifts.find((each) => !viewedGifts.includes(each.id) && all.has(each.slug)) ?? null;
  const giftItem = openGift && fresh ? (all.get(openGift.slug) ?? null) : null;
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
        {/* Only over last visit's paint: a failed re-read under a fresh
            floor changes nothing anybody can see. */}
        {failed && !fresh ? (
          <View style={{ paddingHorizontal: gutter }}>
            <Muted>Could not load the shop. Go back and try again.</Muted>
          </View>
        ) : null}

        {gift ? (
          <GiftRow
            line={giftedLine(gift.fromName, gift.name)}
            onPress={() => {
              /* Opening it is seeing it: gone from the top for good, kept
                 among what you own. A dropped save brings it back. */
              setViewedGifts((now) => [...now, gift.id]);
              setOpenGift(gift);
              void shopGiftsSeen(gift.id).catch(() => {});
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
          onGridAt={(y, height) => {
            gridAt.current = y;
            gridBottom.current = y + height;
            gridFilms.listAt(styleAt + y);
          }}
          items={shop.items}
          featured={featured}
          seen={seen}
          owner={owner}
          look={look}
          kind={kind}
          sort={sort}
          limit={shop.drop && !gridWarm ? GRID_FIRST_UNDER_DROP : gridLimit}
          firstOnScreen={!shop.drop}
          onKind={setKind}
          onSort={() => setSorting(true)}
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
      {giftItem && openGift ? (
        <ItemSheet
          item={giftItem}
          owner={owner}
          look={look}
          actions={actions}
          gift={{ fromName: openGift.fromName, note: openGift.note }}
          onClose={() => setOpenGift(null)}
        />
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

/**
 * "Maya Chen sent you Sakura", a gift icon and a chevron: one quiet row,
 * the whole row the tap (2026-12-25). It opens the gift's preview, where
 * the note is and Wear is. No Wear here and no close button.
 */
function GiftRow({ line, onPress }: { line: string; onPress: () => void }) {
  return (
    <Tap
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={line}
      style={{
        marginHorizontal: gutter,
        flexDirection: "row",
        alignItems: "center",
        gap: spacing(3),
        paddingVertical: spacing(2),
      }}
    >
      <Ionicons name="gift-outline" size={20} color={colors.textSecondary} />
      <Text numberOfLines={1} style={{ flex: 1, color: colors.textPrimary, fontSize: 15, fontWeight: "700" }}>
        {line}
      </Text>
      <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
    </Tap>
  );
}

/**
 * The floor's shape before anything is known (a first visit, nothing
 * remembered): the drop's banner, its rail and Find your style's first
 * tiles, so the page is there at once and the art lands into it rather
 * than a spinner giving way to a whole screen.
 *
 * One neutral stand-in everywhere (2026-12-25): a flat elevated shape,
 * no initial, no empty card outline. Every box is the loaded page's own
 * box at the loaded page's own size: Find your style is the real
 * header, sort and chip row with still tiles in the grid, and the
 * banner holds its words invisibly, so nothing moves when the floor
 * lands.
 */
function ShopSkeleton({ failed, width, films }: { failed: boolean; width: number; films: FilmWindow }) {
  const block = { borderRadius: radius.card, backgroundColor: colors.elevated };
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.canvas }}
      contentContainerStyle={{ paddingTop: spacing(2), paddingBottom: spacing(12), gap: spacing(5) }}
      scrollEnabled={false}
    >
      {failed ? (
        <View style={{ paddingHorizontal: gutter }}>
          <Muted>Could not load the shop. Go back and try again.</Muted>
        </View>
      ) : null}
      <View style={{ gap: spacing(3) }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {/* DropHero's banner, its words held invisibly for its height. */}
        <View style={[block, { marginHorizontal: gutter, padding: spacing(4), gap: spacing(1.5) }]}>
          <Text style={[DROP_NAME, { opacity: 0 }]}> </Text>
          <View style={[DROP_CLOCK, { opacity: 0 }]}>
            <Ionicons name="time-outline" size={13} color={colors.textPrimary} />
            <Text style={DROP_CLOCK_TEXT}> </Text>
          </View>
        </View>
        <View style={{ flexDirection: "row", gap: spacing(3), paddingHorizontal: gutter }}>
          <View style={[block, { width: BUNDLE_TILE.w, height: BUNDLE_TILE.h }]} />
          <View style={[block, { width: DROP_TILE.w, height: DROP_TILE.h }]} />
        </View>
      </View>
      <FindYourStyle
        films={films}
        onGridAt={() => {}}
        items={[]}
        featured={NO_SLUGS}
        seen={null}
        owner={STAND_IN_OWNER}
        look={{}}
        kind={null}
        sort="for-you"
        limit={0}
        firstOnScreen={false}
        standIns={4}
        onKind={() => {}}
        onSort={() => {}}
        onOpen={() => {}}
        onWish={() => {}}
        width={width}
      />
    </ScrollView>
  );
}

const NO_SLUGS: ReadonlySet<string> = new Set();
const STAND_IN_OWNER: ShopOwner = {
  playerId: "you",
  displayName: "",
  avatarUrl: null,
  frame: null,
  cardImage: null,
  standIn: true,
};

/** A grid tile's words, shared with its still stand-in so both are one height. */
const TILE_NAME: TextStyle = { color: colors.textPrimary, fontSize: 15, fontWeight: "800" };
const TILE_KIND: TextStyle = { color: colors.textMuted, fontSize: 12 };
const TILE_PRICE: TextStyle = { fontSize: 14, fontWeight: "800" };
const DROP_NAME: TextStyle = { color: colors.textPrimary, fontSize: 32, fontWeight: "900" };
const DROP_CLOCK: ViewStyle = {
  alignSelf: "flex-start",
  flexDirection: "row",
  alignItems: "center",
  gap: spacing(1),
  borderRadius: 999,
  backgroundColor: colors.scrim,
  paddingHorizontal: spacing(2.5),
  paddingVertical: spacing(1),
};
const DROP_CLOCK_TEXT: TextStyle = {
  color: colors.textPrimary,
  fontSize: 12,
  fontWeight: "700",
  fontVariant: ["tabular-nums"],
};

/**
 * One grid tile before the floor has answered: the tile's own box (its
 * border, its art's height, its three lines of words held invisibly),
 * flat and elevated, nothing drawn on it.
 */
function StandInTile({ width, art }: { width: number; art: number }) {
  return (
    <View
      style={{
        width,
        borderRadius: radius.card,
        borderWidth: 1,
        borderColor: colors.elevated,
        backgroundColor: colors.elevated,
        overflow: "hidden",
      }}
    >
      <View style={{ height: art }} />
      <View style={{ padding: spacing(3), gap: 2, opacity: 0 }}>
        <Text numberOfLines={1} style={TILE_NAME}> </Text>
        <Text numberOfLines={1} style={TILE_KIND}> </Text>
        <View style={{ marginTop: spacing(1) }}>
          <Text style={TILE_PRICE}> </Text>
        </View>
      </View>
    </View>
  );
}

const BUNDLE_TILE = { w: 250, h: 300 };
const DROP_TILE = { w: 160, h: 300 };

/** The featured drop: its name, its clock, and its rail. No kicker, no
    tagline (2026-12-25): the name and how long is left are the news. */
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
        <Text style={DROP_NAME}>{drop.name}</Text>
        {ends ? (
          <View style={DROP_CLOCK}>
            <Ionicons name="time-outline" size={13} color={colors.textPrimary} />
            <Text style={DROP_CLOCK_TEXT}>{ends}</Text>
          </View>
        ) : null}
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
            <View style={{ gap: spacing(1) }}>
              {/* No "-25%" here: off what, paid how? The set's sheet
                  says the saving in words (setSavingLine). */}
              <Prices price={each.price} money={each.money} />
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

/** The grid: one sort, kind chips, two tiles a row, drawn a batch at a
    time (GRID_BATCH). */
function FindYourStyle({
  films,
  onGridAt,
  items,
  featured,
  seen,
  owner,
  look,
  kind,
  sort,
  limit,
  firstOnScreen,
  standIns = 0,
  onKind,
  onSort,
  onOpen,
  onWish,
  width,
}: {
  films: FilmWindow;
  onGridAt: (y: number, height: number) => void;
  items: ShopItem[];
  /** The featured drop's pieces, never tagged NEW here (showsNew). */
  featured: ReadonlySet<string>;
  /** What this device has opened, null until it has said. */
  seen: ReadonlySet<string> | null;
  owner: ShopOwner;
  look: Look;
  kind: ShopKind | null;
  sort: ShopSort;
  /** How many tiles are drawn so far. */
  limit: number;
  /** No drop above: the grid is the first thing seen, so it plays first. */
  firstOnScreen: boolean;
  /**
   * The first visit's shape (ShopSkeleton): no items yet, so this many
   * still tiles stand where the first tiles will land, the same size.
   */
  standIns?: number;
  onKind: (kind: ShopKind | null) => void;
  onSort: () => void;
  onOpen: (item: ShopItem) => void;
  onWish: (item: ShopItem) => void;
  width: number;
}) {
  const shown = useMemo(
    () => sortItems(kind ? items.filter((item) => item.kind === kind) : items, sort),
    [items, kind, sort],
  );
  const kinds = SHOP_KINDS.filter((each) => items.some((item) => item.kind === each));
  const gap = spacing(3);
  const tile = Math.floor((width - gutter * 2 - gap) / 2);
  const art = Math.round(tile * 0.9);

  const chip = (label: string, on: boolean, onPress: () => void, key: string) => (
    <FilterChip key={key} label={label} selected={on} onPress={onPress} />
  );

  return (
    <View style={{ gap: spacing(3) }}>
      <View style={{ paddingHorizontal: gutter }}>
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
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing(2), paddingHorizontal: gutter }}
      >
        {chip(ALL, kind === null, () => onKind(null), "all")}
        {kinds.map((each) => chip(KIND_LABEL[each], kind === each, () => onKind(each), each))}
      </ScrollView>

      {standIns > 0 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap, paddingHorizontal: gutter }}>
          {Array.from({ length: standIns }, (_, index) => (
            <StandInTile key={index} width={tile} art={art} />
          ))}
        </View>
      ) : shown.length === 0 ? (
        <View style={{ paddingHorizontal: gutter }}>
          <Muted>{NOTHING_HERE}</Muted>
        </View>
      ) : (
        <View
          style={{ flexDirection: "row", flexWrap: "wrap", gap, paddingHorizontal: gutter }}
          onLayout={(event) => onGridAt(event.nativeEvent.layout.y, event.nativeEvent.layout.height)}
        >
          {shown.slice(0, limit).map((item, index) => (
            <NearFilms key={item.slug} films={films} first={firstOnScreen && index < 4} style={{ width: tile }}>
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
                {showsNew(item, featured, seen) ? (
                  /* Small and quiet: only on what you have not opened. */
                  <View
                    style={{
                      position: "absolute",
                      left: spacing(2),
                      top: spacing(2),
                      borderRadius: 999,
                      backgroundColor: colors.scrim,
                      paddingHorizontal: spacing(1.5),
                      paddingVertical: 1,
                    }}
                  >
                    <Text style={{ color: colors.accent, fontSize: 9, fontWeight: "800", letterSpacing: 0.6 }}>
                      {NEW_TAG}
                    </Text>
                  </View>
                ) : null}
                <View style={{ position: "absolute", right: spacing(2), top: spacing(2) }}>
                  <Heart on={item.wished} onPress={() => onWish(item)} />
                </View>
              </View>
              <View style={{ padding: spacing(3), gap: 2 }}>
                <Text numberOfLines={1} style={TILE_NAME}>
                  {item.name}
                </Text>
                <Text numberOfLines={1} style={TILE_KIND}>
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
