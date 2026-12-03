import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useEffect, useState } from "react";
import { Modal, Pressable, Share, Text, View } from "react-native";

import {
  addInviter,
  friendlyError,
  getReferrals,
  markReferralPopupSeen,
  type ReferralsPage,
} from "./api";
import { cachedPlayerId } from "./cache";
import { demoOn } from "./demo/demo-mode";
import { FloatBackdrop } from "./float-backdrop";
import { handleWhileTyping, HANDLE_MAX } from "./handle";
import { PlayerAvatar } from "./player-avatar";
import {
  ADD_INVITER_BUTTON,
  ADD_INVITER_LINE,
  ADD_INVITER_TITLE,
  POPUP_BODY,
  POPUP_GO,
  POPUP_LATER,
  POPUP_TITLE,
  REFERRALS_EMPTY,
  REFERRALS_HOW_HEADING,
  REFERRALS_LEAD,
  REFERRALS_LINK_HEADING,
  REFERRALS_LIST_HEADING,
  REFERRALS_RULES,
  REFERRALS_SHARE,
  REFERRALS_TOTALS,
  SIGNUP_INVITE_PLACEHOLDER,
  STATUS_CHIPS,
  addInviterDaysLine,
  inviteAddedLine,
  inviteLinkLabel,
  inviteShareMessage,
  inviterHeading,
  joinedLabel,
  ownReferralLines,
  type ReferralStatus,
} from "./referral-rules";
import { colors, radius, spacing } from "./theme";
import { AsyncButton, Body, Button, Card, ErrorLine, HandleInput, Loading, Muted, Title } from "./ui";

/**
 * Referrals in the app (referral-rules.ts): Settings -> Referrals, and
 * the Feed's "Know other collectors?" card. The website draws the same
 * cards in the same order with the same words
 * (src/components/players/referrals-panel.tsx and referral-controls.tsx).
 */

/** The native share sheet with the invite (it has Copy in it too). */
export function shareInvite(handle: string): void {
  void Share.share({ message: inviteShareMessage(handle) }).catch(() => {});
}

/* Read when drawn, not at import: the backdrop switch repaints `colors`. */
function chipTone(status: ReferralStatus): { color: string; background: string; border: string } {
  switch (status) {
    case "rewarded":
      return { color: colors.accent, background: colors.accentTint, border: colors.accentMuted };
    case "waiting":
      return { color: colors.warning, background: colors.elevated, border: colors.warning };
    case "expired":
      return { color: colors.textMuted, background: colors.elevated, border: colors.border };
    default:
      return { color: colors.textSecondary, background: colors.elevated, border: colors.border };
  }
}

function StatusChip({ status }: { status: ReferralStatus }) {
  const tone = chipTone(status);
  return (
    <View
      style={{
        alignSelf: "flex-start",
        borderRadius: 999,
        borderWidth: 1,
        borderColor: tone.border,
        backgroundColor: tone.background,
        paddingHorizontal: spacing(2.5),
        paddingVertical: 2,
      }}
    >
      <Text style={{ color: tone.color, fontSize: 12, fontWeight: "700" }}>
        {STATUS_CHIPS[status]}
      </Text>
    </View>
  );
}

function Heading({ icon, text }: { icon: React.ComponentProps<typeof Ionicons>["name"]; text: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
      <Ionicons name={icon} size={20} color={colors.accent} />
      <Title>{text}</Title>
    </View>
  );
}

