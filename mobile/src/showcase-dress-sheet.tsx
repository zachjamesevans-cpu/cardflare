import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SHOWCASE_NOTE_MAX, type ShopBuyOutcome, type ShowcaseCard } from "./api";
import type { MoneyOutcome } from "./cosmetic-iap";
import { CosmeticCard } from "./cosmetic-card";
import { WornBackground } from "./cosmetic-paint";
import { DRESS_ROWS, SHOWCASE_WORDS, type CardDressKind, type DressRow } from "./showcase-dress";
import { BuyButtons, moneyLine, refusal, type BuyBusy } from "./shop-sheets";
import { CosmeticZoom } from "./cosmetic-zoom";
import { boughtLine, TRY_AGAIN, ZOOM_CARD, type PricePoint } from "./shop-rules";
import { colors, radius, spacing } from "./theme";
import { Button, Input, Tap } from "./ui";

/**
 * The Dress view: one of your showcase cards, big, wearing every tap as
 * it lands, and under it one row per thing it can wear - Border, Holo,
 * Animation - then the Background behind the whole showcase. Each
 * option is drawn as this very card wearing it. None first, then what
 * the shop sells now that you do not own yet - drawn the same, with a
 * lock and its price - then what you own. A tap on a locked one tries
 * it on the big card (nothing saved) with a buy bar under it, the
 * shop's own BuyButtons; bought, it is worn and the lock comes off.
 *
 * A tap wears it and saves; a tap on the one already worn takes it off.
 * No Save and no Done step for any of it - the founder: "very
 * intuitive". The website's DressView (components/players/
 * showcase-dress.tsx) is the same rows, words and order.
 */

export interface DressOption {
  slug: string;
  name: string;
  owned: boolean;
  /** Its shop price while it is on the shelf, else null. */
  shop: { price: number; money: PricePoint | null } | null;
}

export type DressOptions = Record<DressRow, DressOption[]>;

const SWATCH = 58;
const SWATCH_H = Math.round((SWATCH * 84) / 60);

