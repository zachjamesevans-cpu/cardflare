import { LinearGradient } from "expo-linear-gradient";
import { Text, View } from "react-native";

import { binderCover, type BinderCoverId } from "./binder-covers";
import { colors } from "./theme";

/**
 * A closed zip binder, seen from the front: the kind of binder people
 * actually carry to a trade night.
 *
 * The one place a cover is drawn in the app, the website's
 * `src/components/binder/binder-cover.tsx` matched piece for piece.
 * The Binders list, the binder screen and the cover swatches all come
 * here, so a cover looks the same wherever it sits.
 *
 * The founder, on the first version: "the binder shouldn't be modeled
 * after a 3 ring binder. I'm attaching a picture of a VaultX binder,
 * which is the most common binder and will be most recognizable." So
 * this is that binder: a matte body in the cover's bright colour, a
 * thin padded spine down the left with straight edges, large rounded
 * corners on the right and small ones on the left, a zipper running
 * along the top, the right side and the bottom with its pull at the
 * top-left where the zip starts, and the binder's name embossed low on
 * the left. No rings, no picture, nothing shiny.
 *
 * No picture on the front. The founder, on the front card that used
 * to sit there: "Delete the ability to have a picture on the binder,
 * it's tacky imo." And the embossed line is the binder's own
 * name now, not the owner's: "Notice how it says 'yours' in bottom
 * left of binder? Allow us to change that text."
 *
 * Geometry, the same on both platforms: rounded 2 on the left and 10%
 * of the width on the right; the spine 5% wide; the zipper track inset
 * 4% from the top, right and bottom, 2 thick, dashed in the spine
 * colour at 70%; the pull 16% wide and 5.5% tall in the accent (at
 * least 8x4, so it still reads on a swatch), on the track just right
 * of the spine; the name at bottom 9%, left 8%. Light from above (a
 * soft top-to-foot shade), a crease at the spine, and a hairline rim
 * so a dark cover keeps its edge on the black page.
 */

export type BinderCoverSize = "lg" | "sm" | "xs";

/* lg 232x300: the binder screen. sm 100x130: the Binders list.
   xs 58x76: swatches. */
const BOX: Record<BinderCoverSize, { width: number; height: number }> = {
  lg: { width: 232, height: 300 },
  sm: { width: 100, height: 130 },
  xs: { width: 58, height: 76 },
};

const LABEL: Record<BinderCoverSize, number> = { lg: 12, sm: 7, xs: 5 };

/** The zipper's track and its pull, drawn in the spine colour at 70%
    and the accent. */
const TRACK = 2;

export function BinderCover({
  cover,
  label,
  size = "sm",
  plain = false,
  box: boxOverride,
}: {
  cover: BinderCoverId;
  /** The binder's name, embossed; nothing on a swatch. */
  label?: string | null;
  size?: BinderCoverSize;
  /** A swatch: the body, the spine and the zipper, no name. */
  plain?: boolean;
  /**
   * An exact box instead of a named size: a pickup's binder tile stands
   * as tall as the cards beside it (2026-11-29). The name scales with it.
   */
  box?: { width: number; height: number };
}) {
  const { edge, spine } = binderCover(cover);
  const box = boxOverride ?? BOX[size];
  const labelSize = boxOverride
    ? Math.max(6, Math.round(boxOverride.width * 0.08))
    : LABEL[size];
  const rightRadius = Math.round(box.width * 0.1);
  const inset = Math.round(box.width * 0.04);
  const pull = {
    width: Math.max(8, Math.round(box.width * 0.16)),
    height: Math.max(4, Math.round(box.height * 0.055)),
  };
  const track = {
    position: "absolute" as const,
    borderWidth: 1,
    borderStyle: "dashed" as const,
    borderColor: colors[spine],
    opacity: 0.7,
  };

  return (
    <View
      style={{
        width: box.width,
        height: box.height,
        borderTopLeftRadius: 2,
        borderBottomLeftRadius: 2,
        borderTopRightRadius: rightRadius,
        borderBottomRightRadius: rightRadius,
        overflow: "hidden",
        backgroundColor: colors[edge],
      }}
    >
      {/* The matte: light falling from above, a touch brighter at the
          top and darker at the foot, so the body reads as a padded
          object rather than a flat swatch. Soft, never a sheen. */}
      <LinearGradient
        pointerEvents="none"
        colors={["rgba(255,255,255,0.07)", "rgba(0,0,0,0.18)"]}
        style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}
      />

      {/* The spine: a thin padded strip, straight edges. */}
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          left: 0,
          width: "5%",
          backgroundColor: colors[spine],
        }}
      />
      {/* The crease where the spine's padding folds into the cover:
          a hairline of light, then a hairline of shade. */}
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          left: "5%",
          width: 1,
          backgroundColor: "rgba(255,255,255,0.14)",
        }}
      />

      {/* The zipper: a dashed track along the top, the right side and
          the bottom. Three strips rather than one three-sided border,
          because iOS draws a dashed border only when every side has
          the same width. */}
      <View
        pointerEvents="none"
        style={{ ...track, top: inset, left: "5%", right: inset, height: TRACK }}
      />
      <View
        pointerEvents="none"
        style={{ ...track, top: inset, right: inset, bottom: inset, width: TRACK }}
      />
      <View
        pointerEvents="none"
        style={{ ...track, bottom: inset, left: "5%", right: inset, height: TRACK }}
      />
      {/* The pull, where the zip starts: on the track, just right of
          the spine. */}
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: inset + TRACK / 2 - pull.height / 2,
          left: "7%",
          width: pull.width,
          height: pull.height,
          borderRadius: pull.height / 2,
          backgroundColor: colors.accent,
          borderWidth: 1,
          borderColor: "rgba(0,0,0,0.35)",
        }}
      />

      {/* The name, embossed: tone on tone, a hair of light beneath. */}
      {label && !plain ? (
        <Text
          numberOfLines={1}
          style={{
            position: "absolute",
            bottom: "9%",
            left: "8%",
            right: "8%",
            color: colors[spine],
            opacity: 0.85,
            fontSize: labelSize,
            fontWeight: "700",
            letterSpacing: 0.3,
            textShadowColor: "rgba(255,255,255,0.12)",
            textShadowOffset: { width: 0, height: 1 },
            textShadowRadius: 0,
          }}
        >
          {label}
        </Text>
      ) : null}

      {/* The rim: a hairline of light round the whole body, so a dark
          cover (Charcoal) still has an edge on the black page. */}
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          borderWidth: 1,
          borderColor: "rgba(255,255,255,0.09)",
          borderTopLeftRadius: 2,
          borderBottomLeftRadius: 2,
          borderTopRightRadius: rightRadius,
          borderBottomRightRadius: rightRadius,
        }}
      />
    </View>
  );
}
