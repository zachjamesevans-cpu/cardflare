import { Modal, Pressable, Text, View } from "react-native";

import { ROOM_HELP_LINES, ROOM_HELP_TITLE } from "./room-help-copy";
import { Tap } from "./ui";
import { colors, radius, spacing } from "./theme";

/**
 * The ? at the top of a room: the room in four lines
 * (src/room-help-copy.ts, the website's words). The
 * founder (2026-11-29) of the long version with every game in it: "this
 * needs to go down to like 20% of this." Short enough not to scroll.
 */
export function TournamentHelpModal({
  open,
  onClose,
  title = ROOM_HELP_TITLE,
  lines = ROOM_HELP_LINES,
}: {
  open: boolean;
  onClose: () => void;
  /** Another short explainer in the same sheet: cardflare Ultra's (2026-12-01). */
  title?: string;
  lines?: readonly string[];
}) {
  return (
    <Modal visible={open} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: colors.scrim }} onPress={onClose} />
      <View
        style={{
          gap: spacing(4),
          padding: spacing(4),
          paddingBottom: spacing(8),
          backgroundColor: colors.canvas,
          borderTopLeftRadius: radius.card,
          borderTopRightRadius: radius.card,
          borderWidth: 1,
          borderColor: colors.border,
        }}
      >
        <HelpList title={title} lines={lines} />
        <Tap
          onPress={onClose}
          style={{
            alignItems: "center",
            borderRadius: radius.control,
            borderWidth: 1,
            borderColor: colors.border,
            paddingVertical: spacing(3),
          }}
        >
          <Text style={{ color: colors.textPrimary, fontWeight: "600" }}>Close</Text>
        </Tap>
      </View>
    </Modal>
  );
}

function HelpList({ title, lines }: { title: string; lines: readonly string[] }) {
  return (
    <View style={{ gap: spacing(2) }}>
      <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: "800" }}>
        {title}
      </Text>
      {lines.map((line) => (
        <View key={line} style={{ flexDirection: "row", gap: spacing(2) }}>
          <Text style={{ color: colors.accent, fontWeight: "700", fontSize: 14 }}>•</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 14, flex: 1 }}>{line}</Text>
        </View>
      ))}
    </View>
  );
}
