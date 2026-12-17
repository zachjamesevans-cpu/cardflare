import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useCallback, useEffect, useRef, useState } from "react";
import { Text, useWindowDimensions, View } from "react-native";

import type { StackParams } from "../App";

import {
  dressShowcaseKind,
  dressWholeShowcase,
  getCustomize,
  moveShowcase,
  removeFromShowcase,
  setCustomizeEquip,
  setShowcaseNote,
  shopBuy,
  type ShowcaseCard,
} from "./api";
import { buyWithMoney } from "./cosmetic-iap";
import { CosmeticCard } from "./cosmetic-card";
import { WornBackground } from "./cosmetic-paint";
import { PROFILE_INSET } from "./profile-tabs";
import { DressSheet, type DressOptions } from "./showcase-dress-sheet";
import {
  clearShowcaseFailed,
  forgetShowcaseCard,
  showcaseTileKey,
  useShowcasePending,
  withSettled,
} from "./showcase-pick";
import { useTourTarget } from "./tour";
import {
  DRESS_ROWS,
  SHOWCASE_WORDS,
  dressRowOptions,
  tapped,
  wornOnCard,
  type CardDress,
  type CardDressKind,
  type DressRow,
} from "./showcase-dress";
import { ShowcaseZoom, type ZoomedCard } from "./showcase-zoom";
import { colors, radius, spacing } from "./theme";
import { Button, Muted, Tap } from "./ui";

/**
 * The Showcase tab, on the phone: the cards a player is proudest of,
 * three across, each large and wearing its own border, holo and
 * animation. The website's showcase-shelf.tsx and showcase-dress.tsx,
 * same grid, same words (showcase-dress.ts), same order.
 *
 * The founder (2026-12-02): "making 'showcase' the first tab ... people
 * being able to post the cards they're most proud of will create a lot
 * of flare to their profiles", and "an easy way to apply the card
 * borders and holos and stuff. should be very intuitive."
 *
 * Somebody else's: a tap opens the card full size (ShowcaseZoom). Your
 * own: a tap opens the Dress view (showcase-dress-sheet.tsx), where a
 * tap wears a thing at once, with a light tap of haptics, and saves
 * behind it. Nothing to confirm; a refused write puts the card back.
 */

/** The legacy defaults every card has always worn under the catalogue. */
export interface ShelfLegacy {
  frame: string | null;
  holo: string | null;
  effect: string | null;
}

type Equips = Partial<Record<string, string | null>> | null | undefined;

/** The gap between cards, and the panel's padding when it is painted. */
const GAP = spacing(3);
const PAD = spacing(3);

/** A grid card's width: three across inside the profile's inset. */
function useTileWidth(): number {
  const { width } = useWindowDimensions();
  return Math.floor((width - 2 * PROFILE_INSET - 2 * PAD - 2 * GAP) / 3);
}

/** One card, dressed: its own picks over the profile's. */
export function ShowcaseFace({
  card,
  worn,
  legacy,
  width,
}: {
  card: Pick<ShowcaseCard, "imageUrl" | "frame" | "holo">;
  worn: Record<CardDressKind, string | null>;
  legacy: ShelfLegacy;
  width: number;
}) {
  return (
    <CosmeticCard
      imageUrl={card.imageUrl}
      width={width}
      frame={null}
      holo={null}
      effect={null}
      border={worn.border}
      pattern={worn.pattern}
      animation={worn.animation}
    />
  );
}

/** The panel the grid sits in, on the worn background when there is one. */
function ShowcasePanel({
  background,
  children,
}: {
  background: string | null;
  children: React.ReactNode;
}) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  return (
    <View
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setBox({ w: width, h: height });
      }}
      style={{ borderRadius: radius.control, padding: PAD, overflow: "hidden" }}
    >
      <WornBackground
        background={background}
        width={box.w}
        height={box.h}
        radius={radius.control}
      />
      {children}
    </View>
  );
}

/** A grid of cells, three to a row, the website's grid-cols-3. */
function Grid({ children }: { children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: GAP, rowGap: GAP }}>
      {children}
    </View>
  );
}

function Name({ children }: { children: string }) {
  return (
    <Text numberOfLines={1} style={{ color: colors.textSecondary, fontSize: 12 }}>
      {children}
    </Text>
  );
}

