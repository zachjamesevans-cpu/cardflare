import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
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

import { SheetBackdrop } from "./action-menu";
import {
  getFollowing,
  searchPlayersByName,
  type FollowedPlayer,
  type GiftOutcome,
  type ShopBundle,
  type ShopBuyOutcome,
  type ShopItem,
} from "./api";
import { PlayerAvatar } from "./player-avatar";
import { ProMark } from "./pro-mark";
import { ItemArt, LookPreview, RARITY_COLOR, type Look, type ShopOwner } from "./shop-art";
import {
  CANNOT_GIFT,
  GET_EMBERS,
  GIFT,
  GIFT_NOTE,
  GIFT_TO,
  IN_THIS_SET,
  KIND_SINGULAR,
  NOT_ENOUGH,
  NOT_FOR_SALE,
  OWNED,
  PREVIEW_NOTE,
  RARITY_LABEL,
  SEND_GIFT,
  TAKE_OFF,
  THEY_OWN_IT,
  TRY_AGAIN,
  TRY_IT_ON,
  WEAR,
  WEAR_SET,
  WEARING,
  boughtLine,
  buyLabel,
  bundleSize,
  giftSentLine,
  lockedLine,
  savingLabel,
} from "./shop-rules";
import { SwipeToClose } from "./sheet-swipe";
import { colors, radius, spacing } from "./theme";
import { Button, ErrorLine, Input, Muted, SheetClose, Tap } from "./ui";

/**
 * The shop's two sheets (2026-12-03): one cosmetic, and one bundle.
 * Both open on "Try it on" - you, wearing your look with this swapped
 * in, a preview that changes nothing until Wear. The website's /shop
 * dialogs say the same words in the same order.
 */

/** Somebody a gift can go to: from Following or a name search. */
export type GiftPerson = Omit<FollowedPlayer, "partners">;

export interface ShopSheetActions {
  buy: (item: ShopItem) => Promise<ShopBuyOutcome>;
  buyBundle: (bundle: ShopBundle) => Promise<ShopBuyOutcome>;
  wear: (item: ShopItem, on: boolean) => Promise<boolean>;
  wearBundle: (bundle: ShopBundle) => Promise<boolean>;
  wish: (item: ShopItem, on: boolean) => void;
  gift: (item: ShopItem, to: GiftPerson, note: string | null) => Promise<GiftOutcome>;
  /** The Embers tab, for "Not enough Embers". */
  toEmbers: () => void;
  /** The Pro screen, for an account whose tier may not wear cosmetics. */
  toPro: () => void;
}

/** The sheet's frame: the app's bottom sheet, fade not slide. */
function Sheet({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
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
              paddingTop: spacing(2),
              paddingBottom: spacing(4) + insets.bottom,
              maxHeight: "92%",
            }}
          >
            <View
              style={{
                alignSelf: "center",
                width: 36,
                height: 5,
                borderRadius: 3,
                backgroundColor: colors.borderStrong,
                marginBottom: spacing(2),
              }}
            />
            <ScrollView
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              contentContainerStyle={{ paddingHorizontal: spacing(4), gap: spacing(3) }}
            >
              {children}
            </ScrollView>
          </SwipeToClose>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** "Rare · Ring" under a name, the rarity in its colour. */
export function RarityLine({ rarity, kind }: { rarity: ShopItem["rarity"]; kind: ShopItem["kind"] }) {
  return (
    <Text style={{ fontSize: 13, fontWeight: "600", color: colors.textMuted }}>
      <Text style={{ color: RARITY_COLOR[rarity] }}>{RARITY_LABEL[rarity]}</Text>
      {` · ${KIND_SINGULAR[kind]}`}
    </Text>
  );
}

/** Flame and number: what something costs. */
export function Price({ price, size = 15, muted = false }: { price: number; size?: number; muted?: boolean }) {
  const tint = muted ? colors.textMuted : colors.accent;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
      <Ionicons name="flame" size={size - 2} color={tint} />
      <Text
        style={{ color: tint, fontSize: size, fontWeight: "800", fontVariant: ["tabular-nums"] }}
      >
        {price.toLocaleString("en-US")}
      </Text>
    </View>
  );
}

