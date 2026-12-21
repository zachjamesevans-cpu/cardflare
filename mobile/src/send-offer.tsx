import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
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

import type { StackParams } from "../App";
import { ApiError, createTradeOffer, listBinders, type BinderSummary } from "./api";
import { BinderCover } from "./binder-cover";
import { isBinderCover } from "./binder-covers";
import { Frosted } from "./frosted";
import { RemoteImage } from "./remote-image";
import { lineOf, noteFaces } from "./chat-pick";
import { totalPrice } from "./binder-value";
import { OwnBinderPicker, PlusTile, useOfferExtras } from "./offer-plus";
import { colors, gutter, radius, spacing } from "./theme";
import {
  ATTACH_HINT,
  ATTACH_TITLE,
  SEND_OFFER,
  sentToLine,
} from "./trade-offer-copy";
import { AsyncButton, ErrorLine, Input, Muted, Tap } from "./ui";

/**
 * The offer bar at the foot of somebody's binder (2026-12-02): "3 in your
 * offer · Send offer", then "✓ Sent to Maya · Open chat" for a moment
 * instead of a pop-up.
 */
/** The bar on somebody's trade binder before anything is picked. */
export const PICK_HINT = "Tap cards to trade for them";

export function OfferBar({
  count,
  value = 0,
  sentTo,
  onSend,
  onOpenChat,
}: {
  count: number;
  /** The picks' market value, copies counted; 0 hides it (2026-12-18). */
  value?: number;
  sentTo: { name: string; threadId: string } | null;
  onSend: () => void;
  onOpenChat: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        position: "absolute",
        left: gutter,
        right: gutter,
        bottom: insets.bottom + spacing(3),
        flexDirection: "row",
        alignItems: "center",
        gap: spacing(3),
        borderRadius: radius.panel,
        borderWidth: 1,
        borderColor: colors.accent,
        backgroundColor: colors.elevated,
        paddingHorizontal: spacing(4),
        paddingVertical: spacing(3),
        shadowColor: "#000",
        shadowOpacity: 0.4,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 4 },
      }}
    >
      {sentTo ? (
        <>
          <Ionicons name="checkmark-circle" size={20} color={colors.accent} />
          <Text style={{ flex: 1, color: colors.accent, fontSize: 15, fontWeight: "800" }}>
            {sentToLine(sentTo.name)}
          </Text>
          {sentTo.threadId ? (
            <Tap onPress={onOpenChat} hitSlop={8} accessibilityRole="button">
              <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: "700" }}>
                Open chat ›
              </Text>
            </Tap>
          ) : null}
        </>
      ) : (
        <>
          <View style={{ flex: 1, gap: 1 }}>
            <Text style={{ color: count > 0 ? colors.textPrimary : colors.textSecondary, fontSize: 15, fontWeight: "700" }}>
              {count > 0 ? `${count} in your offer` : PICK_HINT}
            </Text>
            {count > 0 && value > 0 ? (
              <Text style={{ color: colors.accent, fontSize: 13, fontWeight: "800", fontVariant: ["tabular-nums"] }}>
                {totalPrice(value)}
              </Text>
            ) : null}
          </View>
          {count > 0 ? (
          <Tap
            onPress={onSend}
            accessibilityRole="button"
            style={{
              borderRadius: 999,
              backgroundColor: colors.accent,
              paddingHorizontal: spacing(4),
              paddingVertical: spacing(2),
            }}
          >
            <Text style={{ color: colors.accentContrast, fontSize: 14, fontWeight: "800" }}>
              {`${SEND_OFFER} →`}
            </Text>
          </Tap>
          ) : null}
        </>
      )}
    </View>
  );
}

