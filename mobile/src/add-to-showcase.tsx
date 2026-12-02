import { useNavigation } from "@react-navigation/native";
import { Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SearchLabScreen } from "./screens/search-lab";
import { colors, gutter, spacing } from "./theme";
import { Tap } from "./ui";

/**
 * Putting a card on the Showcase, from the phone: the app's own Search,
 * exactly, over the profile.
 *
 * The founder (2026-12-02): "the showcase search feature is god awful.
 * needs to pull up the usual search we have to make it simple", then
 * "i cant click on their alt arts. it just does the base art. copy the
 * search function exactly please." So this is SearchLabScreen, the
 * Search tab's screen, cards only. A result opens the same Card screen
 * the Search tab opens - every art to swipe - with one more button,
 * "Add to showcase", which puts up the art on show and comes back to
 * the profile (screens/card.tsx, showcase-pick.ts).
 *
 * The website's AddShowcaseForm is the same: the Search tab's
 * EverythingSearch, whose results open the card's own view with the
 * same button.
 */
export function ShowcaseSearchScreen() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();

  return (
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
          onPress={() => navigation.goBack()}
          hitSlop={10}
          accessibilityLabel="Cancel"
          style={{ position: "absolute", left: gutter, top: spacing(4) }}
        >
          <Text style={{ color: colors.accent, fontSize: 16, fontWeight: "600" }}>
            Cancel
          </Text>
        </Tap>
      </View>
      <SearchLabScreen showcase bottomInset={insets.bottom} />
    </View>
  );
}
