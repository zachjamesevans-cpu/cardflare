import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { MatchCard } from "../api";
import {
  type Proposal,
  type ProposalLine,
  STATUS_WORDS,
  cashLine,
  proposalActions,
  proposalWith,
  saveProposal,
} from "../lab/lab-proposals";
import { RemoteImage } from "../remote-image";
import { colors, gutter, radius, spacing } from "../theme";
import { Tap } from "../ui";

/**
 * A STRUCTURED TRADE PROPOSAL (experiment "proposals"), on this phone
 * only: src/lab/lab-proposals.ts says why and what it never touches.
 * Both sides with quantities, an optional cash difference, a note, and
 * the lifecycle - Propose, then Accept / Counter / Decline, then Mark
 * completed - all played on one phone so the flow can be felt.
 */
export function LabProposalScreen({
  playerId,
  name,
  get,
  give,
}: {
  playerId: string;
  name: string;
  get: MatchCard[];
  give: MatchCard[];
}) {
  const insets = useSafeAreaInsets();
  const first = name.split(" ")[0];
  const [proposal, setProposal] = useState<Proposal>(() => ({
    id: `lab-${playerId}-${Date.now()}`,
    playerId,
    name,
    get: get.map((card) => ({ card, quantity: 1 })),
    give: give.map((card) => ({ card, quantity: 1 })),
    cash: 0,
    note: "",
    status: "draft",
    round: 1,
    updatedAt: new Date().toISOString(),
  }));
  const [cashText, setCashText] = useState("");

  /* An open proposal with this player picks up where it was, unless
     cards were chosen just now. */
  useEffect(() => {
    if (get.length || give.length) return;
    void proposalWith(playerId).then((open) => {
      if (open) {
        setProposal(open);
        setCashText(open.cash ? String(Math.abs(open.cash)) : "");
      }
    });
  }, [playerId, get.length, give.length]);

  const editable = proposal.status === "draft" || proposal.status === "countered";
  const update = (next: Partial<Proposal>) => setProposal((current) => ({ ...current, ...next }));
  const setQty = (side: "get" | "give", cardId: string, quantity: number) =>
    update({
      [side]: proposal[side]
        .map((line) => (line.card.cardId === cardId ? { ...line, quantity } : line))
        .filter((line) => line.quantity > 0),
    });

  const act = (action: ReturnType<typeof proposalActions>[number]) => {
    const status =
      action === "send"
        ? "sent"
        : action === "accept"
          ? "accepted"
          : action === "counter"
            ? "countered"
            : action === "decline"
              ? "declined"
              : "completed";
    const next = { ...proposal, status, round: action === "counter" ? proposal.round + 1 : proposal.round } as Proposal;
    setProposal(next);
    void saveProposal(next);
  };

  const who = (sign: 1 | -1) => {
    const amount = Math.max(0, Math.min(9999, parseInt(cashText || "0", 10) || 0));
    update({ cash: sign * amount });
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: gutter, gap: spacing(5), paddingBottom: spacing(40) }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
          <View
            style={{
              paddingHorizontal: spacing(2.5),
              paddingVertical: 4,
              borderRadius: 999,
              backgroundColor: colors.accentTint,
            }}
          >
            <Text style={{ color: colors.accent, fontSize: 12, fontWeight: "800" }}>
              {`${STATUS_WORDS[proposal.status]}${proposal.round > 1 ? ` · round ${proposal.round}` : ""}`}
            </Text>
          </View>
          <Text style={{ flex: 1, color: colors.textMuted, fontSize: 12 }}>
            Prototype: stays on this phone, nothing is sent
          </Text>
        </View>

        <Side title={`You get from ${first}`} lines={proposal.get} editable={editable} onQty={(id, q) => setQty("get", id, q)} />
        <Side title={`You give ${first}`} lines={proposal.give} editable={editable} onQty={(id, q) => setQty("give", id, q)} />

        <View style={{ gap: spacing(2) }}>
          <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "800" }}>Cash difference</Text>
          {editable ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
              <View
                style={{
                  width: 96,
                  height: 40,
                  flexDirection: "row",
                  alignItems: "center",
                  paddingHorizontal: spacing(3),
                  borderRadius: radius.control,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.surface,
                }}
              >
                <Text style={{ color: colors.textMuted, fontSize: 15 }}>$</Text>
                <TextInput
                  value={cashText}
                  onChangeText={(text) => setCashText(text.replace(/[^0-9]/g, "").slice(0, 4))}
                  onEndEditing={() => who(proposal.cash < 0 ? -1 : 1)}
                  keyboardType="number-pad"
                  placeholder="0"
                  placeholderTextColor={colors.textMuted}
                  accessibilityLabel="Cash difference in dollars"
                  style={{ flex: 1, color: colors.textPrimary, fontSize: 15, marginLeft: 4 }}
                />
              </View>
              <Choice label="I add" on={proposal.cash > 0} onPress={() => who(1)} />
              <Choice label={`${first} adds`} on={proposal.cash < 0} onPress={() => who(-1)} />
            </View>
          ) : (
            <Text style={{ color: colors.textSecondary, fontSize: 14 }}>
              {cashLine(proposal.cash, name) ?? "None"}
            </Text>
          )}
        </View>

        <View style={{ gap: spacing(2) }}>
          <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "800" }}>Note</Text>
          <TextInput
            value={proposal.note}
            editable={editable}
            onChangeText={(note) => update({ note: note.slice(0, 500) })}
            placeholder="Condition, where to meet, anything else"
            placeholderTextColor={colors.textMuted}
            multiline
            style={{
              minHeight: 72,
              color: colors.textPrimary,
              fontSize: 14,
              padding: spacing(3),
              borderRadius: radius.control,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.surface,
              textAlignVertical: "top",
            }}
          />
        </View>
      </ScrollView>

      <View
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          flexDirection: "row",
          gap: spacing(2),
          paddingHorizontal: gutter,
          paddingTop: spacing(3),
          paddingBottom: insets.bottom + spacing(3),
          borderTopWidth: 1,
          borderTopColor: colors.border,
          backgroundColor: colors.canvas,
        }}
      >
        {proposalActions(proposal.status).map((action, index, all) => (
          <Tap
            key={action}
            onPress={() => act(action)}
            disabled={action === "send" && proposal.get.length + proposal.give.length === 0}
            accessibilityRole="button"
            style={{
              flex: 1,
              height: 48,
              borderRadius: 999,
              alignItems: "center",
              justifyContent: "center",
              borderWidth: index === all.length - 1 && all.length > 1 ? 1 : 0,
              borderColor: colors.borderStrong,
              backgroundColor:
                action === "decline" ? colors.surface : index === 0 ? colors.accent : colors.surface,
            }}
          >
            <Text
              style={{
                color: index === 0 && action !== "decline" ? colors.accentContrast : colors.textPrimary,
                fontSize: 15,
                fontWeight: "800",
              }}
            >
              {action === "send"
                ? `Propose to ${first}`
                : action === "complete"
                  ? "Mark completed"
                  : action[0].toUpperCase() + action.slice(1)}
            </Text>
          </Tap>
        ))}
        {proposalActions(proposal.status).length === 0 ? (
          <Text style={{ flex: 1, textAlign: "center", color: colors.textSecondary, fontSize: 14 }}>
            {proposal.status === "completed" ? "Trade marked completed." : "Proposal declined."}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function Choice({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Tap
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={{
        height: 40,
        justifyContent: "center",
        paddingHorizontal: spacing(3),
        borderRadius: 999,
        borderWidth: 1,
        borderColor: on ? colors.accent : colors.border,
        backgroundColor: on ? colors.accentTint : colors.surface,
      }}
    >
      <Text style={{ color: on ? colors.accent : colors.textSecondary, fontSize: 13, fontWeight: "700" }}>
        {label}
      </Text>
    </Tap>
  );
}

function Side({
  title,
  lines,
  editable,
  onQty,
}: {
  title: string;
  lines: ProposalLine[];
  editable: boolean;
  onQty: (cardId: string, quantity: number) => void;
}) {
  return (
    <View style={{ gap: spacing(2) }}>
      <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "800" }}>{title}</Text>
      {lines.length === 0 ? (
        <Text style={{ color: colors.textMuted, fontSize: 13 }}>Nothing on this side.</Text>
      ) : (
        lines.map((line) => (
          <View
            key={line.card.cardId}
            style={{ flexDirection: "row", alignItems: "center", gap: spacing(3) }}
          >
            <RemoteImage uri={line.card.imageUrl} contentFit="contain" style={{ width: 36, height: 50, borderRadius: 3 }} />
            <Text numberOfLines={2} style={{ flex: 1, color: colors.textPrimary, fontSize: 14, fontWeight: "600" }}>
              {line.card.name}
            </Text>
            {editable ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(1) }}>
                <Step icon="remove" label={`One fewer ${line.card.name}`} onPress={() => onQty(line.card.cardId, line.quantity - 1)} />
                <Text style={{ minWidth: 22, textAlign: "center", color: colors.textPrimary, fontSize: 15, fontWeight: "700" }}>
                  {line.quantity}
                </Text>
                <Step icon="add" label={`One more ${line.card.name}`} onPress={() => onQty(line.card.cardId, Math.min(99, line.quantity + 1))} />
              </View>
            ) : (
              <Text style={{ color: colors.textSecondary, fontSize: 14 }}>{`×${line.quantity}`}</Text>
            )}
          </View>
        ))
      )}
    </View>
  );
}

function Step({ icon, label, onPress }: { icon: "add" | "remove"; label: string; onPress: () => void }) {
  return (
    <Tap
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={{
        width: 32,
        height: 32,
        borderRadius: 16,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
      }}
    >
      <Ionicons name={icon} size={16} color={colors.textPrimary} />
    </Tap>
  );
}
