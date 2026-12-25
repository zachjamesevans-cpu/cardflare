import { useHeaderHeight } from "@react-navigation/elements";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { StackParams } from "../../App";
import { ApiError, getStoreChat, sendStoreMessage, type StoreChat } from "../api";
import {
  COULD_NOT_SEND,
  messagePlaceholder,
  SEND,
  SIGN_IN_TO_MESSAGE,
  STORE_CHAT_EMPTY,
  STORE_MESSAGE_MAX,
  storeChatEmptyHint,
} from "../store-inbox-copy";
import { StoreAvatar } from "../store-parts";
import { colors, gutter, radius, spacing } from "../theme";
import { Button, ErrorLine, Input, Muted, Tap } from "../ui";
import { VerifiedMark } from "../verified-mark";

/**
 * Messaging a store (2026-12-25, the store inbox): the founder,
 * "directions should just be message". You write from the store's page;
 * its staff answer from the store console, as the store, never as
 * themselves. Bubbles alone, like your other chats: yours on the right
 * in lime, the store's on the left. The website's /s/[storeId]/message.
 */
export function StoreChatScreen({ storeId }: { storeId: string }) {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  const [chat, setChat] = useState<StoreChat | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [signedOut, setSignedOut] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scroll = useRef<ScrollView>(null);

  const load = useCallback(async () => {
    try {
      setChat(await getStoreChat(storeId));
      setSignedOut(false);
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) setSignedOut(true);
      else setError(COULD_NOT_SEND);
    } finally {
      setLoaded(true);
    }
  }, [storeId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  /* Who you are writing to, by face, in the bar: the store's picture,
     its name and its mark. A tap goes back to its page. */
  const store = chat?.store ?? null;
  useEffect(() => {
    if (!store) return;
    navigation.setOptions({
      title: store.name,
      headerTitle: () => (
        <Tap
          onPress={() => navigation.navigate("StoreProfile", { storeId })}
          accessibilityRole="link"
          accessibilityLabel={store.name}
          style={{ flexDirection: "row", alignItems: "center", gap: spacing(2), maxWidth: 260 }}
        >
          <StoreAvatar store={store} size={30} />
          <Text
            numberOfLines={1}
            style={{ color: colors.textPrimary, fontSize: 17, fontWeight: "700", flexShrink: 1 }}
          >
            {store.name}
          </Text>
          {store.verified ? <VerifiedMark size={15} /> : null}
        </Tap>
      ),
    });
  }, [navigation, store, storeId]);

  const send = async () => {
    const body = draft.trim();
    if (!body || busy) return;
    setBusy(true);
    setError(null);
    try {
      const answer = await sendStoreMessage(storeId, body);
      if (!answer.ok) throw new Error(answer.message ?? COULD_NOT_SEND);
      setDraft("");
      void Haptics.selectionAsync().catch(() => {});
      await load();
      setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
    } catch {
      setError(COULD_NOT_SEND);
    } finally {
      setBusy(false);
    }
  };

  if (signedOut) {
    return (
      <View style={{ flex: 1, padding: gutter, gap: spacing(3), backgroundColor: colors.canvas }}>
        <Muted>{SIGN_IN_TO_MESSAGE}</Muted>
        <Button label="Sign in" onPress={() => navigation.navigate("SignIn")} />
      </View>
    );
  }

  const lines = chat?.lines ?? [];
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.canvas }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? headerHeight : 0}
    >
      <ScrollView
        ref={scroll}
        contentContainerStyle={{ padding: gutter, gap: spacing(2), flexGrow: 1 }}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
        keyboardShouldPersistTaps="handled"
      >
        {!loaded ? <ActivityIndicator color={colors.accent} /> : null}

        {loaded && store && lines.length === 0 ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: spacing(2) }}>
            <StoreAvatar store={store} size={72} />
            <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "600", textAlign: "center" }}>
              {STORE_CHAT_EMPTY}
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: 13, textAlign: "center" }}>
              {storeChatEmptyHint(store.name)}
            </Text>
          </View>
        ) : null}

        {lines.map((line) => {
          const mine = !line.fromStore;
          return (
            <View key={line.id} style={{ alignItems: mine ? "flex-end" : "flex-start" }}>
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
            </View>
          );
        })}
      </ScrollView>

      {chat?.canWrite ? (
        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-end",
            gap: spacing(2),
            paddingHorizontal: gutter,
            paddingTop: spacing(3),
            paddingBottom: spacing(3) + insets.bottom,
            borderTopWidth: 1,
            borderTopColor: colors.border,
            backgroundColor: colors.canvas,
          }}
        >
          <View style={{ flex: 1 }}>
            <Input
              value={draft}
              onChangeText={setDraft}
              placeholder={messagePlaceholder(chat.store.name)}
              maxLength={STORE_MESSAGE_MAX}
              multiline
            />
            <ErrorLine message={error} />
          </View>
          <Button label={SEND} onPress={() => void send()} busy={busy} disabled={!draft.trim()} />
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}
