import { Ionicons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import {
  Platform,
  Share,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import type { ProfileStats } from "./api";
import { SITE_URL } from "./config";
import { EmberBadge } from "./ember-badge";
import { formatHandle } from "./handle";
import { OrganizerChips } from "./remote-entry";
import { Tap } from "./ui";
import { HEADER } from "./header-metrics";
import { colors, radius, spacing } from "./theme";
import { tradePartnersLine } from "./trade-partners";
import { WornBadge, WornName, WornTitle } from "./worn-name";
import { titleWords } from "./worn-words";

/** The founder's own title: shown as a quiet designation, not a chip. */
const FOUNDER_TITLE = "title-founder";

/**
 * The top of a profile, laid out the way Instagram lays one out: the
 * website's ProfileHeader, natively.
 *
 * The founder: "as close to Instagram as possible. Followers,
 * following, Flares instead of post count, with the same buttons for
 * edit profile and share profile." So: the picture on the left with
 * the three numbers beside it, the name and handle under, then a row
 * of buttons the full width of the block. The same header for your own
 * profile and for anybody else's; only the buttons differ.
 *
 * Second pass, the founder again: the name, badge and title were
 * "sporadic". So the name block is three ruled lines: name with its
 * badge, the handle, then the title chip and the Embers pill together
 * on one row.
 *
 * Third pass, the profile redesign: the numbers lose their boxes. The
 * founder: "Keep this section visually clean and compact", "fewer
 * giant bordered boxes". Each is a plain number over its label, still
 * a tap when there is a list behind it.
 */
export function ProfileHeader({
  avatar,
  name,
  handle,
  pronouns = null,
  bio = null,
  equips,
  embersEarned,
  stats,
  organizerAt = [],
  onFollowers,
  onFollowing,
  actions,
}: {
  /** The picture, already dressed. */
  avatar: ReactNode;
  name: string;
  handle: string;
  /** "he/him", after the handle on its line; nothing when null. */
  pronouns?: string | null;
  /** The line or four under the handle, kept as written; nothing when null. */
  bio?: string | null;
  /** The name style, badge and title worn from the catalogue. */
  equips: { nameplate?: string | null; badge?: string | null; title?: string | null };
  /**
   * The Embers pill beside the title, on somebody else's profile. Your
   * own leaves it out: your Embers live in the Shop, a tap away from the
   * profile's storefront icon.
   */
  embersEarned?: number | null;
  /** Absent from an older server: the row shows dashes rather than lying. */
  stats: ProfileStats | undefined;
  /** The stores that named them an organizer: the TO chips under the handle. */
  organizerAt?: { storeId: string; name: string }[];
  /** Where the followers and following numbers go, on a profile that lists them. */
  onFollowers?: () => void;
  onFollowing?: () => void;
  /** The button row: edit and share, or follow and share. */
  /** The row of buttons under the name; none draws no row at all. */
  actions?: ReactNode;
}) {
  const traded = tradePartnersLine(stats?.tradePartners);
  return (
    <View style={{ gap: spacing(2.5) }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(4) }}>
        {avatar}
        <View style={{ flex: 1, flexDirection: "row", gap: spacing(2) }}>
          <Stat
            value={stats?.flares}
            label={stats?.flares === 1 ? "Flare" : "Flares"}
          />
          <Stat
            value={stats?.followers}
            label={stats?.followers === 1 ? "Follower" : "Followers"}
            onPress={onFollowers}
          />
          <Stat value={stats?.following} label="Following" onPress={onFollowing} />
        </View>
      </View>

      {/* The name row uses its whole width: name and badge on the left,
          title and Embers on the right, the handle beneath. The founder,
          on the old three stacked lines: "look at how much headspace
          is to the right", and the name sat "off center". */}
      <View style={{ gap: spacing(1), alignItems: "stretch" }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: spacing(2),
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: spacing(2),
              flexShrink: 1,
              minWidth: 0,
            }}
          >
            <WornName
              name={name}
              nameplate={equips.nameplate}
              baseStyle={{
                color: colors.textPrimary,
                fontSize: 17,
                lineHeight: 22,
                fontWeight: "800",
              }}
            />
            <WornBadge badge={equips.badge} />
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
            {/* The Founder title is a designation, not a cosmetic to show
                off: small muted words, no lime outlined pill. */}
            {equips.title === FOUNDER_TITLE ? (
              <Text style={{ color: colors.textMuted, fontSize: 12, fontWeight: "500" }}>
                {titleWords(equips.title)}
              </Text>
            ) : (
              <WornTitle title={equips.title} />
            )}
            {typeof embersEarned === "number" ? (
              <EmberBadge earned={embersEarned} size="sm" />
            ) : null}
          </View>
        </View>
        {/* "@zachjevans · he/him": the pronouns ride the handle's line in
            the same muted colour, the way Instagram sets them. The bio
            goes under, as written, up to four lines. Neither draws a
            thing when there is nothing to say. Same on the website. */}
        <Text style={{ color: colors.textMuted, fontSize: 14, lineHeight: 18 }}>
          {pronouns ? `${formatHandle(handle)} · ${pronouns}` : formatHandle(handle)}
        </Text>
        {bio ? (
          <Text
            numberOfLines={4}
            style={{ color: colors.textSecondary, fontSize: 14, lineHeight: 19 }}
          >
            {bio}
          </Text>
        ) : null}
        {/* "Traded with 7 players": people, not trades, and only once
            there is one. Under the bio, not a fourth number. Same line,
            same place on the website. */}
        {traded ? (
          <Text style={{ color: colors.textMuted, fontSize: 14, lineHeight: 18 }}>
            {traded}
          </Text>
        ) : null}
        {/* The TO badge, part of the header so both profile screens get
            it from one place, the website's ProfileHeader's shape. */}
        <OrganizerChips stores={organizerAt} />
      </View>

      {actions ? (
        <View style={{ flexDirection: "row", gap: spacing(2) }}>{actions}</View>
      ) : null}
    </View>
  );
}