/** Settings -> Referrals: the whole section, read when it opens. */
export function ReferralsSection() {
  const [page, setPage] = useState<ReferralsPage | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    getReferrals()
      .then((next) => {
        setPage(next);
        setError(null);
      })
      .catch((caught) => setError(friendlyError(caught)));
  }, []);

  /* Again on every visit: a friend may have finished since. */
  useFocusEffect(load);

  if (!page) {
    return error ? (
      <Card>
        <ErrorLine message={error} />
        <Button label="Try again" variant="secondary" onPress={load} />
      </Card>
    ) : (
      <Loading />
    );
  }

  return (
    <>
      <Card>
        <Heading icon="link-outline" text={REFERRALS_LINK_HEADING} />
        <Body>{REFERRALS_LEAD}</Body>
        <Text
          selectable
          style={{
            color: colors.textPrimary,
            fontFamily: "Courier",
            fontSize: 14,
            borderRadius: radius.control,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.elevated,
            paddingHorizontal: spacing(3),
            paddingVertical: spacing(2),
          }}
        >
          {inviteLinkLabel(page.handle)}
        </Text>
        <Button label={REFERRALS_SHARE} onPress={() => shareInvite(page.handle)} />
      </Card>

      <Card>
        <Heading icon="list-outline" text={REFERRALS_HOW_HEADING} />
        {REFERRALS_RULES.map((rule, index) => (
          <View key={rule} style={{ flexDirection: "row", gap: spacing(2) }}>
            <Text style={{ color: colors.textMuted, fontSize: 14, width: 16 }}>{`${index + 1}.`}</Text>
            <Text style={{ flex: 1, color: colors.textSecondary, fontSize: 14, lineHeight: 20 }}>
              {rule}
            </Text>
          </View>
        ))}
      </Card>

      <Card style={{ flexDirection: "row" }}>
        {(
          [
            [REFERRALS_TOTALS.invited, page.totals.invited],
            [REFERRALS_TOTALS.rewarded, page.totals.rewarded],
            [REFERRALS_TOTALS.embers, page.totals.embers],
          ] as const
        ).map(([label, value]) => (
          <View key={label} style={{ flex: 1, alignItems: "center", gap: 2 }}>
            <Text
              style={{
                color: colors.textPrimary,
                fontSize: 24,
                fontWeight: "800",
                fontVariant: ["tabular-nums"],
              }}
            >
              {value.toLocaleString()}
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: 12 }}>{label}</Text>
          </View>
        ))}
      </Card>

      <Card>
        <Heading icon="people-outline" text={REFERRALS_LIST_HEADING} />
        {page.friends.length === 0 ? (
          <>
            <Body>{REFERRALS_EMPTY}</Body>
            <Button label={REFERRALS_SHARE} onPress={() => shareInvite(page.handle)} />
          </>
        ) : (
          page.friends.map((friend, index) => (
            <View
              key={friend.playerId}
              style={{
                flexDirection: "row",
                alignItems: "flex-start",
                gap: spacing(3),
                paddingVertical: spacing(3),
                borderTopWidth: index === 0 ? 0 : 1,
                borderTopColor: colors.border,
              }}
            >
              <PlayerAvatar
                displayName={friend.displayName}
                seed={friend.playerId}
                avatarUrl={friend.avatarUrl}
                size={40}
              />
              <View style={{ flex: 1, minWidth: 0, gap: spacing(1) }}>
                <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing(2) }}>
                  <Text numberOfLines={1} style={{ color: colors.textPrimary, fontWeight: "700", fontSize: 15 }}>
                    {friend.displayName}
                  </Text>
                  <StatusChip status={friend.status} />
                </View>
                <Text style={{ color: colors.textMuted, fontSize: 12 }}>{joinedLabel(friend.joinedAt)}</Text>
                {friend.left ? (
                  <Text style={{ color: colors.textSecondary, fontSize: 14 }}>{friend.left}</Text>
                ) : null}
              </View>
            </View>
          ))
        )}
      </Card>

      {page.inviter ? (
        <Card>
          <Heading icon="gift-outline" text={inviterHeading(page.inviter.displayName)} />
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(3) }}>
            <PlayerAvatar
              displayName={page.inviter.displayName}
              seed={page.inviter.playerId}
              avatarUrl={page.inviter.avatarUrl}
              size={40}
            />
            <View style={{ flex: 1, gap: spacing(1) }}>
              <StatusChip status={page.inviter.status} />
              {ownReferralLines(page.inviter.status, page.inviter.left).map((line) => (
                <Text key={line} style={{ color: colors.textSecondary, fontSize: 14 }}>
                  {line}
                </Text>
              ))}
            </View>
          </View>
        </Card>
      ) : page.addInviterDays > 0 ? (
        <AddInviterCard days={page.addInviterDays} onAdded={load} />
      ) : null}
    </>
  );
}

/** "Were you invited?": type the friend's @handle, inside the first days. */
function AddInviterCard({ days, onAdded }: { days: number; onAdded: () => void }) {
  const [handle, setHandle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);

  return (
    <Card>
      <Heading icon="person-add-outline" text={ADD_INVITER_TITLE} />
      <Body>{`${ADD_INVITER_LINE}. ${addInviterDaysLine(days)}`}</Body>
      {added ? (
        <Text style={{ color: colors.success, fontSize: 14 }}>{added}</Text>
      ) : (
        <>
          <HandleInput
            value={handle}
            onChangeText={(next) => setHandle(handleWhileTyping(next))}
            placeholder={SIGNUP_INVITE_PLACEHOLDER}
            maxLength={HANDLE_MAX + 1}
            accessibilityLabel="Your friend's handle"
          />
          <ErrorLine message={error} />
          <AsyncButton
            label={ADD_INVITER_BUTTON}
            pendingLabel="Adding…"
            disabled={handle.length < 3}
            onPress={async () => {
              setError(null);
              try {
                const answer = await addInviter(handle);
                if (!answer.ok) {
                  setError(answer.message);
                  return;
                }
                setAdded(inviteAddedLine(answer.inviter.displayName));
                onAdded();
              } catch (caught) {
                setError(friendlyError(caught));
              }
            }}
          />
        </>
      )}
    </Card>
  );
}

