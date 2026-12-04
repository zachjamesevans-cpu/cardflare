import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import type { TradeOfferLine } from "./api";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SheetBackdrop } from "./action-menu";
import { SwipeToClose } from "./sheet-swipe";
import {
  offerErrorMessage,
  offerItemsOnPost,
  type OfferItem,
  type OfferOutcome,
} from "./api";
import { cardsLabel, printingLabel } from "./flare-copy";
import { offerFailureMessage, selectionSummary } from "./offer-copy";
import { CardRail, STRIP_TILE } from "./flare-deck-pager";
import {
  HAVE_IT_COPY,
  haveItSend,
  haveItSent,
  haveItTitle,
  OFFER_EMPTY_LINE,
  shortList,
  REMOVE_FROM_OFFER,
} from "./offer-message";
import { QuantityBadge } from "./quantity-badge";
import { lineOf, noteFaces } from "./chat-pick";
import { OwnBinderPicker, PlusTile, useOfferExtras } from "./offer-plus";
import { Stepper } from "./stepper";
import { colors, radius, spacing } from "./theme";
import {
  AsyncButton,
  Button,
  CardImage,
  ErrorLine,
  Input,
  Muted,
  OfferCardViewer,
  SheetClose,
  Title,
} from "./ui";

/** One line of the offer being reviewed: a card on the post, and how many. */
export interface OfferReviewLine {
  flareId: string;
  name: string;
  /** The art down the left of the line; the empty frame without it. */
  imageUrl?: string | null;
  /** The printing asked for; "Any printing" without one. */
  printingLabel?: string | null;
  quantity: number;
  /** The most the line allows: what the post still wants of the card. */
  max: number;
}

/**
 * THE REVIEW IS WHERE AN OFFER IS SENT, AND THE ONLY PLACE.
 *
 * The founder, on the card viewer: "the actual commitment should
 * happen later when the user presses 'Send Offer' from the review
 * screen." So the full-list sheet and the viewer both build a list of
 * cards and hand it here, and here is the one note field, the one
 * "Send offer" button, and the one "Sending…" that follows the server.
 *
 * The send goes through `send` when a screen hands one (the Feed's
 * post ref, which reloads the Feed behind the result) and through the
 * post's own door otherwise. Either way it is ONE call with every
 * line, so the poster gets one notice that counts the cards.
 *
 * THE REVIEW IS ALSO WHERE THE NUMBER IS RAISED. The audit of
 * 2026-10-02: "Viewer offers always send 1 copy... The review shows
 * '1 copy' as plain text, with no stepper." So every line has the
 * app's one Stepper, capped at what the line allows, and a Remove,
 * and the summary under them reads "2 cards · 3 copies". The caller
 * owns the picks and hears every change through `onChange`. Since
 * build 122 both live in the full card view a tap on a card opens, and
 * taking the last card out leaves the review up with Send disabled and
 * one line saying why, so a slip is one tap from undone in the list.
 */