/** The heart: the wishlist. */
export function Heart({ on, onPress, size = 20 }: { on: boolean; onPress: () => void; size?: number }) {
  return (
    <Tap
      onPress={onPress}
      hitSlop={10}
      accessibilityLabel={on ? "Remove from wishlist" : "Add to wishlist"}
      accessibilityState={{ selected: on }}
    >
      <Ionicons name={on ? "heart" : "heart-outline"} size={size} color={on ? colors.rose : colors.textSecondary} />
    </Tap>
  );
}

/* The server's "not-allowed" for an account whose tier may not wear
   cosmetics: the profile's own words for the same refusal. */
const NOT_PRO = "Wearing cosmetics is a cardflare Pro feature.";

/** The door to Pro, under that line. */
function ProDoor({ onPress }: { onPress: () => void }) {
  return (
    <Tap
      onPress={onPress}
      accessibilityLabel="Get cardflare Pro"
      style={{ flexDirection: "row", alignItems: "center", gap: spacing(1) }}
    >
      <Text style={{ color: colors.accent, fontSize: 15, fontWeight: "700" }}>
        <ProMark size={11} /> to wear
      </Text>
      <Ionicons name="chevron-forward" size={14} color={colors.accent} />
    </Tap>
  );
}

/** What a refusal says, in the shop's words. */
function refusal(outcome: ShopBuyOutcome, item: { requiresEarned?: number | null }): string | null {
  switch (outcome) {
    case "bought":
    case "owned":
      return null;
    case "too-expensive":
      return NOT_ENOUGH;
    case "locked":
      return lockedLine(item.requiresEarned ?? 0);
    case "not-for-sale":
      return NOT_FOR_SALE;
    case "not-allowed":
      return NOT_PRO;
    default:
      return TRY_AGAIN;
  }
}

/** One cosmetic: try it on, buy it, wear it, wish for it, gift it. */
export function ItemSheet({
  item,
  owner,
  look,
  actions,
  onClose,
}: {
  item: ShopItem;
  owner: ShopOwner;
  look: Look;
  actions: ShopSheetActions;
  onClose: () => void;
}) {
  const { width } = useWindowDimensions();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [poor, setPoor] = useState(false);
  const [notPro, setNotPro] = useState(false);
  const [justBought, setJustBought] = useState(false);
  const [gifting, setGifting] = useState(false);
  const worn = look[item.kind] === item.slug;

  const buy = async () => {
    setBusy(true);
    setMessage(null);
    const outcome = await actions.buy(item).catch(() => "failed" as const);
    setBusy(false);
    if (outcome === "bought") {
      setJustBought(true);
      setMessage(boughtLine(item.name));
      return;
    }
    setPoor(outcome === "too-expensive");
    setNotPro(outcome === "not-allowed");
    setMessage(refusal(outcome, item));
  };

  const wear = async (on: boolean) => {
    setBusy(true);
    const ok = await actions.wear(item, on).catch(() => false);
    setBusy(false);
    if (!ok) setMessage(TRY_AGAIN);
    else setMessage(null);
  };

  if (gifting) {
    return (
      <Sheet onClose={onClose}>
        <GiftPicker item={item} actions={actions} onBack={() => setGifting(false)} onDone={onClose} />
      </Sheet>
    );
  }

  return (
    <Sheet onClose={onClose}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={{ color: colors.textMuted, fontSize: 12, fontWeight: "700", letterSpacing: 1 }}>
          {TRY_IT_ON.toUpperCase()}
        </Text>
        <SheetClose onPress={onClose} />
      </View>
      <LookPreview owner={owner} look={{ ...look, [item.kind]: item.slug }} width={width - spacing(8)} />
      <Muted>{PREVIEW_NOTE}</Muted>

      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: spacing(3) }}>
        <View style={{ flex: 1, gap: spacing(1) }}>
          <Text style={{ color: colors.textPrimary, fontSize: 24, fontWeight: "800" }}>{item.name}</Text>
          <RarityLine rarity={item.rarity} kind={item.kind} />
        </View>
        <Heart on={item.wished} onPress={() => actions.wish(item, !item.wished)} size={26} />
      </View>
      {item.description ? (
        <Text style={{ color: colors.textSecondary, fontSize: 15, lineHeight: 21 }}>{item.description}</Text>
      ) : null}

      {!item.owned ? <Price price={item.price} size={20} /> : (
        <Text style={{ color: worn ? colors.accent : colors.textSecondary, fontSize: 15, fontWeight: "700" }}>
          {worn ? WEARING : OWNED}
        </Text>
      )}

      {message ? (
        <Text
          style={{
            color: justBought ? colors.success : colors.warning,
            fontSize: 15,
            fontWeight: "600",
          }}
        >
          {message}
        </Text>
      ) : null}

      <View style={{ gap: spacing(2) }}>
        {!item.owned ? (
          <Button label={buyLabel(item.price)} onPress={() => void buy()} busy={busy} />
        ) : worn ? (
          <Button label={TAKE_OFF} variant="secondary" onPress={() => void wear(false)} busy={busy} />
        ) : (
          <Button label={WEAR} onPress={() => void wear(true)} busy={busy} />
        )}
        {poor ? <Button label={GET_EMBERS} variant="secondary" onPress={actions.toEmbers} /> : null}
        {notPro ? <ProDoor onPress={actions.toPro} /> : null}
        <Button label={GIFT} variant="secondary" onPress={() => setGifting(true)} />
      </View>
    </Sheet>
  );
}

