import { useHeaderHeight } from "@react-navigation/elements";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import Constants from "expo-constants";
import * as Haptics from "expo-haptics";
import * as Device from "expo-device";
import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  View,
} from "react-native";

import type { StackParams } from "../../App";
import {
  contactSupport,
  getMySupportThread,
  getStaffSupportThread,
  replyMySupport,
  staffSupportReply,
  staffSupportResolve,
  type SupportQueue,
  type SupportThreadView,
} from "../api";
import {
  CONTACT_PLACEHOLDER,
  CONTACT_PROMPT,
  QUEUE_NAME,
  reasonLabel,
  REOPEN,
  RESOLVE,
  RESOLVED,
  SUPPORT_MESSAGE_MAX,
  SUPPORT_REASONS,
  type SupportReason,
} from "../support-copy";
import { PlayerAvatar } from "../player-avatar";
import { CardFlareFace } from "../support";
import { colors, gutter, radius, spacing } from "../theme";
import { ErrorLine, Input, Muted, Tap, Title } from "../ui";
import { SendButton } from "../send-button";

/**
 * One conversation with cardflare (2026-11-29). A player opens theirs by
 * queue ("CardFlare Support" / "CardFlare Team"); staff open one by id,
 * answer as cardflare and resolve it. The website's /support pages.
 */