export function OfferReviewSheet({
  postId,
  posterName,
  lines,
  onChange,
  onSent,
  onClose,
  onBack,
  send,
  sendLabel,
  notePlaceholder = "A note, like where you will be (optional)",
  failure = offerErrorMessage,
  addFromBinders = false,
  termsNote = null,
}: {
  postId: string;
  posterName: string;
  lines: OfferReviewLine[];
  /** A line's count was changed, or, at 0, the line was removed. */
  onChange: (flareId: string, quantity: number) => void;
  /**
   * The server answered: how many it took and the flareIds it would
   * not. The caller marks its cards from this, and may close the
   * review at once (the viewer does: its strip is the confirmation).
   */
  onSent: (outcome: OfferOutcome) => void;
  /** Leave the review for good: the X, and "Done" once sent. */
  onClose: () => void;
  /** "Back", before anything is sent. The X's close when not given. */
  onBack?: () => void;
  /** The door the offer goes through; the post's own when not given. */
  send?: (
    items: OfferItem[],
    message: string,
    /** Cards of yours from the row's "+", carried by the same offer. */
    give?: TradeOfferLine[],
  ) => Promise<OfferOutcome>;
  /*
   * The words, where the offer is not on a Flare. An offer on a trade
   * binder says the website's BINDER_OFFER_COPY.send and its note
   * placeholder, and its refusals in the binder's own sentences. Left
   * out, every Flare path reads exactly as it always has.
   */
  /** The send button's label. */
  sendLabel?: string;
  /** The note field's placeholder. */
  notePlaceholder?: string;
  /** A refusal, in words. `offerErrorMessage` when not given. */
  failure?: (caught: unknown) => string;
  /**
   * The row's "+" (2026-12-03): cards from your binders, carried by this
   * same offer (offer-plus.tsx). A binder offer only: a Flare's "I have
   * it" names just the cards it asks for (founder, 2026-12-03). No "+"
   * without it.
   */
  addFromBinders?: boolean;
  /** "Maya wants cash for these." (offer-message.ts flareTermsNote). */
  termsNote?: string | null;
}) {
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<string | null>(null);
  /* The card open in the full view, by its place in the row. */
  const [viewing, setViewing] = useState<number | null>(null);

  /*
   * A Flare's sheet speaks "I have it" (2026-12-03): "Let Maya know",
   * "Send to Maya". A binder's hands in its own send label and stays an
   * offer.
   */
  const haveIt = sendLabel === undefined;
  const nameOf = (flareId: string) =>
    lines.find((line) => line.flareId === flareId)?.name ?? "one card";
  /* The cards the "+" added from your binders. */
  const more = useOfferExtras();
  const [picking, setPicking] = useState(false);
  const extras = more.extras;
  const copies =
    lines.reduce((sum, line) => sum + line.quantity, 0) +
    extras.reduce((sum, card) => sum + card.quantity, 0);
  const total = lines.length + extras.length;

  const submit = async () => {
    setError(null);
    const items = lines.map((line) => ({
      flareId: line.flareId,
      quantity: line.quantity,
    }));
    try {
      /* One offer: the cards asked for and the ones the "+" added. */
      const give = extras.map(lineOf);
      noteFaces(extras);
      const result = send
        ? await send(items, message.trim(), give)
        : await offerItemsOnPost(postId, items, message.trim());
      const refused = result.refused ?? [];
      let offered = result.offered ?? items.length - refused.length;
      if (offered === 0) {
        setError(offerFailureMessage("nothing-left"));
        return;
      }
      offered += extras.length;
      more.clear();
      /* "I have it" on a Flare (2026-12-03); a binder's is an offer. */
      const said = haveIt ? `${haveItSent(posterName)}.` : `Offered ${cardsLabel(offered)}.`;
      setOutcome(
        refused.length > 0
          ? `${said} Not taken: ${refused.map(nameOf).join(", ")}.`
          : haveIt
            ? said
            : `${said} ${posterName} can see your name.`,
      );
      onSent({ offered, refused });
    } catch (caught) {
      setError(failure(caught));
    }
  };

  return (
    /* Fade, not slide: a sliding Modal carries its backdrop up with it,
       which was the black wall the founder saw. */
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <SheetBackdrop />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <Pressable onPress={onClose} style={{ flex: 1, justifyContent: "flex-end" }}>
          {/* Left edge or a pull down from the title row closes it
              (src/sheet-swipe.tsx), and it claims its own taps. */}
          <SwipeToClose
            onClose={onClose}
            style={{
              backgroundColor: colors.surface,
              borderTopLeftRadius: radius.panel,
              borderTopRightRadius: radius.panel,
              borderWidth: 1,
              borderColor: colors.border,
              padding: spacing(4),
              paddingBottom: spacing(4) + insets.bottom,
              gap: spacing(3),
              maxHeight: "88%",
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: spacing(2),
              }}
            >
              <Title>
                {outcome ? "Sent" : haveIt ? haveItTitle(posterName) : "Your offer"}
              </Title>
              <SheetClose onPress={onClose} />
            </View>
            {/* What the poster will take, said before you send
                (2026-12-03). Only when cash is in it. */}
            {termsNote && !outcome ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(1.5) }}>
                <Ionicons name="cash-outline" size={15} color={colors.textSecondary} />
                <Text style={{ flex: 1, color: colors.textSecondary, fontSize: 14 }}>
                  {termsNote}
                </Text>
              </View>
            ) : null}

            {outcome ? (
              <>
                <Muted>{outcome}</Muted>
                <Button label="Done" onPress={onClose} />
              </>
            ) : (
              <>
                {/*
                 * THE CARDS, AS THE FEED'S ROW (founder, build 122).
                 *
                 * This was a column of wide rows, one per card, so two
                 * cards scrolled the sheet, and the scroll took the
                 * keyboard down mid-note. Now it is the Flare strip's
                 * rail: one row of compact cards whatever the count, the
                 * sheet's height fixed, and a sideways swipe that leaves
                 * the keyboard up. No words under the cards; a tap opens
                 * the full view, where the count is raised and a card is
                 * taken out.
                 */}
                {/* "Also have": the cards the "+" added, named over the row. */}
                {extras.length > 0 ? (
                  <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
                    {`${HAVE_IT_COPY.alsoHave}: ${shortList(extras.map((card) => card.name))}`}
                  </Text>
                ) : null}
                {total > 0 || addFromBinders ? (
                  <CardRail bleed={spacing(4)}>
                    {lines.map((line, index) => (
                      <View key={line.flareId} style={{ width: STRIP_TILE }}>
                        <CardImage
                          imageUrl={line.imageUrl ?? null}
                          width={STRIP_TILE}
                          name={line.name}
                          cardNumber=""
                          caption={line.printingLabel ?? null}
                          onTap={() => setViewing(index)}
                          onLongPress={() => setViewing(index)}
                        />
                        <QuantityBadge
                          quantity={line.quantity}
                          size="md"
                          style={{ position: "absolute", top: 4, left: 4 }}
                        />
                      </View>
                    ))}
                    {extras.map((card, index) => (
                      <View key={card.key} style={{ width: STRIP_TILE }}>
                        <CardImage
                          imageUrl={card.imageUrl}
                          width={STRIP_TILE}
                          name={card.name}
                          cardNumber=""
                          onTap={() => setViewing(lines.length + index)}
                          onLongPress={() => setViewing(lines.length + index)}
                        />
                        <QuantityBadge
                          quantity={card.quantity}
                          size="md"
                          style={{ position: "absolute", top: 4, left: 4 }}
                        />
                      </View>
                    ))}
                    {addFromBinders ? (
                      <PlusTile width={STRIP_TILE} onPress={() => setPicking(true)} />
                    ) : null}
                  </CardRail>
                ) : (
                  <Text style={{ color: colors.textSecondary, fontSize: 14 }}>
                    {OFFER_EMPTY_LINE}
                  </Text>
                )}
                {viewing !== null ? (
                  <OfferCardViewer
                    cards={[
                      ...lines.map((line) => ({
                        key: line.flareId,
                        imageUrl: line.imageUrl ?? null,
                        name: line.name,
                        caption: printingLabel(line.printingLabel),
                      })),
                      ...extras.map((card) => ({
                        key: card.key,
                        imageUrl: card.imageUrl,
                        name: card.name,
                        caption: card.number,
                      })),
                    ]}
                    index={viewing}
                    onClose={() => setViewing(null)}
                    onRemove={(key) =>
                      more.isPicked(key) ? more.remove(key) : onChange(key, 0)
                    }
                    removeLabel={REMOVE_FROM_OFFER}
                    below={(flareId) => {
                      const extra = extras.find((card) => card.key === flareId);
                      if (extra) {
                        return extra.max > 1 ? (
                          <Stepper
                            value={extra.quantity}
                            min={1}
                            max={extra.max}
                            onChange={(value) => more.setQuantity(extra.key, value)}
                            label={`copies of ${extra.name}`}
                          />
                        ) : null;
                      }
                      const line = lines.find((entry) => entry.flareId === flareId);
                      if (!line || line.max <= 1) return null;
                      return (
                        <Stepper
                          value={line.quantity}
                          min={1}
                          max={Math.max(1, line.max)}
                          onChange={(value) => onChange(line.flareId, value)}
                          label={`copies of ${line.name} you have`}
                        />
                      );
                    }}
                  />
                ) : null}
                {/* "2 cards · 3 copies": no "selected", so it fits a
                    phone's width on one line. */}
                {total > 0 ? (
                  <Text
                    style={{ color: colors.textPrimary, fontSize: 13, fontWeight: "600" }}
                  >
                    {selectionSummary(total, copies)}
                  </Text>
                ) : null}
                <Input
                  value={message}
                  onChangeText={setMessage}
                  placeholder={notePlaceholder}
                  maxLength={280}
                  multiline
                  style={{ minHeight: 64, textAlignVertical: "top" }}
                />
                <View style={{ flexDirection: "row", gap: spacing(2) }}>
                  {/* Dimmed while empty: the app's primary button does
                      not look disabled on its own. */}
                  <View style={{ flex: 1, opacity: lines.length === 0 ? 0.4 : 1 }}>
                    <AsyncButton
                      label={sendLabel ?? haveItSend(posterName)}
                      pendingLabel="Sending…"
                      disabled={lines.length === 0}
                      onPress={submit}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Button
                      label="Back"
                      variant="secondary"
                      onPress={onBack ?? onClose}
                    />
                  </View>
                </View>
                <ErrorLine message={error} />
              </>
            )}
          </SwipeToClose>
        </Pressable>
      </KeyboardAvoidingView>
      <OwnBinderPicker
        visible={picking}
        isPicked={more.isPicked}
        onPick={more.toggle}
        count={extras.length}
        onClose={() => setPicking(false)}
      />
    </Modal>
  );
}