/** A bundle: every piece on you at once, the price for what is left. */
export function BundleSheet({
  bundle,
  pieces,
  owner,
  look,
  actions,
  onClose,
}: {
  bundle: ShopBundle;
  pieces: ShopItem[];
  owner: ShopOwner;
  look: Look;
  actions: ShopSheetActions;
  onClose: () => void;
}) {
  const { width } = useWindowDimensions();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [good, setGood] = useState(false);
  const [poor, setPoor] = useState(false);
  const [notPro, setNotPro] = useState(false);
  const saving = savingLabel(bundle.price, bundle.fullPrice);
  const swapped: Look = { ...look };
  for (const piece of pieces) swapped[piece.kind] = piece.slug;
  const allWorn = pieces.length > 0 && pieces.every((piece) => look[piece.kind] === piece.slug);

  const buy = async () => {
    setBusy(true);
    setMessage(null);
    const outcome = await actions.buyBundle(bundle).catch(() => "failed" as const);
    setBusy(false);
    setGood(outcome === "bought");
    setPoor(outcome === "too-expensive");
    setNotPro(outcome === "not-allowed");
    setMessage(outcome === "bought" ? boughtLine(bundle.name) : refusal(outcome, {}));
  };

  const wearSet = async () => {
    setBusy(true);
    const ok = await actions.wearBundle(bundle).catch(() => false);
    setBusy(false);
    setGood(ok);
    setMessage(ok ? null : TRY_AGAIN);
  };

  const tile = Math.floor((width - spacing(8) - spacing(2) * 3) / 4);

  return (
    <Sheet onClose={onClose}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={{ color: colors.textMuted, fontSize: 12, fontWeight: "700", letterSpacing: 1 }}>
          {TRY_IT_ON.toUpperCase()}
        </Text>
        <SheetClose onPress={onClose} />
      </View>
      <LookPreview owner={owner} look={swapped} width={width - spacing(8)} />
      <Muted>{PREVIEW_NOTE}</Muted>

      <View style={{ gap: spacing(1) }}>
        <Text style={{ color: colors.textPrimary, fontSize: 24, fontWeight: "800" }}>
          {`${bundleSize(bundle.items.length)} ${bundle.name}`}
        </Text>
        <Text style={{ color: colors.textSecondary, fontSize: 15 }}>{bundle.tagline}</Text>
      </View>

      <Text style={{ color: colors.textMuted, fontSize: 12, fontWeight: "700", letterSpacing: 1 }}>
        {IN_THIS_SET.toUpperCase()}
      </Text>
      <View style={{ flexDirection: "row", gap: spacing(2) }}>
        {pieces.map((piece) => (
          <View key={piece.slug} style={{ width: tile, gap: spacing(1) }}>
            <View
              style={{
                width: tile,
                height: tile,
                borderRadius: radius.control,
                borderWidth: 1,
                borderColor: RARITY_COLOR[piece.rarity],
                backgroundColor: colors.elevated,
                overflow: "hidden",
              }}
            >
              <ItemArt owner={owner} kind={piece.kind} slug={piece.slug} width={tile - 2} height={tile - 2} />
              {piece.owned ? (
                <View
                  style={{
                    position: "absolute",
                    right: 3,
                    top: 3,
                    borderRadius: 999,
                    backgroundColor: colors.accent,
                    padding: 2,
                  }}
                >
                  <Ionicons name="checkmark" size={10} color={colors.accentContrast} />
                </View>
              ) : null}
            </View>
            <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 12, fontWeight: "700" }}>
              {piece.name}
            </Text>
            <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 11 }}>
              {KIND_SINGULAR[piece.kind]}
            </Text>
          </View>
        ))}
      </View>

      {!bundle.owned ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
          <Price price={bundle.price} size={20} />
          {saving ? (
            <>
              <Text
                style={{
                  color: colors.textMuted,
                  fontSize: 14,
                  textDecorationLine: "line-through",
                }}
              >
                {bundle.fullPrice.toLocaleString("en-US")}
              </Text>
              <Text style={{ color: colors.success, fontSize: 14, fontWeight: "800" }}>{saving}</Text>
            </>
          ) : null}
        </View>
      ) : null}

      {message ? (
        <Text style={{ color: good ? colors.success : colors.warning, fontSize: 15, fontWeight: "600" }}>
          {message}
        </Text>
      ) : null}

      <View style={{ gap: spacing(2) }}>
        {!bundle.owned ? (
          <Button label={buyLabel(bundle.price)} onPress={() => void buy()} busy={busy} />
        ) : allWorn ? (
          <Text style={{ color: colors.accent, fontSize: 15, fontWeight: "700" }}>{WEARING}</Text>
        ) : (
          <Button label={WEAR_SET} onPress={() => void wearSet()} busy={busy} />
        )}
        {poor ? <Button label={GET_EMBERS} variant="secondary" onPress={actions.toEmbers} /> : null}
        {notPro ? <ProDoor onPress={actions.toPro} /> : null}
      </View>
    </Sheet>
  );
}