/** Somebody else's showcase: a tap opens the card full size. */
export function TheirShowcase({
  cards,
  equips,
  legacy,
}: {
  cards: (Pick<ShowcaseCard, "id" | "name" | "number" | "imageUrl" | "frame" | "holo"> & {
    note?: string | null;
    dress?: CardDress;
  })[];
  equips: Equips;
  legacy: ShelfLegacy;
}) {
  const tile = useTileWidth();
  const [zoomed, setZoomed] = useState<ZoomedCard | null>(null);

  if (cards.length === 0) return <Muted>{SHOWCASE_WORDS.emptyTheirs}</Muted>;

  const shelf = zoomShelf(cards);

  return (
    <>
      <ShowcasePanel background={equips?.background ?? null}>
        <Grid>
          {cards.map((entry, index) => (
            <View key={entry.id} style={{ width: tile, gap: spacing(1) }}>
              <Tap
                onPress={() => setZoomed(shelf[index] ?? null)}
                accessibilityLabel={`View ${entry.name}`}
              >
                <ShowcaseFace
                  card={entry}
                  worn={wornOnCard(entry.dress)}
                  legacy={legacy}
                  width={tile}
                />
              </Tap>
              <Name>{entry.name}</Name>
            </View>
          ))}
        </Grid>
      </ShowcasePanel>
      <ShowcaseZoom card={zoomed} cards={shelf} onClose={() => setZoomed(null)} />
    </>
  );
}

/** The shelf the zoom pages along, each card in its own dressing. */
function zoomShelf(
  cards: readonly (Pick<ShowcaseCard, "id" | "name" | "number" | "imageUrl"> & {
    note?: string | null;
    dress?: CardDress;
  })[],
): ZoomedCard[] {
  return cards.map((entry) => {
    const worn = wornOnCard(entry.dress);
    return {
      id: entry.id,
      name: entry.name,
      number: entry.number,
      imageUrl: entry.imageUrl,
      frame: null,
      holo: null,
      effect: null,
      border: worn.border,
      pattern: worn.pattern,
      animation: worn.animation,
      note: entry.note ?? null,
    };
  });
}

const EMPTY_OPTIONS: DressOptions = {
  border: [],
  pattern: [],
  animation: [],
  background: [],
};

/** A light tap under the thumb: the Dress view's one haptic. */
const tick = () => {
  void Haptics.selectionAsync().catch(() => {});
};