export function DressSheet({
  card,
  worn,
  background,
  options,
  balance,
  legacy,
  failed,
  first,
  last,
  onPick,
  onBuyEmbers,
  onBuyMoney,
  onBought,
  onApplyAll,
  onMove,
  onRemove,
  onNote,
  onShop,
  onClose,
}: {
  /** Null when closed. */
  card: ShowcaseCard | null;
  worn: Record<CardDressKind, string | null> | null;
  background: string | null;
  options: DressOptions;
  /** Embers to spend, so the buy bar knows when it is short. */
  balance: number;
  legacy: { frame: string | null; holo: string | null; effect: string | null };
  failed: string | null;
  first: boolean;
  last: boolean;
  onPick: (row: DressRow, slug: string | null) => void;
  onBuyEmbers: (slug: string) => Promise<ShopBuyOutcome>;
  /** `onPaid`: StoreKit took the money; the server's confirm is running. */
  onBuyMoney: (
    slug: string,
    money: PricePoint,
    onPaid?: () => void,
  ) => Promise<MoneyOutcome>;
  /** Bought: wear it and drop the lock. */
  onBought: (row: DressRow, slug: string) => void;
  onApplyAll: () => void;
  onMove: (step: -1 | 1) => void;
  onRemove: () => void;
  /** Resolves true when the note saved. */
  onNote: (note: string) => Promise<boolean>;
  onShop?: () => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [note, setNote] = useState("");
  const [noteState, setNoteState] = useState<"idle" | "busy" | "saved" | "failed">(
    "idle",
  );
  /* A locked option being tried on: shown, never saved. */
  const [preview, setPreview] = useState<{ row: DressRow; option: DressOption } | null>(
    null,
  );
  const [paying, setPaying] = useState<BuyBusy>(null);
  const [buyMessage, setBuyMessage] = useState<string | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const cardId = card?.id ?? null;
  useEffect(() => {
    setNote(card?.note ?? "");
    setNoteState("idle");
    setPreview(null);
    setBuyMessage(null);
    // A different card's view: start from its own note.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardId]);

  if (!card || !worn) return null;

  const face = (wearing: Record<CardDressKind, string | null>, width: number) => (
    <CosmeticCard
      imageUrl={card.imageUrl}
      width={width}
      frame={null}
      holo={null}
      effect={null}
      border={wearing.border}
      pattern={wearing.pattern}
      animation={wearing.animation}
    />
  );

  const current = (row: DressRow) =>
    preview?.row === row
      ? preview.option.slug
      : row === "background"
        ? background
        : worn[row];
  const shown =
    preview && preview.row !== "background"
      ? { ...worn, [preview.row]: preview.option.slug }
      : worn;
  /* Tapped, the big card opens full screen, as the shop's does. */
  const bigFace = (
    <Tap onPress={() => setZoomed(true)} accessibilityLabel={ZOOM_CARD}>
      {face(shown, 180)}
    </Tap>
  );

  const choose = (row: DressRow, option: DressOption | null) => {
    setBuyMessage(null);
    /* "Unlocking…" belongs to the option that was paid for. */
    if (paying === "unlocking") setPaying(null);
    if (option && !option.owned && option.shop) {
      setPreview((now) => (now?.option.slug === option.slug ? null : { row, option }));
      return;
    }
    setPreview(null);
    onPick(row, option?.slug ?? null);
  };

  const landed = (row: DressRow, option: DressOption) => {
    setPreview(null);
    setBuyMessage(boughtLine(option.name));
    onBought(row, option.slug);
  };

  const buyEmbers = async () => {
    if (!preview) return;
    const { row, option } = preview;
    setPaying("embers");
    setBuyMessage(null);
    const outcome = await onBuyEmbers(option.slug).catch(() => "failed" as const);
    setPaying(null);
    if (outcome === "bought" || outcome === "owned") landed(row, option);
    else setBuyMessage(refusal(outcome, {}) ?? TRY_AGAIN);
  };

  const buyMoney = async () => {
    if (!preview?.option.shop?.money) return;
    const { row, option } = preview;
    const money = preview.option.shop.money;
    setPaying("money");
    setBuyMessage(null);
    const outcome = await onBuyMoney(option.slug, money, () =>
      setPaying("unlocking"),
    ).catch((): MoneyOutcome => ({ kind: "failed", message: "" }));
    /* Paid but not yet confirmed: it stays "Unlocking…" (never a second
       Buy button for the same thing) until next launch settles it. */
    setPaying(outcome.kind === "unconfirmed" ? "unlocking" : null);
    if (outcome.kind === "bought") landed(row, option);
    else {
      /* An earlier purchase came through instead: if it was this one,
         it is owned now all the same. */
      if (outcome.kind === "earlier" && outcome.slugs.includes(option.slug)) landed(row, option);
      setBuyMessage(moneyLine(outcome));
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <Pressable
          onPress={onClose}
          style={{
            flex: 1,
            backgroundColor: colors.scrim,
            justifyContent: "flex-end",
            paddingTop: insets.top + spacing(4),
          }}
        >
          <Pressable
            onPress={() => {}}
            style={{
              maxHeight: "100%",
              borderTopLeftRadius: radius.card,
              borderTopRightRadius: radius.card,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.surface,
              overflow: "hidden",
            }}
          >
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{
                padding: spacing(4),
                paddingBottom: insets.bottom + spacing(4),
                gap: spacing(4),
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <Text
                  numberOfLines={1}
                  style={{
                    color: colors.textPrimary,
                    fontWeight: "700",
                    fontSize: 16,
                    flexShrink: 1,
                  }}
                >
                  {`${SHOWCASE_WORDS.dressTitle} · ${card.name}`}
                </Text>
                <Tap
                  onPress={onClose}
                  accessibilityLabel={SHOWCASE_WORDS.close}
                  hitSlop={12}
                >
                  <Ionicons name="close" size={24} color={colors.textSecondary} />
                </Tap>
              </View>

              {/* The card, big, wearing every tap as it lands - and a
                  locked background, tried on, behind it. */}
              <View style={{ alignItems: "center" }}>
                {preview?.row === "background" ? (
                  <View
                    style={{
                      padding: spacing(3),
                      borderRadius: radius.control,
                      overflow: "hidden",
                    }}
                  >
                    <View style={{ position: "absolute", top: 0, left: 0 }}>
                      <WornBackground
                        background={preview.option.slug}
                        width={180 + spacing(6)}
                        height={Math.round((180 * 84) / 60) + spacing(6)}
                        radius={radius.control}
                      />
                    </View>
                    {bigFace}
                  </View>
                ) : (
                  bigFace
                )}
              </View>
              {zoomed ? (
                <CosmeticZoom
                  onClose={() => setZoomed(false)}
                  card={(size) => face(shown, size)}
                />
              ) : null}

              {preview?.option.shop ? (
                <View
                  style={{
                    gap: spacing(2),
                    padding: spacing(3),
                    borderRadius: radius.control,
                    borderWidth: 1,
                    borderColor: colors.border,
                    backgroundColor: colors.elevated,
                  }}
                >
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: spacing(2),
                    }}
                  >
                    <Text
                      numberOfLines={1}
                      style={{
                        color: colors.textPrimary,
                        fontWeight: "700",
                        fontSize: 16,
                        flexShrink: 1,
                      }}
                    >
                      {preview.option.name}
                    </Text>
                    <Tap
                      onPress={() => {
                        setPreview(null);
                        setBuyMessage(null);
                      }}
                      accessibilityLabel={SHOWCASE_WORDS.cancelPreview}
                      hitSlop={10}
                    >
                      <Text style={{ color: colors.textSecondary, fontSize: 14 }}>
                        {SHOWCASE_WORDS.cancelPreview}
                      </Text>
                    </Tap>
                  </View>
                  <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                    {SHOWCASE_WORDS.previewNote}
                  </Text>
                  <BuyButtons
                    price={preview.option.shop.price}
                    money={preview.option.shop.money}
                    balance={balance}
                    busy={paying}
                    onMoney={() => void buyMoney()}
                    onEmbers={() => void buyEmbers()}
                  />
                </View>
              ) : null}

              {buyMessage ? (
                <Text
                  style={{ color: colors.textSecondary, fontSize: 13, textAlign: "center" }}
                >
                  {buyMessage}
                </Text>
              ) : null}

              {failed ? (
                <Text style={{ color: colors.danger, fontSize: 13, textAlign: "center" }}>
                  {failed}
                </Text>
              ) : null}

              {DRESS_ROWS.map((row) => {
                const offered = options[row];
                const on = current(row);
                return (
                  <View key={row} style={{ gap: spacing(2) }}>
                    <Text
                      style={{ color: colors.textPrimary, fontWeight: "700", fontSize: 14 }}
                    >
                      {SHOWCASE_WORDS.rows[row]}
                      {row === "background" ? (
                        <Text
                          style={{
                            color: colors.textMuted,
                            fontWeight: "400",
                            fontSize: 12,
                          }}
                        >
                          {`  ${SHOWCASE_WORDS.backgroundNote}`}
                        </Text>
                      ) : null}
                    </Text>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={{ gap: spacing(2) }}
                    >
                      <Swatch
                        label={SHOWCASE_WORDS.none}
                        selected={on === null}
                        onPress={() => choose(row, null)}
                      >
                        {row === "background" ? (
                          <View
                            style={{
                              width: SWATCH,
                              height: SWATCH_H,
                              borderRadius: 6,
                              borderWidth: 1,
                              borderColor: colors.border,
                              backgroundColor: colors.elevated,
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            <Ionicons name="ban-outline" size={18} color={colors.textMuted} />
                          </View>
                        ) : (
                          face({ ...worn, [row]: null }, SWATCH)
                        )}
                      </Swatch>
                      {offered.map((option) => (
                        <Swatch
                          key={option.slug}
                          label={option.name}
                          selected={on === option.slug}
                          price={option.owned ? null : (option.shop?.price ?? null)}
                          onPress={() => choose(row, option)}
                        >
                          {row === "background" ? (
                            <View
                              style={{
                                width: SWATCH,
                                height: SWATCH_H,
                                borderRadius: 6,
                                borderWidth: 1,
                                borderColor: colors.border,
                                backgroundColor: colors.canvas,
                                overflow: "hidden",
                              }}
                            >
                              <WornBackground
                                background={option.slug}
                                width={SWATCH - 2}
                                height={SWATCH_H - 2}
                                radius={5}
                              />
                            </View>
                          ) : (
                            face({ ...worn, [row]: option.slug }, SWATCH)
                          )}
                        </Swatch>
                      ))}
                    </ScrollView>
                    {offered.length === 0 ? (
                      <Tap disabled={!onShop} onPress={() => onShop?.()}>
                        <Text
                          style={{
                            color: colors.textMuted,
                            fontSize: 12,
                            textDecorationLine: onShop ? "underline" : "none",
                          }}
                        >
                          {SHOWCASE_WORDS.ownNone}
                        </Text>
                      </Tap>
                    ) : null}
                  </View>
                );
              })}

              <View
                style={{
                  gap: spacing(1),
                  borderTopWidth: 1,
                  borderTopColor: colors.border,
                  paddingTop: spacing(3),
                }}
              >
                <Button
                  label={SHOWCASE_WORDS.applyAll}
                  variant="secondary"
                  onPress={onApplyAll}
                />
                <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                  {SHOWCASE_WORDS.applyAllNote}
                </Text>
              </View>

              {/* Where it sits, and off the showcase. */}
              <View
                style={{
                  flexDirection: "row",
                  flexWrap: "wrap",
                  alignItems: "center",
                  gap: spacing(2),
                  borderTopWidth: 1,
                  borderTopColor: colors.border,
                  paddingTop: spacing(3),
                }}
              >
                <SmallButton
                  icon="arrow-back"
                  label={SHOWCASE_WORDS.moveEarlier}
                  disabled={first}
                  onPress={() => onMove(-1)}
                />
                <SmallButton
                  icon="arrow-forward"
                  label={SHOWCASE_WORDS.moveLater}
                  disabled={last}
                  onPress={() => onMove(1)}
                />
                <Tap
                  onPress={onRemove}
                  accessibilityLabel={SHOWCASE_WORDS.remove}
                  style={{
                    marginLeft: "auto",
                    flexDirection: "row",
                    alignItems: "center",
                    gap: spacing(1),
                    minHeight: 36,
                  }}
                >
                  <Ionicons name="trash-outline" size={16} color={colors.danger} />
                  <Text style={{ color: colors.danger, fontSize: 13, fontWeight: "600" }}>
                    {SHOWCASE_WORDS.remove}
                  </Text>
                </Tap>
              </View>

              {/* The note: how they got it, why it matters. */}
              <View
                style={{
                  gap: spacing(2),
                  borderTopWidth: 1,
                  borderTopColor: colors.border,
                  paddingTop: spacing(3),
                }}
              >
                <Text style={{ color: colors.textPrimary, fontWeight: "700", fontSize: 14 }}>
                  {SHOWCASE_WORDS.note}
                </Text>
                <Input
                  value={note}
                  onChangeText={(text) => {
                    setNote(text.slice(0, SHOWCASE_NOTE_MAX));
                    setNoteState("idle");
                  }}
                  placeholder={SHOWCASE_WORDS.notePlaceholder}
                  multiline
                  maxLength={SHOWCASE_NOTE_MAX}
                  style={{ minHeight: 64, textAlignVertical: "top" }}
                />
                <View style={{ alignItems: "flex-end" }}>
                  <Button
                    label={
                      noteState === "busy"
                        ? "Saving…"
                        : noteState === "saved"
                          ? SHOWCASE_WORDS.noteSaved
                          : noteState === "failed"
                            ? SHOWCASE_WORDS.failed
                            : SHOWCASE_WORDS.saveNote
                    }
                    variant="secondary"
                    disabled={noteState === "busy"}
                    onPress={() => {
                      setNoteState("busy");
                      void onNote(note).then((landed) =>
                        setNoteState(landed ? "saved" : "failed"),
                      );
                    }}
                  />
                </View>
              </View>
            </ScrollView>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Swatch({
  label,
  selected,
  price = null,
  onPress,
  children,
}: {
  label: string;
  selected: boolean;
  /** Set on one you do not own yet: a lock and its price, on the art. */
  price?: number | null;
  onPress: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tap
      onPress={onPress}
      accessibilityLabel={
        price === null ? label : `${label}, ${SHOWCASE_WORDS.locked}, ${price} Embers`
      }
      accessibilityState={{ selected }}
      style={{ width: SWATCH + 6, gap: spacing(1) }}
    >
      <View
        style={{
          padding: 2,
          borderRadius: 8,
          borderWidth: 2,
          borderColor: selected ? colors.accent : "transparent",
        }}
      >
        {children}
        {price !== null ? (
          <View
            style={{
              position: "absolute",
              top: 4,
              right: 4,
              flexDirection: "row",
              alignItems: "center",
              gap: 1,
              borderRadius: 999,
              paddingHorizontal: 4,
              paddingVertical: 1,
              backgroundColor: colors.scrim,
            }}
          >
            <Ionicons name="lock-closed" size={8} color={colors.textPrimary} />
            <Ionicons name="flame" size={8} color={colors.accent} />
            <Text
              style={{
                color: colors.textPrimary,
                fontSize: 9,
                fontWeight: "800",
                fontVariant: ["tabular-nums"],
              }}
            >
              {price.toLocaleString("en-US")}
            </Text>
          </View>
        ) : null}
        {selected ? (
          <View
            style={{
              position: "absolute",
              right: 2,
              bottom: 2,
              borderRadius: 999,
              backgroundColor: colors.accent,
              padding: 2,
            }}
          >
            <Ionicons name="checkmark" size={11} color={colors.accentContrast} />
          </View>
        ) : null}
      </View>
      <Text
        numberOfLines={1}
        style={{
          color: selected ? colors.textPrimary : colors.textSecondary,
          fontWeight: selected ? "700" : "400",
          fontSize: 11,
        }}
      >
        {label}
      </Text>
    </Tap>
  );
}

function SmallButton({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Tap
      disabled={disabled}
      onPress={onPress}
      accessibilityLabel={label}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: spacing(1),
        minHeight: 36,
        paddingHorizontal: spacing(3),
        borderRadius: radius.control,
        borderWidth: 1,
        borderColor: colors.border,
        opacity: disabled ? 0.4 : 1,
      }}
    >
      <Ionicons name={icon} size={16} color={colors.textSecondary} />
      <Text style={{ color: colors.textSecondary, fontSize: 13 }}>{label}</Text>
    </Tap>
  );
}
