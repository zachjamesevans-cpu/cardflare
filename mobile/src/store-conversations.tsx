import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useCallback, useState } from "react";
import { Text, View } from "react-native";

import type { StackParams } from "../App";
import { listStoreConversations, type StoreConversation } from "./api";
import { StoreAvatar } from "./store-parts";
import { colors, spacing } from "./theme";
import { Card, Tap } from "./ui";
import { VerifiedMark } from "./verified-mark";

/**
 * Your conversations with stores (the store inbox, 2026-12-25), in your
 * Messages beside cardflare's: each store's picture, name and last line,
 * with the unread count. Nothing when you have written to none, or the
 * server is older than the inbox.
 */
export function useStoreConversations(): StoreConversation[] {
  const [rows, setRows] = useState<StoreConversation[]>([]);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      listStoreConversations()
        .then((answer) => {
          if (live) setRows(answer.conversations ?? []);
        })
        .catch(() => {
          /* Signed out or an older server: no rows. */
        });
      return () => {
        live = false;
      };
    }, []),
  );
  return rows;
}

export function StoreConversationRows({ rows }: { rows: StoreConversation[] }) {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  if (rows.length === 0) return null;
  return (
    <Card>
      {rows.map((row) => (
        <Tap
          key={row.storeId}
          onPress={() => navigation.navigate("StoreChat", { storeId: row.storeId })}
          accessibilityLabel={`${row.storeName}${row.unread > 0 ? `, ${row.unread} unread` : ""}`}
          style={{ flexDirection: "row", alignItems: "center", gap: spacing(3), paddingVertical: spacing(1) }}
        >
          <StoreAvatar store={{ name: row.storeName, logoUrl: row.logoUrl }} size={40} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Text numberOfLines={1} style={{ color: colors.textPrimary, fontWeight: "700", fontSize: 15, flexShrink: 1 }}>
                {row.storeName}
              </Text>
              {row.verified ? <VerifiedMark size={14} /> : null}
            </View>
            <Text
              numberOfLines={1}
              style={{
                color: row.unread > 0 ? colors.textPrimary : colors.textSecondary,
                fontSize: 13,
                fontWeight: row.unread > 0 ? "600" : "400",
              }}
            >
              {row.lastBody ?? ""}
            </Text>
          </View>
          {row.unread > 0 ? (
            <View style={{ borderRadius: 999, backgroundColor: colors.accent, paddingHorizontal: 8 }}>
              <Text style={{ color: colors.accentContrast, fontSize: 12, fontWeight: "800" }}>{row.unread}</Text>
            </View>
          ) : null}
        </Tap>
      ))}
    </Card>
  );
}