/** Your own showcase: the grid, the "+", and the Dress view. */
export function OwnShowcase({
  cards: given,
  equips: givenEquips,
  legacy,
  limit,
  playerId,
  onChanged,
  onShop,
}: {
  cards: ShowcaseCard[];
  equips: Equips;
  /** Whose: a money purchase carries it to Apple (appAccountToken). */
  playerId: string;
  legacy: ShelfLegacy;
  limit: number;
  /** A write landed: read the profile again, quietly. */
  onChanged: () => void;
  /** The shop, for a row with nothing owned yet; absent while it is shut. */
  onShop?: () => void;
}) {
  const tile = useTileWidth();

  /* What is on screen: the server's, with every tap laid over it. A
     fresh read (the profile handing new cards down) replaces it. */
  const [cards, setCards] = useState(given);
  const [equips, setEquips] = useState<Partial<Record<string, string | null>>>(
    givenEquips ?? {},
  );
  useEffect(() => setCards(given), [given]);
  useEffect(() => setEquips(givenEquips ?? {}), [givenEquips]);

  const [openId, setOpenId] = useState<string | null>(null);
  /* A tap opens the card as everyone sees it (ShowcaseZoom), tilting
     and all; its Edit opens the Dress view. The founder (2026-12-11):
     "the 'tap a card to dress it' can go. it's all quite self
     explanatory." */
  const [viewingId, setViewingId] = useState<string | null>(null);
  /* Add a card: the Search screen, whose card view puts the art on show
     up (add-to-showcase.tsx) and comes straight back with it drawn. */
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const startAdding = () => {
    clearShowcaseFailed();
    navigation.navigate("ShowcaseSearch");
  };
  const tourShowcase = useTourTarget("profile", "showcase");

  /* Cards put up from the Card screen ahead of the server
     (showcase-pick.ts): drawn at once, after the rest. One whose write
     has landed is an ordinary card, dressed and moved like any; one
     still saving is drawn but not opened, since it has no id yet. */
  const pending = useShowcasePending();
  const merged = (now: readonly ShowcaseCard[]) => withSettled(now, pending.adds);
  const live = merged(cards);
  const saving = pending.adds.filter(
    (add) => add.saving && !live.some((card) => card.id === add.card.id),
  );
  const shown = [...live, ...saving.map((add) => add.card)];
  const savingKeys = new Set(saving.map((add) => add.key));
  /* An older server did not name the new row: read the profile again. */
  const reread = pending.reread;
  const onChangedRef = useRef(onChanged);
  useEffect(() => {
    onChangedRef.current = onChanged;
  }, [onChanged]);
  const rereadSeen = useRef(reread);
  useEffect(() => {
    if (reread === rereadSeen.current) return;
    rereadSeen.current = reread;
    onChangedRef.current();
  }, [reread]);
  const [failed, setFailed] = useState<string | null>(null);
  const [options, setOptions] = useState<DressOptions>(EMPTY_OPTIONS);
  const [balance, setBalance] = useState(0);
  const shopOpen = Boolean(onShop);

  /* Row by row: what the shop sells now that you do not own (locked,
     priced), then what you own. Read when the Dress view may need it,
     and again after a buy. The shop's shelf only while it is open. */
  const loadOptions = useCallback(() => {
    void getCustomize()
      .then((result) => {
        const next = { ...EMPTY_OPTIONS };
        for (const row of DRESS_ROWS) {
          next[row] = dressRowOptions(
            (result.sections.find((section) => section.kind === row)?.items ?? []).map(
              ({ slug, name, owned, shop }) => ({
                slug,
                name,
                owned,
                shop: shopOpen ? (shop ?? null) : null,
              }),
            ),
          );
        }
        setOptions(next);
        setBalance(result.balance ?? 0);
      })
      .catch(() => {});
  }, [shopOpen]);
  useEffect(() => loadOptions(), [loadOptions]);

  const open = live.find((card) => card.id === openId) ?? null;
  const viewShelf = zoomShelf(live);
  const viewing = viewShelf.find((card) => card.id === viewingId) ?? null;
  const index = open ? live.indexOf(open) : -1;

  /* Writes still out. The profile is read again once they are all in,
     not after each: a read answering the first of two quick taps put
     the second back the way it was for a moment. */
  const writing = useRef(0);

  /** Lays a change over the screen, runs the write, puts it back if refused. */
  const optimistic = (apply: () => void, undo: () => void, write: () => Promise<unknown>) => {
    setFailed(null);
    clearShowcaseFailed();
    apply();
    writing.current += 1;
    write()
      .then(
        () => {
          writing.current -= 1;
          if (writing.current === 0) onChanged();
        },
        () => {
          writing.current -= 1;
          undo();
          setFailed(SHOWCASE_WORDS.failed);
        },
      );
  };

  const pick = (row: DressRow, slug: string | null) => {
    if (!open) return;
    tick();
    if (row === "background") {
      const before = equips.background ?? null;
      const next = tapped(before, slug);
      if (next === before) return;
      optimistic(
        () => setEquips((now) => ({ ...now, background: next })),
        () => setEquips((now) => ({ ...now, background: before })),
        () => setCustomizeEquip("background", next),
      );
      return;
    }
    const kind: CardDressKind = row;
    const worn = wornOnCard(open.dress);
    const next = tapped(worn[kind], slug);
    if (next === worn[kind]) return;
    const id = open.id;
    const beforeDress = open.dress;
    optimistic(
      () =>
        setCards((now) =>
          merged(now).map((card) =>
            card.id === id ? { ...card, dress: { ...card.dress, [kind]: next } } : card,
          ),
        ),
      () =>
        setCards((now) =>
          merged(now).map((card) =>
            card.id === id ? { ...card, dress: beforeDress } : card,
          ),
        ),
      () => dressShowcaseKind(id, kind, next),
    );
  };

  /** Bought from the Dress view's buy bar: worn at once, then read again. */
  const bought = (row: DressRow, slug: string) => {
    setOptions((now) => ({
      ...now,
      [row]: now[row].map((option) =>
        option.slug === slug ? { ...option, owned: true } : option,
      ),
    }));
    pick(row, slug);
    loadOptions();
    onChanged();
  };

  /* Writes this card's look into every card's own dress; the profile's
     equips are left alone. */
  const applyAll = () => {
    if (!open) return;
    tick();
    const look = wornOnCard(open.dress);
    const beforeCards = live;
    optimistic(
      () =>
        setCards((now) => merged(now).map((card) => ({ ...card, dress: { ...look } }))),
      () => setCards(beforeCards),
      () => dressWholeShowcase(look),
    );
  };

  const move = (step: -1 | 1) => {
    if (!open || index < 0) return;
    const to = index + step;
    if (to < 0 || to >= live.length) return;
    tick();
    const before = live;
    const next = [...live];
    [next[index], next[to]] = [next[to], next[index]];
    optimistic(
      () => setCards(next),
      () => setCards(before),
      () => moveShowcase(open.id, step),
    );
  };

  const remove = () => {
    if (!open) return;
    const before = live;
    const id = open.id;
    setOpenId(null);
    optimistic(
      () => {
        forgetShowcaseCard(id);
        setCards((now) => merged(now).filter((card) => card.id !== id));
      },
      () => setCards(before),
      () => removeFromShowcase(id),
    );
  };

  const room = shown.length < limit;

  return (
    <View style={{ gap: spacing(2) }}>
      {shown.length === 0 ? (
        /* The empty showcase: one clear invitation, one tap to start. */
        <View
          style={{
            alignItems: "center",
            gap: spacing(3),
            paddingVertical: spacing(8),
            paddingHorizontal: spacing(4),
            borderRadius: radius.control,
            borderWidth: 1,
            borderStyle: "dashed",
            borderColor: colors.borderStrong,
          }}
        >
          <Text
            style={{
              color: colors.textPrimary,
              fontSize: 16,
              fontWeight: "700",
              textAlign: "center",
            }}
          >
            {SHOWCASE_WORDS.emptyOwnTitle}
          </Text>
          <Text
            style={{ color: colors.textSecondary, fontSize: 14, textAlign: "center" }}
          >
            {SHOWCASE_WORDS.emptyOwnBody}
          </Text>
          <Button label={SHOWCASE_WORDS.emptyOwnButton} onPress={startAdding} />
        </View>
      ) : shown.length > 0 ? (
        <>
          {/* The profile tour's last stop: "Tap a showcase card, then Edit to dress it." */}
          <View ref={tourShowcase} collapsable={false}>
            <ShowcasePanel background={equips.background ?? null}>
              <Grid>
                {shown.map((card) => (
                  <View
                    key={showcaseTileKey(card.id)}
                    style={{
                      width: tile,
                      gap: spacing(1),
                      /* Still saving: drawn, a touch faded, not opened yet. */
                      opacity: savingKeys.has(card.id) ? 0.7 : 1,
                    }}
                  >
                    <Tap
                      onPress={() => {
                        if (savingKeys.has(card.id)) return;
                        setFailed(null);
                        clearShowcaseFailed();
                        loadOptions();
                        setViewingId(card.id);
                      }}
                      accessibilityLabel={`View ${card.name}`}
                      accessibilityState={{ busy: savingKeys.has(card.id) }}
                    >
                      <ShowcaseFace
                        card={card}
                        worn={wornOnCard(card.dress)}
                        legacy={legacy}
                        width={tile}
                      />
                    </Tap>
                    <Name>{card.name}</Name>
                  </View>
                ))}
                {/* The way in, at the end of the grid: a "+" the size of
                    a card. Gone when the showcase is full. */}
                {room ? (
                  <Tap
                    onPress={startAdding}
                    accessibilityLabel={SHOWCASE_WORDS.addCard}
                    style={{
                      width: tile,
                      height: Math.round((tile * 84) / 60),
                      borderRadius: 6,
                      borderWidth: 1,
                      borderStyle: "dashed",
                      borderColor: colors.borderStrong,
                      alignItems: "center",
                      justifyContent: "center",
                      gap: spacing(1),
                    }}
                  >
                    <Ionicons name="add" size={26} color={colors.textSecondary} />
                    <Text style={{ color: colors.textSecondary, fontSize: 11, fontWeight: "600" }}>
                      Add
                    </Text>
                  </Tap>
                ) : null}
              </Grid>
            </ShowcasePanel>
          </View>
          {room ? null : (
            <Text style={{ color: colors.textMuted, fontSize: 12 }}>
              {SHOWCASE_WORDS.full}
            </Text>
          )}
        </>
      ) : null}

      {(failed ?? pending.failed) && !open ? (
        <Text style={{ color: colors.danger, fontSize: 13 }}>
          {failed ?? pending.failed}
        </Text>
      ) : null}


      <ShowcaseZoom
        card={viewing}
        cards={viewShelf}
        onClose={() => setViewingId(null)}
        onEdit={(card) => {
          setViewingId(null);
          /* After the viewer has gone: iOS will not present one modal
             while another is still dismissing. */
          const id = card.id;
          if (id) setTimeout(() => setOpenId(id), 320);
        }}
      />

      <DressSheet
        card={open}
        worn={open ? wornOnCard(open.dress) : null}
        background={equips.background ?? null}
        options={options}
        balance={balance}
        legacy={legacy}
        failed={failed}
        first={index === 0}
        last={index === live.length - 1}
        onPick={pick}
        onBuyEmbers={(slug) => shopBuy(slug).then((result) => result.outcome)}
        onBuyMoney={(slug, money, onPaid) =>
          buyWithMoney(playerId, { slug }, money, onPaid)
        }
        onBought={bought}
        onApplyAll={applyAll}
        onMove={move}
        onRemove={remove}
        onNote={(note) =>
          open
            ? setShowcaseNote(open.id, note).then(
                () => {
                  onChanged();
                  return true;
                },
                () => false,
              )
            : Promise.resolve(false)
        }
        onShop={onShop}
        onClose={() => setOpenId(null)}
      />
    </View>
  );
}
