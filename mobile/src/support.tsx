import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useCallback, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";

import type { StackParams } from "../App";
import {
  getSupport,
  getSupportInbox,
  type SupportConversation,
  type SupportQueue,
  type SupportQueueRow,
  type SupportState,
} from "./api";
import { PlayerAvatar } from "./player-avatar";
import { INBOX_TABS, RESOLVED, type InboxTab } from "./support-copy";
import { colors, spacing } from "./theme";
import { Card, Muted, Tap } from "./ui";

/**
 * Talking to cardflare, in the app's Messages (2026-11-29): the founder,
 * "inbox, support, suggestions ... when I message someone from support,
 * it'll show up as CardFlare Support". The website draws the same pieces
 * (src/components/support/*).
 */

/** The player's conversations and whether they answer for cardflare. */
export function useSupport(): { state: SupportState | null; reload: () => void } {
  const [state, setState] = useState<SupportState | null>(null);
  const load = useCallback(() => {
    getSupport()
      .then(setState)
      .catch(() => {
        /* Signed out or an older server: no support rows, no switcher. */
      });
  }, []);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );
  return { state, reload: load };
}

/** Inbox · Support · Suggestions, for an account with support access. */
export function SupportTabs({
  current,
  onChange,
  unread,
}: {
  current: InboxTab;
  onChange: (tab: InboxTab) => void;
  unread: { support: number; suggestions: number };
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        gap: spacing(1),
        borderRadius: 999,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.elevated,
        padding: spacing(1),
      }}
    >
      {INBOX_TABS.map((tab) => {
        const on = tab.id === current;
        const count = tab.id === "inbox" ? 0 : unread[tab.id];
        return (
          <Tap
            key={tab.id}
            onPress={() => onChange(tab.id)}
            accessibilityState={{ selected: on }}
            accessibilityLabel={count > 0 ? `${tab.label}, ${count} unread` : tab.label}
            style={{
              flex: 1,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: spacing(1),
              borderRadius: 999,
              paddingVertical: spacing(2),
              backgroundColor: on ? colors.accent : "transparent",
            }}
          >
            <Text
              style={{
                color: on ? colors.accentContrast : colors.textSecondary,
                fontWeight: "700",
                fontSize: 14,
              }}
            >
              {tab.label}
            </Text>
            {count > 0 ? (
              <View
                style={{
                  borderRadius: 999,
                  backgroundColor: on ? colors.accentContrast : colors.accent,
                  paddingHorizontal: 6,
                }}
              >
                <Text
                  style={{
                    color: on ? colors.accent : colors.accentContrast,
                    fontSize: 11,
                    fontWeight: "800",
                  }}
                >
                  {count}
                </Text>
              </View>
            ) : null}
          </Tap>
        );
      })}
    </View>
  );
}

/** cardflare's face: a green heart (2026-12-01), in a soft green circle. */
export function CardFlareFace({ size = 40 }: { size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "rgba(206,252,132,0.15)",
      }}
    >
      <Ionicons name="heart" size={Math.round(size / 2)} color={colors.accent} />
    </View>
  );
}

function UnreadDot({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <View style={{ borderRadius: 999, backgroundColor: colors.accent, paddingHorizontal: 8 }}>
      <Text style={{ color: colors.accentContrast, fontSize: 12, fontWeight: "800" }}>
        {count}
      </Text>
    </View>
  );
}

/** A player's own conversations with cardflare, at the top of Messages. */
export function MySupportRows({ rows }: { rows: SupportConversation[] }) {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  if (rows.length === 0) return null;
  return (
    <Card>
      {rows.map((row) => (
        <Tap
          key={row.threadId}
          onPress={() => navigation.navigate("Support", { queue: row.queue })}
          accessibilityLabel={`${row.name}${row.unread > 0 ? `, ${row.unread} unread` : ""}`}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: spacing(3),
            paddingVertical: spacing(1),
          }}
        >
          <CardFlareFace />
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Text style={{ color: colors.textPrimary, fontWeight: "700", fontSize: 15 }}>
                {row.name}
              </Text>
              <Ionicons name="checkmark-circle" size={15} color={colors.accent} />
            </View>
            <Text numberOfLines={1} style={{ color: colors.textSecondary, fontSize: 13 }}>
              {row.lastBody ?? ""}
            </Text>
          </View>
          <UnreadDot count={row.unread} />
        </Tap>
      ))}
    </Card>
  );
}

/** A staff queue: open by default, resolved a tap away. */
export function SupportQueueView({ queue }: { queue: SupportQueue }) {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const [status, setStatus] = useState<"open" | "resolved">("open");
  const [rows, setRows] = useState<SupportQueueRow[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      setRows(null);
      getSupportInbox(queue, status)
        .then((answer) => {
          if (live) setRows(answer.rows);
        })
        .catch(() => {
          if (live) setRows([]);
        });
      return () => {
        live = false;
      };
    }, [queue, status]),
  );

  return (
    <View style={{ gap: spacing(3) }}>
      <View style={{ flexDirection: "row", gap: spacing(4) }}>
        {(["open", "resolved"] as const).map((value) => (
          <Tap key={value} onPress={() => setStatus(value)} accessibilityState={{ selected: status === value }}>
            <Text
              style={{
                color: status === value ? colors.textPrimary : colors.textSecondary,
                fontWeight: status === value ? "700" : "500",
              }}
            >
              {value === "open" ? "Open" : RESOLVED}
            </Text>
          </Tap>
        ))}
      </View>
      {rows === null ? (
        <ActivityIndicator color={colors.accent} />
      ) : rows.length === 0 ? (
        <Muted>{status === "open" ? "All caught up." : "Nothing resolved yet."}</Muted>
      ) : (
        <Card>
          {rows.map((row) => (
            <Tap
              key={row.threadId}
              onPress={() => navigation.navigate("SupportThread", { threadId: row.threadId })}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: spacing(3),
                paddingVertical: spacing(1.5),
              }}
            >
              <PlayerAvatar
                displayName={row.player.displayName}
                seed={row.player.playerId}
                avatarUrl={row.player.avatarUrl}
                size={40}
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ color: colors.textPrimary, fontWeight: "700", fontSize: 15 }}>
                  {row.player.displayName}
                </Text>
                <Text numberOfLines={1} style={{ color: colors.textSecondary, fontSize: 13 }}>
                  {row.lastBody ?? ""}
                </Text>
              </View>
              <UnreadDot count={row.unread} />
            </Tap>
          ))}
        </Card>
      )}
    </View>
  );
}

