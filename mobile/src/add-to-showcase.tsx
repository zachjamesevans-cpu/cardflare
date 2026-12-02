import { ActivityIndicator, Modal, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SearchLabScreen } from "./screens/search-lab";
import { colors, gutter, spacing } from "./theme";
import { Tap } from "./ui";

/**
 * Putting a card on the Showcase, from the phone: the app's own Search,
 * over the profile, picking a card instead of opening it.
 *
 * The founder (2026-12-02): "the showcase search feature is god awful.
 * needs to pull up the usual search we have to make it simple." So
 * this is not a search of its own any more: it is SearchLabScreen, the
 * Search tab's screen - the same field, game chips, art-first results -
 * in its `onPickCard` mode, cards only. A tap on a result puts that card
 * up, with the printing whose art was on show, and the sheet folds away
 * back onto the profile. Dressing it is the Dress view's job, one tap
 * on the card once it is on the grid.
 *
 * The website's AddShowcaseForm is the same: the Search tab's
 * EverythingSearch, with `onPickCard`, in a sheet titled the same.
 */
export function AddToShowcase({
  busy,
  failed,
  onPick,
  onClose,
}: {
  busy: boolean;
  /** Why the last pick did not land, said inside the sheet. */
  failed?: string | null;
  onPick: (cardId: string, printingId: string | null) => void;
  /** Cancel: back to the profile, nothing added. */
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={{ flex: 1, backgroundColor: colors.canvas }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            paddingTop: spacing(4),
            paddingBottom: spacing(2),
            paddingHorizontal: gutter,
          }}
        >
          <Text
            accessibilityRole="header"
            style={{ color: colors.textPrimary, fontSize: 17, fontWeight: "700" }}
          >
            Add to showcase
          </Text>
          <Tap
            onPress={onClose}
            hitSlop={10}
            accessibilityLabel="Cancel"
            style={{ position: "absolute", left: gutter, top: spacing(4) }}
          >
            <Text style={{ color: colors.accent, fontSize: 16, fontWeight: "600" }}>
              Cancel
            </Text>
          </Tap>
        </View>
        {failed ? (
          <Text
            style={{
              color: colors.danger,
              fontSize: 13,
              textAlign: "center",
              paddingHorizontal: gutter,
            }}
          >
            {failed}
          </Text>
        ) : null}
        <SearchLabScreen
          bottomInset={insets.bottom}
          onPickCard={(cardId, printingId) => {
            if (!busy) onPick(cardId, printingId);
          }}
        />
        {busy ? (
          <View
            pointerEvents="auto"
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: 0,
              bottom: 0,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "rgba(0,0,0,0.45)",
            }}
          >
            <ActivityIndicator color={colors.accent} size="large" />
          </View>
        ) : null}
      </View>
    </Modal>
  );
}