/* --- The Feed's card ------------------------------------------------ */

/*
 * Closed, remembered on this phone too, per account, as well as on the
 * account itself: a save that failed or a stale /me must never bring the
 * card back (the same lesson as the welcome notes' cf.note-seen).
 */
const popupKey = (playerId: string) => `cf.referral-popup-seen.${playerId}`;
const POPUP_SETTLE_MS = 1500;

async function popupSeenHere(): Promise<boolean> {
  /* Demo mode keeps its own memory and never touches the phone's. */
  if (demoOn()) return false;
  try {
    const playerId = await cachedPlayerId();
    return playerId ? (await AsyncStorage.getItem(popupKey(playerId))) === "1" : false;
  } catch {
    return false;
  }
}

async function rememberPopupSeen(): Promise<void> {
  if (demoOn()) {
    await markReferralPopupSeen().catch(() => {});
    return;
  }
  try {
    const playerId = await cachedPlayerId();
    if (playerId) await AsyncStorage.setItem(popupKey(playerId), "1");
  } catch {
    /* The account's copy still counts. */
  }
  await markReferralPopupSeen().catch(() => {});
}

/**
 * "Know other collectors?" on the Feed, once. `owed` is /me's
 * `referralPopup`; the Feed passes false while the founder's note or
 * the + spotlight is up, so it never stacks on either. Invite friends
 * opens Settings -> Referrals; either button closes it for good.
 */
export function ReferralPopupOnFeed({
  owed,
  focused,
  onInvite,
}: {
  owed: boolean;
  focused: boolean;
  onInvite: () => void;
}) {
  const [closed, setClosed] = useState(false);
  /* Null while the phone is asked; true closes it quietly. */
  const [seenHere, setSeenHere] = useState<boolean | null>(null);

  useEffect(() => {
    if (!owed) return;
    let live = true;
    /*
     * A moment after the Feed settles, not at once: the founder's note
     * and the + spotlight are read in the same breath, and either one
     * turns `owed` off before this has drawn anything.
     */
    const timer = setTimeout(() => {
      void popupSeenHere().then((seen) => {
        if (!live) return;
        /* Owed afresh (demo mode's "show it again"): a new chance. */
        setClosed(false);
        setSeenHere(seen);
        /* Shown again by a stale server: tell it once more. */
        if (seen) void markReferralPopupSeen().catch(() => {});
      });
    }, POPUP_SETTLE_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [owed]);

  const close = () => {
    setClosed(true);
    void rememberPopupSeen();
  };

  const visible = owed && focused && seenHere === false && !closed;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <FloatBackdrop />
      <Pressable
        onPress={close}
        accessibilityLabel="Close"
        style={{ flex: 1, justifyContent: "center", paddingHorizontal: spacing(6) }}
      >
        {/* Taps on the card stay on the card. */}
        <Pressable
          onPress={() => {}}
          style={{
            alignItems: "center",
            gap: spacing(4),
            borderRadius: radius.panel,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            paddingHorizontal: spacing(6),
            paddingTop: spacing(7),
            paddingBottom: spacing(6),
          }}
        >
          <View
            style={{
              width: 64,
              height: 64,
              borderRadius: 32,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: colors.accentTint,
              borderWidth: 1,
              borderColor: colors.accentMuted,
            }}
          >
            <Ionicons name="people" size={30} color={colors.accent} />
          </View>
          <Text style={{ color: colors.textPrimary, fontSize: 22, fontWeight: "800", textAlign: "center" }}>
            {POPUP_TITLE}
          </Text>
          <Text style={{ color: colors.textSecondary, fontSize: 15, lineHeight: 21, textAlign: "center" }}>
            {POPUP_BODY}
          </Text>
          <View style={{ alignSelf: "stretch" }}>
            <Button
              label={POPUP_GO}
              onPress={() => {
                close();
                onInvite();
              }}
            />
          </View>
          <Pressable onPress={close} hitSlop={8} accessibilityRole="button">
            <Muted>{POPUP_LATER}</Muted>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