/**
 * Sending it: the cards asked for, the binders of yours they may pick
 * back from (any of them, a PC binder included: "being able to select any
 * binders, even ones u havent marked as tradeable i think is the move"),
 * and a note. Your binders up for trade are ticked to start.
 *
 * The note and Send stand under the list, not in it, and the whole sheet
 * rides above the keyboard: the keyboard used to cover both, with no way
 * to reach Send but to put it away. The cards and binders scroll in what
 * is left (share-post-sheet.tsx is laid out the same way).
 */
export function SendOfferSheet({
  binderId,
  nightId,
  ownerName,
  lines,
  onSent,
  onClose,
}: {
  binderId: string;
  nightId: string | null;
  ownerName: string;
  lines: { entryId: string; name: string; imageUrl: string | null; quantity: number }[];
  onSent: (threadId: string) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [binders, setBinders] = useState<BinderSummary[] | null>(null);
  /* The list did not load: said, never "you have no binders". */
  const [bindersFailed, setBindersFailed] = useState(false);
  const [attached, setAttached] = useState<ReadonlySet<string>>(new Set());
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  /* The "+": cards of yours put in from your binders (offer-plus.tsx). */
  const more = useOfferExtras();
  const [picking, setPicking] = useState(false);

  useEffect(() => {
    listBinders()
      .then(({ binders: mine }) => {
        setBinders(mine);
        setAttached(new Set(mine.filter((binder) => binder.forTrade).map((binder) => binder.id)));
      })
      .catch(() => setBindersFailed(true));
  }, []);

  const toggle = (id: string) =>
    setAttached((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const send = async () => {
    setError(null);
    try {
      const result = await createTradeOffer({
        binderId,
        items: lines.map((line) => ({ entryId: line.entryId, quantity: line.quantity })),
        attachBinderIds: [...attached],
        note: note.trim() || null,
        nightId,
        give: more.extras.map(lineOf),
      });
      noteFaces(more.extras);
      onSent(result.threadId);
    } catch (caught) {
      setError(
        caught instanceof ApiError && caught.status === 403
          ? "You can't send offers to this person."
          : "Could not send the offer. Try again in a moment.",
      );
    }
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={{ flex: 1, justifyContent: "flex-end" }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <Pressable
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.35)" }}
          onPress={onClose}
          accessibilityLabel="Close"
        />
        <View
          style={{
            maxHeight: "88%",
            borderTopLeftRadius: 22,
            borderTopRightRadius: 22,
            overflow: "hidden",
          }}
        >
          <Frosted />
          <ScrollView
            style={{ flexGrow: 0 }}
            contentContainerStyle={{ padding: gutter, gap: spacing(4) }}
            keyboardShouldPersistTaps="handled"
          >
            <View style={{ alignItems: "center" }}>
              <View
                style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: colors.textMuted }}
              />
            </View>
            <Text style={{ color: colors.textPrimary, fontSize: 18, fontWeight: "800" }}>
              {`Offer to ${ownerName}`}
            </Text>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing(2) }}>
              {lines.map((line) => (
                <View key={line.entryId} style={{ width: 64, gap: 4 }}>
                  <RemoteImage
                    uri={line.imageUrl}
                    style={{ width: 64, height: 89, borderRadius: 4, backgroundColor: colors.elevated }}
                  />
                  <Text numberOfLines={1} style={{ color: colors.textSecondary, fontSize: 11 }}>
                    {line.name}
                  </Text>
                </View>
              ))}
              {more.extras.map((card) => (
                <Tap
                  key={card.key}
                  onPress={() => more.remove(card.key)}
                  accessibilityLabel={`Remove ${card.name}`}
                  style={{ width: 64, gap: 4 }}
                >
                  <RemoteImage
                    uri={card.imageUrl}
                    style={{ width: 64, height: 89, borderRadius: 4, backgroundColor: colors.elevated }}
                  />
                  <Text numberOfLines={1} style={{ color: colors.accent, fontSize: 11 }}>
                    {card.name}
                  </Text>
                </Tap>
              ))}
              <PlusTile width={64} onPress={() => setPicking(true)} />
            </ScrollView>

            <View style={{ gap: spacing(2) }}>
              <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "700" }}>
                {ATTACH_TITLE}
              </Text>
              <Muted>{ATTACH_HINT}</Muted>
              {bindersFailed ? (
                <Muted>Could not load your binders. They can still answer in the chat.</Muted>
              ) : binders === null ? null : binders.length === 0 ? (
                <Muted>You have no binders yet. They can still answer in the chat.</Muted>
              ) : (
                binders.map((binder) => {
                  const on = attached.has(binder.id);
                  return (
                    <Tap
                      key={binder.id}
                      onPress={() => toggle(binder.id)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: spacing(3),
                        borderRadius: radius.control,
                        borderWidth: 1,
                        borderColor: on ? colors.accent : colors.border,
                        backgroundColor: colors.surface,
                        padding: spacing(2),
                      }}
                    >
                      <BinderCover
                        cover={isBinderCover(binder.cover) ? binder.cover : "charcoal"}
                        plain
                        box={{ width: 30, height: 42 }}
                      />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text numberOfLines={1} style={{ color: colors.textPrimary, fontWeight: "700" }}>
                          {binder.name}
                        </Text>
                        <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                          {`${binder.count} ${binder.count === 1 ? "card" : "cards"}${binder.forTrade ? "" : " · private"}`}
                        </Text>
                      </View>
                      <Ionicons
                        name={on ? "checkmark-circle" : "ellipse-outline"}
                        size={22}
                        color={on ? colors.accent : colors.textMuted}
                      />
                    </Tap>
                  );
                })
              )}
            </View>
          </ScrollView>

          <View
            style={{
              paddingHorizontal: gutter,
              paddingTop: spacing(3),
              paddingBottom: gutter + insets.bottom,
              gap: spacing(3),
              borderTopWidth: 1,
              borderTopColor: colors.border,
            }}
          >
            <Input
              value={note}
              onChangeText={setNote}
              placeholder="Add a note (optional)"
              maxLength={500}
              multiline
              style={{ maxHeight: 120 }}
            />
            <ErrorLine message={error} />
            <AsyncButton label={SEND_OFFER} pendingLabel="Sending…" onPress={send} />
          </View>
        </View>
      </KeyboardAvoidingView>
      <OwnBinderPicker
        visible={picking}
        isPicked={more.isPicked}
        onPick={more.toggle}
        count={more.extras.length}
        onClose={() => setPicking(false)}
      />
    </Modal>
  );
}

