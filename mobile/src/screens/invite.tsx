import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";

import type { StackParams } from "../../App";
import { addInviter, friendlyError, getInvite, storedAccessToken, type InviteView } from "../api";
import { formatHandle } from "../handle";
import { setPendingInvite } from "../invite-link";
import { PlayerAvatar } from "../player-avatar";
import {
  INVITE_ALREADY_THEIRS,
  INVITE_CREATE,
  INVITE_GENERIC_BODY,
  INVITE_GENERIC_TITLE,
  REWARD_LINE,
  inviteAddButton,
  inviteAddedLine,
  inviteCardTitle,
  inviteEnterLine,
  inviterRefusalLine,
} from "../referral-rules";
import { colors, gutter, spacing } from "../theme";
import { AsyncButton, Body, Button, Card, ErrorLine, Muted } from "../ui";

type Nav = NativeStackNavigationProp<StackParams>;

/**
 * An invite link opened in the app (cardflare.gg/i/<handle>, the
 * apple-app-site-association file claims /i/*): "<Name> invited you"
 * and what you both get. Signed out, Create account opens sign-up with
 * the inviter filled in. Signed in and still able to (a new account, no
 * inviter yet, not yourself), one button adds them; otherwise it says
 * why it cannot. The website's /i/<handle> says the same.
 */
export function InviteScreen({ handle }: { handle: string }) {
  const navigation = useNavigation<Nav>();
  const [view, setView] = useState<InviteView | null>(null);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const [added, setAdded] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void Promise.all([getInvite(handle), storedAccessToken()])
      .then(([answer, token]) => {
        if (!live) return;
        setView(answer);
        setSignedIn(Boolean(token));
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [handle]);

  const inviter = view?.inviter ?? null;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.canvas }}
      contentContainerStyle={{ padding: gutter, paddingTop: spacing(8), gap: spacing(3) }}
    >
      {failed ? <ErrorLine message="Could not load this invite. Try again in a moment." /> : null}
      {!view && !failed ? <ActivityIndicator color={colors.accent} /> : null}

      {view && !inviter ? (
        <Card>
          <Text style={{ color: colors.textPrimary, fontSize: 22, fontWeight: "800" }}>
            {INVITE_GENERIC_TITLE}
          </Text>
          <Body>{INVITE_GENERIC_BODY}</Body>
          <Button label="Done" variant="secondary" onPress={() => navigation.goBack()} />
        </Card>
      ) : null}

      {inviter ? (
        <Card style={{ alignItems: "center", gap: spacing(3) }}>
          <PlayerAvatar
            displayName={inviter.displayName}
            seed={inviter.playerId}
            avatarUrl={inviter.avatarUrl}
            size={80}
          />
          <View style={{ alignItems: "center", gap: spacing(1) }}>
            <Text
              style={{
                color: colors.textPrimary,
                fontSize: 22,
                fontWeight: "800",
                textAlign: "center",
              }}
            >
              {inviteCardTitle(inviter.displayName)}
            </Text>
            <Muted>{formatHandle(inviter.handle)}</Muted>
          </View>
          <Text style={{ color: colors.textSecondary, fontSize: 15, textAlign: "center" }}>
            {REWARD_LINE}
          </Text>

          <View style={{ alignSelf: "stretch", gap: spacing(2) }}>
            {signedIn === false ? (
              <>
                <Muted>{inviteEnterLine(inviter.handle)}</Muted>
                <Button
                  label={INVITE_CREATE}
                  onPress={() => {
                    /* Sign-up reads it and fills the field in. */
                    setPendingInvite(inviter.handle);
                    navigation.navigate("CreateAccount");
                  }}
                />
              </>
            ) : added ? (
              <>
                <Text style={{ color: colors.success, fontSize: 15, textAlign: "center" }}>
                  {added}
                </Text>
                <Button label="Done" variant="secondary" onPress={() => navigation.goBack()} />
              </>
            ) : view?.viewer?.alreadyTheirs ? (
              <Text style={{ color: colors.success, fontSize: 15, textAlign: "center" }}>
                {INVITE_ALREADY_THEIRS}
              </Text>
            ) : view?.viewer?.refusal ? (
              <Text style={{ color: colors.textSecondary, fontSize: 15, textAlign: "center" }}>
                {inviterRefusalLine(view.viewer.refusal)}
              </Text>
            ) : view?.viewer ? (
              <>
                <ErrorLine message={error} />
                <AsyncButton
                  label={inviteAddButton(inviter.displayName)}
                  pendingLabel="Adding…"
                  onPress={async () => {
                    setError(null);
                    try {
                      const answer = await addInviter(inviter.handle);
                      if (!answer.ok) {
                        setError(answer.message);
                        return;
                      }
                      setAdded(inviteAddedLine(answer.inviter.displayName));
                    } catch (caught) {
                      setError(friendlyError(caught));
                    }
                  }}
                />
              </>
            ) : null}
          </View>
        </Card>
      ) : null}
    </ScrollView>
  );
}