/**
 * Who a gift is for: the people you follow first, anyone by name once
 * two letters are typed - the share sheet's picker, in a list.
 */
function GiftPicker({
  item,
  actions,
  onBack,
  onDone,
}: {
  item: ShopItem;
  actions: ShopSheetActions;
  onBack: () => void;
  onDone: () => void;
}) {
  const [following, setFollowing] = useState<GiftPerson[] | null>(null);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<GiftPerson[] | null>(null);
  const [picked, setPicked] = useState<GiftPerson | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getFollowing()
      .then((answer) => alive && setFollowing(answer.following))
      .catch(() => alive && setFollowing([]));
    return () => {
      alive = false;
    };
  }, []);

  const term = query.trim();
  useEffect(() => {
    if (term.length < 2) {
      setFound(null);
      return;
    }
    let alive = true;
    const timer = setTimeout(() => {
      searchPlayersByName(term)
        .then((answer) => alive && setFound(answer.players))
        .catch(() => alive && setFound([]));
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [term]);

  const lower = term.toLowerCase();
  const mine = (following ?? []).filter((person) =>
    term ? person.displayName.toLowerCase().includes(lower) : true,
  );
  const known = new Set(mine.map((person) => person.playerId));
  const people = [...mine, ...(found ?? []).filter((person) => !known.has(person.playerId))].slice(0, 30);

  const send = async () => {
    if (!picked) return;
    setBusy(true);
    setError(null);
    const outcome = await actions.gift(item, picked, note.trim() || null).catch(() => "failed" as const);
    setBusy(false);
    switch (outcome) {
      case "sent":
        setSent(giftSentLine(picked.displayName, item.name));
        setTimeout(onDone, 1200);
        return;
      case "they-own-it":
        setError(THEY_OWN_IT);
        return;
      case "too-expensive":
        setError(NOT_ENOUGH);
        return;
      case "not-allowed":
        setError(CANNOT_GIFT);
        return;
      case "not-for-sale":
        setError(NOT_FOR_SALE);
        return;
      default:
        setError(TRY_AGAIN);
    }
  };

  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
        <Tap onPress={onBack} hitSlop={10} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={22} color={colors.textSecondary} />
        </Tap>
        <Text style={{ flex: 1, color: colors.textPrimary, fontSize: 18, fontWeight: "800" }}>
          {`${GIFT} ${item.name}`}
        </Text>
        <Price price={item.price} />
      </View>
      <Text style={{ color: colors.textSecondary, fontSize: 15, fontWeight: "600" }}>{GIFT_TO}</Text>
      <View style={{ justifyContent: "center" }}>
        <Ionicons
          name="search"
          size={16}
          color={colors.textMuted}
          style={{ position: "absolute", left: spacing(3), zIndex: 1 }}
        />
        <Input
          value={query}
          onChangeText={setQuery}
          placeholder="Search"
          accessibilityLabel="Search people"
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          style={{ paddingLeft: spacing(9), borderRadius: 999 }}
        />
      </View>
      {picked ? (
        <View style={{ gap: spacing(2) }}>
          <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "700" }}>
            {picked.displayName}
          </Text>
          <Input
            value={note}
            onChangeText={setNote}
            placeholder={GIFT_NOTE}
            accessibilityLabel={GIFT_NOTE}
            maxLength={140}
          />
          <ErrorLine message={error} />
          {sent ? (
            <Text style={{ color: colors.success, fontSize: 15, fontWeight: "700" }}>{sent}</Text>
          ) : (
            <Button label={SEND_GIFT} onPress={() => void send()} busy={busy} />
          )}
        </View>
      ) : null}
      {following === null ? (
        <ActivityIndicator color={colors.accent} />
      ) : people.length === 0 ? (
        <Muted>{term ? "No one by that name." : "Follow people to send them gifts."}</Muted>
      ) : (
        <View>
          {people.map((person) => {
            const on = picked?.playerId === person.playerId;
            return (
              <Tap
                key={person.playerId}
                onPress={() => setPicked(on ? null : person)}
                accessibilityLabel={person.displayName}
                accessibilityState={{ selected: on }}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: spacing(3),
                  paddingVertical: spacing(2),
                  paddingHorizontal: spacing(2),
                  borderRadius: radius.control,
                  backgroundColor: on ? colors.accentTint : "transparent",
                }}
              >
                <PlayerAvatar
                  displayName={person.displayName}
                  seed={person.playerId}
                  avatarUrl={person.avatarUrl}
                  frame={person.frame}
                  ring={person.ring ?? null}
                  aura={person.aura ?? null}
                  size={36}
                />
                <Text style={{ flex: 1, color: colors.textPrimary, fontSize: 15, fontWeight: "600" }}>
                  {person.displayName}
                </Text>
                <Ionicons
                  name={on ? "checkmark-circle" : "ellipse-outline"}
                  size={22}
                  color={on ? colors.accent : colors.textMuted}
                />
              </Tap>
            );
          })}
        </View>
      )}
    </>
  );
}