/** One number over its label, no box, tappable when there is a list behind it. */
function Stat({
  value,
  label,
  onPress,
}: {
  value: number | undefined;
  label: string;
  onPress?: () => void;
}) {
  const body = (
    <>
      <Text style={{ color: colors.textPrimary, fontSize: 18, fontWeight: "700" }}>
        {value === undefined ? "–" : value.toLocaleString()}
      </Text>
      <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{label}</Text>
    </>
  );
  const style: StyleProp<ViewStyle> = {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    paddingVertical: spacing(2),
    paddingHorizontal: spacing(1),
  };
  return onPress ? (
    <Tap onPress={onPress} accessibilityLabel={`${label} list`} style={style}>
      {body}
    </Tap>
  ) : (
    <View style={style}>{body}</View>
  );
}

/**
 * A profile action: half the row, the secondary shape and the standard
 * Button's height. Two of them make Instagram's Edit profile / Share
 * profile pair. Not a header button - those are the glyph boxes in
 * header.tsx - so it is not named like one.
 */
export function ProfileActionButton({
  label,
  icon,
  onPress,
  primary = false,
  disabled = false,
}: {
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Tap
      onPress={onPress}
      disabled={disabled}
      style={{
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: spacing(1.5),
        borderRadius: radius.control,
        borderWidth: 1,
        borderColor: primary ? colors.accent : colors.border,
        backgroundColor: primary ? colors.accent : colors.elevated,
        paddingHorizontal: spacing(3),
        paddingVertical: spacing(2),
        minHeight: 48,
        opacity: disabled ? 0.6 : 1,
      }}
    >
      {icon && (
        <Ionicons
          name={icon}
          size={15}
          color={primary ? colors.accentContrast : colors.textPrimary}
        />
      )}
      <Text
        numberOfLines={1}
        style={{
          color: primary ? colors.accentContrast : colors.textPrimary,
          fontWeight: "600",
          fontSize: 13,
        }}
      >
        {label}
      </Text>
    </Tap>
  );
}

/** The profile's public address, the one Share profile hands out. */
export function profileUrl(playerId: string): string {
  return `${SITE_URL}/p/${encodeURIComponent(playerId)}`;
}

/**
 * Share profile: the system sheet with the profile's address, behind
 * one round icon rather than a full-width button - the founder: "the
 * profile screen doesn't need a massive share profile thing."
 *
 * The address goes in ONCE. iOS reads `url` and `message` as two
 * separate items, so sending the link in both showed the sheet as
 * "2 Links" and pasted it twice; Android has no `url` and needs it in
 * `message`. One field each, by platform.
 */
export function ShareProfileIcon({
  playerId,
  name,
}: {
  playerId: string;
  name: string;
}) {
  const url = profileUrl(playerId);
  return (
    <Tap
      onPress={() => {
        void Share.share(
          Platform.OS === "ios"
            ? { url, title: `${name} on cardflare` }
            : { message: url, title: `${name} on cardflare` },
        ).catch(() => {
          /* The sheet was dismissed, or refused. Nothing more to offer. */
        });
      }}
      accessibilityLabel="Share profile"
      style={{
        width: HEADER.slot,
        height: HEADER.slot,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Ionicons name="share-outline" size={HEADER.icon} color={colors.textPrimary} />
    </Tap>
  );
}