export function SupportScreen({
  queue,
  threadId,
}: {
  queue?: SupportQueue;
  threadId?: string;
}) {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const headerHeight = useHeaderHeight();
  const staff = Boolean(threadId);
  const [view, setView] = useState<SupportThreadView | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scroll = useRef<ScrollView>(null);

  const load = useCallback(async () => {
    try {
      const answer = staff
        ? await getStaffSupportThread(threadId ?? "")
        : await getMySupportThread(queue ?? "support");
      setView(answer.thread);
    } catch {
      setError("Could not load the conversation.");
    } finally {
      setLoaded(true);
    }
  }, [staff, threadId, queue]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  /* Who you are talking to, by face, in the bar (2026-12-01): "this
     should show the circle profile pic of who im message, like how it
     does on instagram". cardflare's green heart, or the player's picture
     for staff. */
  const title = staff
    ? (view?.player?.displayName ?? "Conversation")
    : QUEUE_NAME[queue ?? "support"];
  const face = view?.player ?? null;
  useEffect(() => {
    navigation.setOptions({
      title,
      headerTitle: () => (
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
          {staff && face ? (
            <PlayerAvatar
              displayName={face.displayName}
              seed={face.playerId}
              avatarUrl={face.avatarUrl}
              size={30}
            />
          ) : (
            <CardFlareFace size={30} />
          )}
          <Text
            numberOfLines={1}
            style={{ color: colors.textPrimary, fontSize: 17, fontWeight: "700" }}
          >
            {title}
          </Text>
          {staff ? null : <Ionicons name="checkmark-circle" size={16} color={colors.accent} />}
        </View>
      ),
    });
  }, [navigation, title, staff, face]);
  /* The bar clears the home indicator: it was cut off at the bottom. */
  const insets = useSafeAreaInsets();

  const send = async () => {
    const body = draft.trim();
    if (!body || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (staff) await staffSupportReply(threadId ?? "", body);
      else await replyMySupport(queue ?? "support", body);
      setDraft("");
      await load();
      setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
    } catch {
      setError("Could not send that. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  };

  const resolved = view?.conversation.status === "resolved";
  const toggleResolved = async () => {
    if (!staff || busy) return;
    /* Felt the moment it is tapped (2026-12-01): a firm tap to resolve,
       a lighter one to reopen; a success buzz once the server agrees. */
    void Haptics.impactAsync(
      resolved ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium,
    ).catch(() => {});
    setBusy(true);
    try {
      await staffSupportResolve(threadId ?? "", !resolved);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      await load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.canvas }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? headerHeight : 0}
    >
      <ScrollView
        ref={scroll}
        contentContainerStyle={{ padding: gutter, gap: spacing(3) }}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
      >
        {staff && view ? (
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Muted>{`Replies go as ${QUEUE_NAME[view.conversation.queue]}`}</Muted>
            <Tap
              onPress={() => void toggleResolved()}
              style={{
                borderRadius: 999,
                paddingHorizontal: spacing(3),
                paddingVertical: spacing(1.5),
                backgroundColor: resolved ? colors.elevated : colors.accent,
              }}
            >
              <Text
                style={{
                  color: resolved ? colors.textPrimary : colors.accentContrast,
                  fontWeight: "700",
                  fontSize: 13,
                }}
              >
                {resolved ? REOPEN : RESOLVE}
              </Text>
            </Tap>
          </View>
        ) : null}

        {!loaded ? <ActivityIndicator color={colors.accent} /> : null}
        {loaded && (view?.lines.length ?? 0) === 0 ? (
          <Muted>Nothing here yet. Say hello.</Muted>
        ) : null}

        {(view?.lines ?? []).map((line) => {
          const mine = staff ? line.fromStaff : !line.fromStaff;
          const why = reasonLabel(line.reason) ?? (line.reason === "report" ? "Report" : null);
          return (
            <View key={line.id} style={{ alignItems: mine ? "flex-end" : "flex-start", gap: 4 }}>
              {/* Who and why, for staff only: a player's chat is bubbles
                  alone, as Instagram's is (2026-12-01). */}
              {staff ? (
                <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                  {why ? `${line.author} · ${why}` : line.author}
                </Text>
              ) : null}
              <View
                style={{
                  maxWidth: "85%",
                  borderRadius: radius.card,
                  paddingHorizontal: spacing(3),
                  paddingVertical: spacing(2),
                  backgroundColor: mine ? colors.accent : colors.elevated,
                }}
              >
                <Text style={{ color: mine ? colors.accentContrast : colors.textPrimary, fontSize: 15 }}>
                  {line.body}
                </Text>
              </View>
              {line.context ? (
                <Text style={{ color: colors.textMuted, fontSize: 11, maxWidth: "85%" }}>
                  {Object.entries(line.context)
                    .map(([key, value]) => `${key}: ${String(value)}`)
                    .join(" · ")}
                </Text>
              ) : null}
            </View>
          );
        })}

        {staff && resolved ? <Muted>{RESOLVED}</Muted> : null}
      </ScrollView>

      <View
        style={{
          flexDirection: "row",
          alignItems: "flex-end",
          gap: spacing(2),
          paddingHorizontal: gutter,
          paddingTop: gutter,
          paddingBottom: gutter + insets.bottom,
          borderTopWidth: 1,
          borderTopColor: colors.border,
          backgroundColor: colors.canvas,
        }}
      >
        <View style={{ flex: 1 }}>
          <Input
            value={draft}
            onChangeText={setDraft}
            placeholder={staff ? "Reply as cardflare" : "Write a message"}
            maxLength={SUPPORT_MESSAGE_MAX}
            multiline
          />
          <ErrorLine message={error} />
        </View>
        <SendButton label="Send" pendingLabel="Sending…" onPress={send} empty={!draft.trim()} />
      </View>
    </KeyboardAvoidingView>
  );
}

/**
 * Contact us, in the app (2026-11-29): "they click help, then contact us
 * then the reason they're contacting us". Suggestions go to CardFlare
 * Team, the rest to CardFlare Support; a bug carries the app's version,
 * the phone and the system.
 */
export function ContactUsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const [reason, setReason] = useState<SupportReason | null>(null);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    if (!reason || !body.trim() || busy) return;
    setBusy(true);
    setError(null);
    const context =
      reason === "bug"
        ? {
            platform: Platform.OS,
            system: `${Platform.OS} ${String(Platform.Version)}`,
            device: Device.modelName ?? "unknown",
            app: Constants.expoConfig?.version ?? "unknown",
          }
        : null;
    try {
      const result = await contactSupport(reason, body.trim(), context);
      navigation.replace("Support", { queue: result.queue });
    } catch {
      setError("Could not send that. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.canvas }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView contentContainerStyle={{ padding: gutter, gap: spacing(3) }}>
        <Title>{CONTACT_PROMPT}</Title>
        {SUPPORT_REASONS.map((entry) => {
          const on = reason === entry.id;
          return (
            <Tap
              key={entry.id}
              onPress={() => setReason(entry.id)}
              accessibilityState={{ selected: on }}
              style={{
                gap: 2,
                borderRadius: radius.control,
                borderWidth: 1,
                borderColor: on ? colors.accent : colors.border,
                backgroundColor: on ? "rgba(206,252,132,0.1)" : colors.elevated,
                padding: spacing(3),
              }}
            >
              <Text style={{ color: colors.textPrimary, fontWeight: "700", fontSize: 15 }}>
                {entry.label}
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 13 }}>{entry.hint}</Text>
            </Tap>
          );
        })}
        {reason ? (
          <>
            <Input
              value={body}
              onChangeText={setBody}
              placeholder={CONTACT_PLACEHOLDER}
              maxLength={SUPPORT_MESSAGE_MAX}
              multiline
              style={{ minHeight: 120, textAlignVertical: "top" }}
            />
            <ErrorLine message={error} />
            <SendButton label="Send" pendingLabel="Sending…" onPress={send} empty={!body.trim()} />
          </>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