/** "‹ Leo · Maya ›": the binders from Who's going, one tap apart. */
export function QueueRow({ queue, current }: { queue: string; current: string }) {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const entries = queue.split(",").map((part) => {
    const [playerId, binderId, ...name] = part.split(":");
    return { playerId, binderId, name: decodeURIComponent(name.join(":")) };
  });
  const at = entries.findIndex((entry) => entry.binderId === current);
  if (at < 0) return null;
  const go = (index: number) => {
    const entry = entries[index];
    if (!entry) return;
    navigation.replace("Binder", { playerId: entry.playerId, binderId: entry.binderId, queue });
  };
  const before = entries[at - 1];
  const after = entries[at + 1];
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
      {before ? (
        <Tap onPress={() => go(at - 1)} accessibilityRole="button" hitSlop={8}>
          <Text style={{ color: colors.textSecondary, fontSize: 14, fontWeight: "700" }}>
            {`‹ ${before.name}`}
          </Text>
        </Tap>
      ) : (
        <View />
      )}
      <Text style={{ color: colors.textMuted, fontSize: 12 }}>{`${at + 1} of ${entries.length}`}</Text>
      {after ? (
        <Tap onPress={() => go(at + 1)} accessibilityRole="button" hitSlop={8}>
          <Text style={{ color: colors.accent, fontSize: 14, fontWeight: "700" }}>
            {`${after.name} ›`}
          </Text>
        </Tap>
      ) : (
        <View />
      )}
    </View>
  );
}
