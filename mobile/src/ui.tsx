import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import type { TradeOfferLine } from "./api";
import { BlurView } from "expo-blur";
import * as Haptics from "expo-haptics";
import {
  useEffect,
  useRef,
  useState,
  type PropsWithChildren,
  type ReactNode,
} from "react";
import {
  type AccessibilityRole,
  type AccessibilityState,
  ActivityIndicator,
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  type PressableProps,
  ScrollView,
  type ScrollViewProps,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from "react-native";

import type { OfferItem, OfferOutcome } from "./api";
import { BINDER_OFFER_COPY } from "./binder-offer-copy";
import { getFoilKit } from "./foil";
import { listOf, reviewLabel } from "./offer-copy";
/* A cycle, knowingly: the review sheet is built from these primitives
   and the viewer opens it. Both only touch the other inside a render,
   never while the modules load, which is what makes a cycle safe. */
import { OfferReviewSheet } from "./offer-review-sheet";
import { flareTerms, flareTermsNote, HAVE_IT_COPY, haveItSent } from "./offer-message";
/* Stepper reads Tap from here; both are only touched at render, so the
   loop between the two modules is safe. */
import { Stepper } from "./stepper";
import { RemoteImage } from "./remote-image";

import { youHaveLabel } from "./held-label";
import { MARK_IT_DONE } from "./room-view";
import {
  CARD_NOTE_LABEL,
  CARD_NOTE_MAX,
  CARD_NOTE_PLACEHOLDER,
} from "./card-note";
import { colors, CONTROL_HEIGHT, radius, spacing } from "./theme";
import { SLAB_GRADERS, SLAB_GRADES, slabTag, type Slab } from "./slab";

/** The handful of primitives every screen shares, in the site's skin. */

/**
 * A Pressable that is ALSO the animated view, rather than wrapping one.
 *
 * It used to be `<Pressable><Animated.View style={style}>`, and that
 * cost three bugs before it was understood. The Pressable was the flex
 * child; `style` went to the view INSIDE it. So `flex: 1` sized a view
 * within a Pressable that had already shrunk to its content, `margin`
 * pushed the content off its own background, and every one of those
 * typechecked perfectly and looked wrong only to somebody who opened
 * the app. The filter row spent a while at half the width of the
 * screen for exactly this reason.
 *
 * Animating the Pressable itself means there is only ONE element, so
 * there is no longer an inside for a style to land in by mistake.
 * `tests/unit/app-tap.test.ts` fails if the wrapper comes back.
 *
 * A `transform` passed in is still overridden - the press scale owns
 * that slot.
 */
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * Every touchable in the app, and how touching feels.
 *
 * A finger landing squeezes the control down a hair, instantly; letting
 * go springs it back with a little overshoot, and the tap itself lands a
 * light haptic tick. That squeeze-and-pop is what makes a button read as
 * a physical thing rather than a picture of one — the founder named
 * Instagram as the reference, and this is the same recipe.
 *
 * The haptic fires on the completed tap, not on touch-down: a thumb
 * starting a scroll brushes controls constantly, and a phone that buzzes
 * while scrolling teaches people to stop trusting the buzz.
 */
export function Tap({
  onPress,
  onLongPress,
  disabled = false,
  hitSlop,
  style,
  accessibilityLabel,
  accessibilityRole = "button",
  accessibilityState,
  accessibilityActions,
  onAccessibilityAction,
  children,
}: PropsWithChildren<{
  onPress?: () => void;
  /** Held rather than tapped - how the card tray enters reorder mode. */
  onLongPress?: () => void;
  disabled?: boolean;
  hitSlop?: number;
  style?: StyleProp<ViewStyle>;
  /** For taps whose only content is a glyph - a "?" names nothing. */
  accessibilityLabel?: string;
  /**
   * What VoiceOver calls it. A button unless said otherwise: every Tap
   * does something when pressed, and one that is announced as plain
   * text is one a VoiceOver user does not know to double-tap.
   */
  accessibilityRole?: AccessibilityRole;
  accessibilityState?: AccessibilityState;
  /** A second thing it does, for VoiceOver: the store banner's Not now. */
  accessibilityActions?: PressableProps["accessibilityActions"];
  onAccessibilityAction?: PressableProps["onAccessibilityAction"];
}>) {
  const scale = useRef(new Animated.Value(1)).current;

  return (
    <AnimatedPressable
      onPress={() => {
        if (!onPress) return;
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        onPress();
      }}
      onLongPress={
        onLongPress
          ? () => {
              /* A firmer tick than a tap: something has changed mode,
                 not just been pressed. */
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
              onLongPress();
            }
          : undefined
      }
      disabled={disabled}
      hitSlop={hitSlop}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={
        disabled ? { ...accessibilityState, disabled: true } : accessibilityState
      }
      accessibilityActions={accessibilityActions}
      onAccessibilityAction={onAccessibilityAction}
      onPressIn={() => {
        Animated.spring(scale, {
          toValue: 0.95,
          speed: 60,
          bounciness: 0,
          useNativeDriver: true,
        }).start();
      }}
      onPressOut={() => {
        Animated.spring(scale, {
          toValue: 1,
          speed: 25,
          bounciness: 12,
          useNativeDriver: true,
        }).start();
      }}
      style={[style, { transform: [{ scale }] }]}
    >
      {children}
    </AnimatedPressable>
  );
}

/**
 * The X in a sheet's top corner, the same on every sheet.
 *
 * Each sheet used to draw its own: a 22pt glyph with no slop on some,
 * 8pt on others, muted on one and secondary on the next. This is one
 * 44pt box (Apple's minimum) with the glyph in the middle, pulled back
 * by the box's own padding so the glyph still lands where it always
 * did and the sheet's title row does not grow.
 */
export function SheetClose({
  onPress,
  label = "Close",
}: {
  onPress: () => void;
  label?: string;
}) {
  return (
    <Tap
      onPress={onPress}
      accessibilityLabel={label}
      style={{
        width: 44,
        height: 44,
        marginVertical: -11,
        marginRight: -11,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Ionicons name="close" size={22} color={colors.textSecondary} />
    </Tap>
  );
}

/**
 * Card art at trading-card proportions (63×88), sized by width — and,
 * like the website's thumbnails, tappable to see the card at a readable
 * size: name, number and version on top, tap anywhere to put it away.
 * A card without provider art gets an honest empty frame, and an empty
 * frame promises no bigger picture, so it does not open one.
 */
/**
 * One card as the large view draws it - the app's copy of the website's
 * `ZoomCard`, so a shelf can be handed over in one array.
 */
/**
 * How much of each neighbour shows beside the card being read, and the
 * air between them. Small on purpose: the point is a hint that there is
 * more to the left and right, not a three-up gallery.
 */
/**
 * Hand touches to the cards immediately.
 *
 * iOS holds a touch back to decide whether it is the start of a scroll,
 * and a tap that ends inside that window never reaches the card at all -
 * which is exactly what happened: the dismiss did nothing until this was
 * set. Safe to turn off, because whether a gesture was a drag is
 * answered by the rail's own `onScrollBeginDrag`, not by whether the
 * press got cancelled.
 *
 * Spread through a cast because `delaysContentTouches` is not in React
 * Native 0.81's TypeScript surface for ScrollView. It is still read
 * natively - RCTScrollView.m - and the behaviour changed the moment it
 * was passed, so the prop is real and only the typing is missing.
 */
const IMMEDIATE_TOUCHES = {
  delaysContentTouches: false,
} as unknown as ScrollViewProps;

const PEEK_WIDTH = 26;
const PEEK_GAP = 8;

export interface ZoomCard {
  imageUrl: string | null;
  name: string;
  cardNumber: string;
  caption?: string | null;
  note?: string | null;
  lookingFor?: number | null;
  stillNeeds?: number | null;
  direction?: "want" | "showcase";
  pledges?: { name: string; quantity: number }[];
  terms?: string | null;
  youHave?: { kind: "exact" | "other-printing"; count: number } | null;
  /**
   * The offer this viewer can make on the card, or null when it is
   * their own, or a card on offer rather than a want. The website's
   * `ZoomCard.offer`, with the room's calls attached.
   */
  offer?: ZoomOffer | null;
  /**
   * "I have this card", from a Flare post in the Feed: the card can go
   * into an offer built in the viewer and sent from the review. Null
   * on your own post and on a card that already traded.
   */
  have?: ZoomHave | null;
  /**
   * The card's Flare, when it is the viewer's own: the note under the
   * card can be added, changed or cleared from the viewer ("Add a note"
   * / "Edit note"). `save` resolves to the note as stored. Null on
   * anybody else's card.
   */
  noteEdit?: { save: (note: string | null) => Promise<string | null> } | null;
  /** A graded card: "PSA 10" under the picture (slab.ts). */
  slab?: Slab | null;
  /**
   * Your own card on offer: "Graded?" to set its grader and grade, or
   * clear it back to raw. `save` resolves to the slab as stored. Null on
   * a want and on anybody else's card.
   */
  slabEdit?: { save: (slab: Slab | null) => Promise<Slab | null> } | null;
  /**
   * Your own binder's card (2026-12-04): how many copies sit in its
   * pocket, raised or lowered from here. A trade takes only the copies
   * traded, so this is the count it comes down from.
   */
  copies?: { quantity: number; save: (quantity: number) => Promise<void> } | null;
  /**
   * Your own Flare on a room's board: Found it and Take down, behind the
   * ⋯ in the open card's corner. The founder (2026-11-29): "having a
   * 'found it' then 'take down' below is just so trash." Nothing under
   * the tile; the card view is where a card is managed.
   */
  manage?: {
    found: () => Promise<void>;
    takeDown: () => Promise<void>;
    /** "Mark it done": a trade with nobody offering on the card. */
    done?: () => Promise<void>;
  } | null;
  /**
   * FOUND or OFFERED, so the open card says what its thumbnail said.
   * The founder: "when viewing a card in full view, it should still
   * show that the card was found, and with the green 'found' thing at
   * bottom."
   */
  state?: "open" | "offered" | "found";
}

export interface ZoomHave {
  /** The post the card is on, and who posted it: what the review needs. */
  postId: string;
  posterName: string;
  /** What the poster will take (2026-12-03): "Cash only" in the status line. */
  accepts?: { trade: boolean; cash: boolean };
  /** The Flare behind the card: what a pick is keyed by. */
  flareId: string;
  /** The card's name, so a refusal can say "Not taken: Ace." */
  name: string;
  state: "open" | "offered" | "found";
  /** The viewer already raised a hand on it. */
  youOffered: boolean;
  /** Opens your conversation with the poster: "View offer". */
  onViewOffer?: () => void;
  /**
   * Copies the post still wants of it: the most the review lets a pick
   * rise to. Unknown on an older shelf, where a pick stays at one and
   * the server caps the send anyway.
   */
  remaining?: number;
  /**
   * ONE send for every line given: this card alone, or every pick on
   * the shelf. Every card of a post carries the same door. Resolves
   * with what the server took; throws an ApiError whose code is the
   * server's reason when it refused.
   */
  onOffer: (
    items: OfferItem[],
    note: string,
    /** Cards of yours from the review's "+" (2026-12-03), on the same offer. */
    give?: TradeOfferLine[],
  ) => Promise<OfferOutcome>;
  /*
   * THE SAME STACK ON A TRADE BINDER. The founder: "Any card in a
   * trade binder you should be able to do the same stack as making an
   * offer on their trade cards." A binder card is a ZoomHave like any
   * Flare's: `postId` is the binder, `posterName` its owner,
   * `flareId` the binder entry. The three fields below are all the
   * difference there is, and a Flare leaves every one of them out.
   */
  /**
   * Which way the toggle points. "have" (the default): the toggle
   * reads "I have this card", on a Flare somebody wants. "want": the website's
   * BINDER_OFFER_COPY, "I want this card", a card somebody is
   * trading; the review then says the binder's send label and note
   * placeholder.
   */
  verb?: "have" | "want";
  /** A refusal, in words, when it is not a Flare's. */
  failure?: (caught: unknown) => string;
  /**
   * Given, the viewer closes once a send lands, and calls this when
   * it is gone, so the screen can say what happened over a screen
   * with nothing else on it (the binder's "Sent to Mia." and its Open
   * chat). Left out, the viewer stays open and its strip confirms.
   */
  onSent?: () => void;
}

/**
 * THE OFFER BEING BUILT LIVES WITH THE POST, NOT WITH THE BAR.
 *
 * "I have this card" on any card of the shelf adds it at one copy; the
 * bar is drawn fresh for each card, so what has been added is held
 * above it, keyed by flareId, and outlives a swipe. The Feed card hands
 * its picks in (`picks` and `onPicks` on CardImage) so closing the
 * viewer keeps them for the page's life: the audit of 2026-10-02,
 * "Closing the viewer silently drops every picked card... Expected:
 * keep picks until sent." A viewer opened without them keeps its own
 * and lets them go when it closes. flareId -> copies; the name a
 * refusal needs is read off the shelf.
 */
export type ZoomPicks = Record<string, number>;

/** What one send came back with, kept so the strip can count it. */
interface ZoomSent {
  /** The cards the server took, by flareId. */
  flareIds: string[];
  /** The cards it would not, by name. */
  refused: string[];
}

export interface ZoomOffer {
  /** The board is open before the event: "I'll bring it", not "I got it". */
  early: boolean;
  /** How many the Flare asks for; more than one asks how many you have. */
  quantity: number;
  /** The viewer's standing offer, when they already raised a hand. */
  own: { quantity: number; message: string | null } | null;
  onOffer: (message?: string, quantity?: number) => Promise<void>;
  onWithdraw: () => Promise<void>;
}

/** The website's limit on the note that rides with an offer. */
const MAX_OFFER_MESSAGE = 80;

/**
 * THE ACTION LIVES AT THE FOOT OF THE PANEL.
 *
 * It used to be a bordered box between the title and the picture: a
 * frame inside a frame, a text field open for a note nobody has to
 * write, and the only button squeezed beside a sentence explaining it.
 * The founder: "the offer thing is just kinda ugly, and really should
 * be at the bottom if anything so it's easier to reach."
 *
 * So the facts stay up top, where they are read, and the one thing you
 * press sits last, where a thumb already is: a full-width button with
 * no box round it. The note is behind an "Add a note" link, so the
 * common case, one tap and nothing typed, never sees a field; and the
 * only sentence that survives is the one that changes a decision.
 * Wrapped in its own Pressable so a tap inside it does not reach the
 * backdrop, which closes the card. Same bar as the website.
 */
function ZoomActionBar({
  caption,
  note,
  children,
}: {
  /** The one line worth saying, or nothing. */
  caption?: string | null;
  /** The optional note, revealed on request. */
  note: {
    value: string;
    onChange: (value: string) => void;
    placeholder: string;
    maxLength: number;
  };
  /** The button row. */
  children: ReactNode;
}) {
  /* A note already written stays in view: the bar is drawn fresh per
     card. */
  const [noting, setNoting] = useState(note.value.length > 0);

  return (
    <Pressable onPress={() => undefined} style={styles.zoomBar}>
      {caption ? (
        <Text style={{ color: colors.textMuted, fontSize: 12, textAlign: "center" }}>
          {caption}
        </Text>
      ) : null}
      {noting ? (
        <Input
          value={note.value}
          onChangeText={note.onChange}
          placeholder={note.placeholder}
          maxLength={note.maxLength}
          returnKeyType="done"
          autoFocus
        />
      ) : null}
      {children}
      {!noting ? <ZoomLink label="Add a note" onPress={() => setNoting(true)} /> : null}
    </Pressable>
  );
}

/** A small link under the zoom's button: the room's "Add a note". */
function ZoomLink({
  label,
  onPress,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Tap
      onPress={onPress}
      disabled={disabled}
      hitSlop={8}
      style={{
        alignSelf: "center",
        paddingVertical: spacing(1),
        paddingHorizontal: spacing(2),
      }}
    >
      <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: "600" }}>
        {label}
      </Text>
    </Tap>
  );
}

/** What the bar says once the hand is up: a tinted line, no box. */
function ZoomSaid({ children }: { children: ReactNode }) {
  return (
    <Pressable onPress={() => undefined} style={styles.zoomSaid}>
      {children}
    </Pressable>
  );
}

/** The offer on a room's Flare, at the foot of the zoom. */
function ZoomOfferForm({ offer }: { offer: ZoomOffer }) {
  const [message, setMessage] = useState("");
  const [count, setCount] = useState(1);
  const [busy, setBusy] = useState(false);

  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await work();
    } finally {
      setBusy(false);
    }
  };

  if (offer.own) {
    return (
      <ZoomSaid>
        <Text style={{ color: colors.textSecondary, fontSize: 13, flex: 1, textAlign: "center" }}>
          <Text style={{ color: colors.accent, fontWeight: "600" }}>
            {offer.early ? "You've got them. " : "Sent. "}
          </Text>
          {offer.own.quantity > 1 ? `You said ${offer.own.quantity} copies. ` : ""}
          {offer.own.message
            ? `They were told: \u201c${offer.own.message}\u201d`
            : "They can see your name, so keep an eye out."}
        </Text>
        <Tap onPress={() => void run(offer.onWithdraw)} disabled={busy} hitSlop={6}>
          <Text style={{ color: colors.textMuted, fontSize: 13, fontWeight: "600" }}>
            {busy ? "Withdrawing…" : "Withdraw"}
          </Text>
        </Tap>
      </ZoomSaid>
    );
  }

  return (
    <ZoomActionBar
      note={{
        value: message,
        onChange: setMessage,
        placeholder: "Where to find you?",
        maxLength: MAX_OFFER_MESSAGE,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
        {offer.quantity > 1 ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(1) }}>
            <Text style={{ color: colors.textSecondary, fontSize: 14 }}>How many</Text>
            <Tap
              onPress={() => setCount((current) => Math.max(1, current - 1))}
              hitSlop={6}
              style={styles.zoomStep}
            >
              <Text style={styles.zoomStepGlyph}>−</Text>
            </Tap>
            <Text
              style={{
                color: colors.textPrimary,
                fontWeight: "700",
                minWidth: 18,
                textAlign: "center",
              }}
            >
              {count}
            </Text>
            <Tap
              onPress={() =>
                setCount((current) => Math.min(offer.quantity, current + 1))
              }
              hitSlop={6}
              style={styles.zoomStep}
            >
              <Text style={styles.zoomStepGlyph}>+</Text>
            </Tap>
          </View>
        ) : null}
        <View style={{ flex: 1 }}>
          <Button
            label={busy ? "Offering…" : offer.early ? "I'll bring it" : "I got it"}
            busy={busy}
            onPress={() =>
              void run(() =>
                offer.onOffer(
                  message.trim() || undefined,
                  offer.quantity > 1 ? count : undefined,
                ),
              )
            }
          />
        </View>
      </View>
    </ZoomActionBar>
  );
}

/**
 * The strip's sentence once a hand is up: "Sent to Maya." A Flare or a
 * hunt is answered with "I have it", not an offer (2026-12-03); a
 * binder's is still an offer.
 */
function offeredStrip(count: number, have: ZoomHave): string {
  if (have.verb === "want") {
    return count > 1 ? `You offered ${count} cards.` : "You offered this.";
  }
  return `${haveItSent(have.posterName)}.`;
}

/**
 * THE VIEWER BUILDS AN OFFER; IT DOES NOT SEND ONE.
 *
 * The founder: the button here "actually means 'I own this card and
 * want to include it in my offer'", and "the actual commitment should
 * happen later when the user presses 'Send Offer' from the review
 * screen." Round 12's bar sent on the spot, with a note field and a
 * pick mode beside it, and read as a checkout.
 *
 * So the foot of the panel is, at most: one button that adds this
 * card (and reads "Added to your offer" with a check once it has;
 * tapping again takes it out), and "Review offer · N cards" once
 * anything is added. Round 14 took out the two lines that explained
 * the button and the link that walked the shelf: the founder, "It
 * doesn't need to be explained" and "It doesn't do anything." What
 * remains above the button is one fact, "Somebody already offered. You
 * can too.", on a card somebody else already answered; an offer is
 * never gated on that. No box, no dividers, no note: the note lives
 * on the review, and so does the only pending state. A card that is
 * found, already offered or sent this session keeps its strip in place
 * of the button.
 */
function ZoomHaveForm({
  have,
  picks,
  onPicks,
  sent,
  onReview,
  onViewOffer,
}: {
  /** The conversation with the poster, once this card is offered. */
  onViewOffer?: () => void;
  /** The card on screen, or null when it has nothing to offer. */
  have: ZoomHave | null;
  /** What has been added to the offer, across the shelf. */
  picks: ZoomPicks;
  onPicks: (picks: ZoomPicks) => void;
  /** The last send from this zoom, so its cards read as offered now. */
  sent: ZoomSent | null;
  /** Opens the review, where the offer is sent. */
  onReview: () => void;
}) {
  const count = Object.keys(picks).length;
  /* "Review offer · 1 card" / "Review offer · 3 cards". The dot is U+00B7. */
  const tray = reviewLabel(count);
  const added = Boolean(have && picks[have.flareId]);
  const sentHere = Boolean(have && sent?.flareIds.includes(have.flareId));
  /* A card with nothing left to add: found, already yours, or just sent. */
  const addable = Boolean(
    have && !have.youOffered && have.state !== "found" && !sentHere,
  );

  let strip: ReactNode = null;
  if (have?.state === "found") {
    strip = (
      <ZoomSaid>
        <Text style={{ color: colors.textSecondary, fontSize: 13, flex: 1, textAlign: "center" }}>
          <Text style={{ color: colors.accent, fontWeight: "600" }}>Found. </Text>
          This one already traded.
        </Text>
      </ZoomSaid>
    );
  } else if (have && sent && sentHere) {
    /* This card went in the last send: say so, and count the cards. */
    strip = (
      <ZoomSaid>
        <Text style={{ color: colors.textSecondary, fontSize: 13, flex: 1, textAlign: "center" }}>
          <Text style={{ color: colors.accent, fontWeight: "600" }}>
            {offeredStrip(sent.flareIds.length, have)}{" "}
          </Text>
          It’s in your messages with them.
          {sent.refused.length > 0 ? ` Not taken: ${listOf(sent.refused)}.` : ""}
        </Text>
      </ZoomSaid>
    );
  } else if (have?.youOffered) {
    strip = (
      <ZoomSaid>
        <Text style={{ color: colors.textSecondary, fontSize: 13, flex: 1, textAlign: "center" }}>
          <Text style={{ color: colors.accent, fontWeight: "600" }}>
            {offeredStrip(1, have)}{" "}
          </Text>
          It’s in your messages with them.
        </Text>
      </ZoomSaid>
    );
  }

  if (!strip && !addable && count === 0) return null;

  /* In at one copy; the review is where the number is raised. */
  const toggle = () => {
    if (!have) return;
    const cards = { ...picks };
    if (cards[have.flareId]) delete cards[have.flareId];
    else cards[have.flareId] = 1;
    onPicks(cards);
  };

  /* Wrapped in its own Pressable so a tap inside it does not reach the
     backdrop, which closes the card. */
  return (
    <Pressable onPress={() => undefined} style={styles.zoomBar}>
      {strip}
      {addable && have ? (
        <>
          {have.state === "offered" ? (
            <Text style={styles.zoomAsk}>
              {have.verb === "want"
                ? "Somebody already offered. You can too."
                : "Somebody else has it too. You can still say so."}
            </Text>
          ) : null}
          <Tap
            onPress={toggle}
            accessibilityLabel={
              added
                ? `Remove ${have.name} from your offer`
                : `Add ${have.name} to your offer`
            }
            style={[styles.button, added && styles.buttonSecondary]}
          >
            {added ? (
              <Ionicons name="checkmark" size={18} color={colors.accent} />
            ) : null}
            <Text style={[styles.buttonLabel, added && { color: colors.textPrimary }]}>
              {have.verb === "want"
                ? added
                  ? BINDER_OFFER_COPY.picked
                  : BINDER_OFFER_COPY.want
                : added
                  ? HAVE_IT_COPY.added
                  : HAVE_IT_COPY.button}
            </Text>
          </Tap>
        </>
      ) : null}
      {/*
       * THE NEXT STEP STANDS OUT, AND ITS SPACE IS THERE FROM THE START.
       *
       * The audit: "'Added to your offer' and 'Review offer' are both
       * dark grey, so the next step doesn't stand out. The panel also
       * jumps about 25px when the review button appears." So the tray
       * is the accent the moment one card is in, "Added to your offer"
       * stays secondary, and the tray is drawn disabled and dimmed
       * before that rather than not at all, so nothing under the
       * picture moves when the first card goes in.
       */}
      {/* Offered and nothing else picked: the way to the conversation
          the offer went to, not a dead "Review offer · 0 cards". The
          founder (2026-11-27): "review offer should be changed once
          it's offered." */}
      {count === 0 && (have?.youOffered || sentHere) && onViewOffer ? (
        <Button
          label={have?.verb === "want" ? "View offer" : HAVE_IT_COPY.viewChat}
          onPress={onViewOffer}
        />
      ) : (
        <View style={{ opacity: count > 0 ? 1 : 0.45 }}>
          <Button label={tray} disabled={count === 0} onPress={onReview} />
        </View>
      )}
    </Pressable>
  );
}

/**
 * A card with no art anywhere: its name and number on the card's shape.
 *
 * This used to be an empty canvas-black box, which on a profile's grid
 * read as a broken black tile - the founder found two on one profile.
 * The server now falls back to a sibling printing's art (`cardArt`), so
 * this is only for a card none of whose printings has a scan yet. Same
 * shape as the website's binder pocket: name centred, number under it.
 */
export function NoArt({
  name,
  cardNumber,
  style,
  large = false,
}: {
  name: string;
  cardNumber: string;
  style: StyleProp<ViewStyle>;
  /** The zoom viewer's size, not a grid tile's. */
  large?: boolean;
}) {
  return (
    <View
      accessibilityLabel={`${name}, no card image`}
      style={[
        {
          alignItems: "center",
          justifyContent: "center",
          padding: spacing(large ? 4 : 1.5),
          gap: spacing(large ? 1.5 : 0.5),
          backgroundColor: colors.elevated,
          borderColor: colors.border,
          borderWidth: 1,
        },
        style,
      ]}
    >
      <Text
        numberOfLines={large ? 4 : 3}
        style={{
          color: colors.textSecondary,
          fontSize: large ? 18 : 11,
          fontWeight: "600",
          textAlign: "center",
        }}
      >
        {name}
      </Text>
      {cardNumber ? (
        <Text
          maxFontSizeMultiplier={1.3}
          style={{ color: colors.textMuted, fontSize: large ? 14 : 11 }}
        >
          {cardNumber}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * A card's state, drawn over it. ONE treatment for every surface that
 * ticks a card off - the Feed, a hunt's pockets, the progress sheet. The
 * founder: "it's important we have a universal language across the app."
 *
 * FOUND is a dark veil over the (already black and white) art with a
 * small white check in the middle. It was a bright lime band at the
 * card's foot; lime is kept for primary actions, the selected tab and
 * new activity counts, so a finished card now goes quiet instead of
 * loud. The website's FoundVeil is the same
 * (src/components/cards/found-veil.tsx). OFFERED stays a quiet band at
 * the foot. Its parent is the card's own box, positioned. `small` is
 * for a thumbnail too narrow for the full size.
 */
export function StateBand({
  state,
  small = false,
  large = false,
}: {
  state: "found" | "offered";
  small?: boolean;
  /** The full view's card: the same mark, sized to a card that big. */
  large?: boolean;
}) {
  if (state === "found") {
    const disc = large ? 48 : small ? 16 : 20;
    return (
      <View
        pointerEvents="none"
        accessibilityLabel="Found"
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 0,
          bottom: 0,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: colors.veil,
        }}
      >
        <View
          style={{
            width: disc,
            height: disc,
            borderRadius: disc / 2,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: colors.scrim,
          }}
        >
          <Ionicons
            name="checkmark"
            size={Math.round(disc * 0.62)}
            color={colors.textPrimary}
          />
        </View>
      </View>
    );
  }
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        paddingVertical: large ? 6 : small ? 1 : 2,
        alignItems: "center",
        backgroundColor: colors.scrim,
      }}
    >
      <Text
        maxFontSizeMultiplier={1.3}
        style={{
          color: colors.textSecondary,
          fontSize: large ? 16 : small ? 7 : 11,
          fontWeight: "800",
          letterSpacing: large ? 2 : small ? 0.4 : 1,
        }}
      >
        {state.toUpperCase()}
      </Text>
    </View>
  );
}

/**
 * A card's art in black and white, as a found card wears it everywhere:
 * the Skia kit's grey when it has loaded, faded colour until then.
 */
export function FoundArt({
  uri,
  width,
  height,
  borderRadius = radius.control / 2,
}: {
  uri: string | null;
  width: number;
  height: number;
  borderRadius?: number;
}) {
  const kit = uri ? getFoilKit() : null;
  return (
    <View
      style={{
        width,
        height,
        borderRadius,
        overflow: "hidden",
        backgroundColor: colors.canvas,
      }}
    >
      {kit && uri ? (
        <kit.Greyed imageUrl={uri} width={width} height={height} />
      ) : (
        <RemoteImage
          uri={uri}
          contentFit="contain"
          style={{ width, height, opacity: 0.5 }}
        />
      )}
    </View>
  );
}

export function CardImage({
  imageUrl: ownImageUrl,
  width,
  name: ownName,
  cardNumber: ownCardNumber,
  caption: ownCaption,
  note: ownNote,
  lookingFor: ownLookingFor,
  stillNeeds: ownStillNeeds,
  direction: ownDirection = "want",
  pledges: ownPledges = [],
  terms: ownTerms = null,
  youHave: ownYouHave = null,
  offer: ownOffer = null,
  have: ownHave = null,
  state = "open",
  siblings,
  position = 0,
  onLongPress,
  onTap,
  picks: givenPicks,
  onPicks,
}: {
  imageUrl: string | null;
  width: number;
  name: string;
  cardNumber: string;
  /**
   * A tap does this instead of opening the viewer, and a hold opens the
   * viewer: a binder you are picking from (2026-12-02), "should be a
   * little smoother to make offers on cards in someones binder".
   */
  onTap?: () => void;
  /**
   * Held rather than tapped: how the binder picks a pocket up to move
   * it. A tap still opens the viewer; a hold hands the touch to the
   * screen and opens nothing.
   */
  onLongPress?: () => void;
  /** "I have this card" in the large view, when the viewer can say so. */
  have?: ZoomHave | null;
  /**
   * The offer being built on the post, flareId -> copies, when the
   * post owns it (the Feed card does, so a close keeps the picks).
   * Both or neither: without them the viewer keeps its own.
   */
  picks?: ZoomPicks;
  onPicks?: (picks: ZoomPicks) => void;
  /**
   * OFFERED or FOUND, drawn on the thumbnail. Only this card dims - the
   * founder: "do not gray out the whole Flare". The band says which.
   */
  state?: "open" | "offered" | "found";
  /** The printing, so the large view says which version is being shown. */
  caption?: string | null;
  /** The Flare's note, shown in the large view under the number. */
  note?: string | null;
  /** How many the Flare asks for, said in words in the large view. */
  lookingFor?: number | null;
  /** Copies still unpledged, when hands are already up. */
  stillNeeds?: number | null;
  /**
   * Which way the Flare points. A player opening a card from the
   * "Letting go" section was told the owner was looking for it.
   */
  direction?: "want" | "showcase";
  /** Who has raised a hand, by name - "Kaito is bringing 3". */
  pledges?: { name: string; quantity: number }[];
  /** Trade, cash or either, when it is not the assumed plain trade. */
  terms?: string | null;
  /**
   * What the viewer's own binder says about this card, or null. On tap and
   * only on tap, the same rule the website follows: the ring on the tile is
   * the glance, this sentence is the answer to the question it raises.
   */
  youHave?: { kind: "exact" | "other-printing"; count: number } | null;
  /** The offer form, for another player's want. See `ZoomCard.offer`. */
  offer?: ZoomOffer | null;
  /**
   * The rest of the shelf this card was opened from, so the viewer can be
   * swiped along it - the website's `siblings`, same idea and same shape.
   *
   * The founder: "once you click on someone's showcase, or cards they're
   * looking for, you can swipe between them without having to click out to
   * see the next card."
   */
  siblings?: ZoomCard[];
  /** Where on that shelf this thumbnail sits. */
  position?: number;
}) {
  const [open, setOpen] = useState(false);

  /* A shelf of one is no shelf: no arrows, no counter, nothing new. */
  const shelf = siblings && siblings.length > 1 ? siblings : null;
  const [at, setAt] = useState(position);

  /*
   * Did this gesture scroll the rail?
   *
   * The founder wants both: "make it so that you can still tap anywhere
   * to close that screen. even though ther's a swipe thing now." A tap
   * on the card should dismiss, a drag on the same card should turn the
   * page, and React Native does NOT cancel the press for us here -
   * wrapping each card in a Pressable and trusting that closed the zoom
   * on every swipe, measured on the simulator.
   *
   * So the RAIL says whether it moved. `onScrollBeginDrag` only fires
   * when a finger actually drags it, so a press that arrives with this
   * still false was a tap and nothing else.
   */
  const scrolled = useRef(false);
  /*
   * Is the rail still sliding to its snap point?
   *
   * The founder: "when swiping between cards, i want to close out of
   * it immediately, but i cant until the swipe animation is done." A
   * finger that lands mid-slide stops the rail, and React Native
   * hands that touch to the rail rather than to the card's press, so
   * the tap went nowhere. The rail watches its own touches while it
   * settles: one that does not move is a tap, and a tap closes.
   */
  const settling = useRef(false);
  const settleTouch = useRef<{ x: number; y: number } | null>(null);
  const shown = shelf ? (shelf[at] ?? shelf[0]) : null;

  /* The offer being built across the shelf, whether its review is up,
     and the last send. The picks are the post's when it hands them in
     and the zoom's own otherwise; the review and the send are always
     the zoom's. See `ZoomPicks`. */
  const [ownPicks, setOwnPicks] = useState<ZoomPicks>({});
  const owned = Boolean(givenPicks && onPicks);
  const picks = owned ? (givenPicks ?? {}) : ownPicks;
  const setPicks = (next: ZoomPicks) => {
    if (owned) onPicks?.(next);
    else setOwnPicks(next);
  };
  const [reviewing, setReviewing] = useState(false);
  const [sent, setSent] = useState<ZoomSent | null>(null);
  const rail = useRef<ScrollView>(null);

  /* Everything below reads these, so the panel draws whichever card the
     shelf is on; the thumbnail keeps its own. */
  const imageUrl = shown ? shown.imageUrl : ownImageUrl;
  const name = shown ? shown.name : ownName;
  const cardNumber = shown ? shown.cardNumber : ownCardNumber;
  const caption = shown ? shown.caption : ownCaption;
  const note = shown ? shown.note : ownNote;
  const slab = shown ? (shown.slab ?? null) : null;
  const lookingFor = shown ? shown.lookingFor : ownLookingFor;
  const stillNeeds = shown ? shown.stillNeeds : ownStillNeeds;
  const direction = shown ? (shown.direction ?? "want") : ownDirection;
  const pledges = shown ? (shown.pledges ?? []) : ownPledges;
  const terms = shown ? (shown.terms ?? null) : ownTerms;
  const youHave = shown ? (shown.youHave ?? null) : ownYouHave;
  const offer = shown ? (shown.offer ?? null) : ownOffer;
  const have = shown ? (shown.have ?? null) : ownHave;

  /* What keeps the panel one size while the shelf is swiped: the status
     line held on every card if any card has one, and the space under
     the picture never shrinking while the viewer is open. */
  const statusOnShelf = Boolean(
    shelf?.some((card) => card.lookingFor != null || card.youHave),
  );
  const hasBelow = Boolean(
    offer ||
      have ||
      Object.keys(picks).length > 0 ||
      note ||
      slab ||
      shown?.slabEdit ||
      shown?.copies ||
      terms ||
      pledges.length,
  );
  const belowOnShelf = Boolean(
    shelf?.some(
      (card) =>
        card.have ||
        card.offer ||
        card.note ||
        card.slab ||
        card.slabEdit ||
        card.copies ||
        card.terms ||
        card.pledges?.length,
    ),
  );
  const [belowMin, setBelowMin] = useState(0);
  /* Every card of a post carries the same door, so a card with nothing
     to offer (found, already yours) can still open the review for the
     cards added elsewhere on the shelf. */
  const door = have ?? shelf?.find((card) => card.have)?.have ?? null;
  /* "Cash only" or "Trade or cash" on the poster's Flare (offer-message.ts). */
  const viewerTerms = door?.accepts ? flareTerms(door.accepts.trade, door.accepts.cash) : null;
  /* A pick's card, by Flare: this one, or one along the shelf. */
  const haveOf = (flareId: string): ZoomHave | null =>
    have?.flareId === flareId
      ? have
      : (shelf?.find((card) => card.have?.flareId === flareId)?.have ?? null);

  /* The picture and the printing behind a pick, for the review's
     row: the viewer's own card, or the shelf card that carries the
     Flare. */
  const artOf = (
    flareId: string,
  ): { imageUrl: string | null; caption: string | null } => {
    /* The card on screen, not the thumbnail that opened the viewer: a
       pick made two swipes along showed the first card's art. */
    if (have?.flareId === flareId)
      return { imageUrl, caption: caption ?? null };
    const card = shelf?.find((entry) => entry.have?.flareId === flareId);
    return { imageUrl: card?.imageUrl ?? null, caption: card?.caption ?? null };
  };

  const window = useWindowDimensions();

  /*
   * The zoom's fade is driven by hand, not by the Modal. The built-in
   * `animationType="fade"` tears the native modal down while the fade is
   * still finishing, and that teardown lands as a visible flash of the
   * screen behind — the founder felt it on device. So the modal itself
   * presents and dismisses with no animation at all: opening fades the
   * backdrop in ourselves, and closing fades it all the way out *first*,
   * only unmounting the modal once nothing is left to see.
   */
  const fade = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (open) {
      Animated.timing(fade, {
        toValue: 1,
        duration: 160,
        useNativeDriver: true,
      }).start();
    }
  }, [open, fade]);

  /* `after` runs once the viewer is gone: a binder's send says what
     happened over the screen, not over a modal on its way out. */
  const closeThen = (after?: () => void) => {
    Animated.timing(fade, {
      toValue: 0,
      duration: 120,
      useNativeDriver: true,
    }).start(() => {
      setOpen(false);
      /* The post's picks outlive the viewer; only the zoom's own go. */
      if (!owned) setOwnPicks({});
      setReviewing(false);
      setSent(null);
      setBelowMin(0);
      after?.();
    });
  };
  const close = () => closeThen();

  const frame = {
    width,
    height: Math.round((width * 88) / 63),
    borderRadius: radius.control / 2,
    backgroundColor: colors.canvas,
    borderColor: colors.border,
    borderWidth: 1,
  };

  const greyKit = ownImageUrl && state === "found" ? getFoilKit() : null;

  const widthLarge = Math.min(window.width - spacing(14), 380);

  /*
   * With neighbours showing, the hero gives up the width they occupy.
   *
   * That is the whole trade the founder asked for - "you should be able
   * to see the card to the left of it, and the right of" - and on a
   * phone there is no version of it that keeps the hero at full width.
   * PEEK is deliberately small: enough card to recognise as a card,
   * little enough that the one being read still dominates.
   */
  const widthHero = shelf ? widthLarge - 2 * (PEEK_WIDTH + PEEK_GAP) : widthLarge;

  /*
   * AND CAPPED BY HEIGHT, for the small phones.
   *
   * The width alone sized the hero, and on an iPhone SE the title
   * block, the picture, the two lines, the button, the tray and the
   * link under it added up to more screen than there is: the title
   * went under the notch. 300pt is what everything but the picture
   * needs at its tallest (title block, the offer block with every
   * piece showing, the panel's padding and the screen's margins), so
   * the picture may be at most the rest, in card proportions, and the
   * neighbours on the rail scale with it since they are drawn at the
   * hero's size. On a 375x667 window that is a 251pt hero on a shelf
   * (the width wins) and 262pt alone (the height wins).
   */
  const heightHero = Math.floor(((window.height - 300) * 63) / 88);
  /*
   * NO BOX: the screen blurs and the cards float on it, a carousel the
   * width of the screen with the neighbours showing at both edges. The
   * founder (2026-11-25): "instead of this ugly box popping up, the
   * entire background would just blur and the cards would show up in a
   * carousel." The hero takes about seven tenths of the width on a
   * shelf, so a good piece of each neighbour shows.
   */
  const hero = shelf
    ? Math.min(Math.round(window.width * 0.7), heightHero, 340)
    : Math.min(widthHero, heightHero);
  const large = shelf ? window.width : hero;

  /*
   * THE SHELF IS A PAGER, not a slideshow.
   *
   * It used to read the thumb's travel itself and swap `at` when the
   * distance crossed a threshold, so the card CHANGED rather than moved
   * - the founder: "i think you should actually be able to swipe
   * between them. and it's like a smooth animation... right now it just
   * fades to each different card."
   *
   * A horizontal ScrollView does the whole thing natively: the cards
   * follow the finger, they rubber-band at the ends, and momentum lands
   * them on a card instead of nearest-neighbour-ing them. `page` is the
   * distance between two cards' left edges, which is what snapping is
   * measured in, and the side padding is what lets the FIRST and LAST
   * card sit centred with their neighbour showing beside them.
   */
  const page = hero + PEEK_GAP;
  const sidePad = (large - hero) / 2;

  return (
    <>
      <Tap
        onPress={() => {
          if (onTap) {
            onTap();
            return;
          }
          setAt(position);
          setOpen(true);
        }}
        onLongPress={
          onLongPress ??
          (onTap
            ? () => {
                setAt(position);
                setOpen(true);
              }
            : undefined)
        }
        accessibilityLabel={onTap ? `Pick ${ownName}` : `View ${ownName}`}
      >
        {/* The card's own box, clipped to its corners, so the band below
            covers the whole foot. It used to sit on the Tap with corners
            of its own, and the Skia art (square, unclipped) and the 1pt
            border showed grey at both bottom corners and down one side -
            the founder: "the 'found' block doesn't cover the full bottom
            of the card". */}
        <View
          style={{
            width: frame.width,
            height: frame.height,
            borderRadius: frame.borderRadius,
            overflow: "hidden",
          }}
        >
          <View
            style={{ opacity: state === "offered" ? 0.5 : state === "found" ? 0.6 : 1 }}
          >
            {/* Found: full black and white, drawn by Skia when it is in
              this binary, dimmed colour when it is not. The band under
              it says the word either way. */}
            {!ownImageUrl ? (
              <NoArt
                name={ownName}
                cardNumber={ownCardNumber}
                style={{ ...frame, backgroundColor: colors.elevated }}
              />
            ) : greyKit ? (
              <View style={frame}>
                <greyKit.Greyed
                  imageUrl={ownImageUrl}
                  width={frame.width}
                  height={frame.height}
                />
              </View>
            ) : (
              <RemoteImage
                uri={ownImageUrl}
                style={frame}
                /*
                 * CONTAIN, NOT COVER - the frame above is the physical
                 * card's ratio (63 x 88 = 0.716), but a scan carries a
                 * margin and arrives at 600x825 = 0.727. Cover filled the
                 * height and cut the sides off, taking the card's own
                 * border with them. The website had the identical fault in
                 * `feed-tile.tsx`, and the founder caught it there: "the
                 * images for the cards are quite pixelated and distorted...
                 * it is clearly rendering incorrectly."
                 */
                contentFit="contain"
              />
            )}
          </View>
          {state !== "open" ? <StateBand state={state} /> : null}
        </View>
      </Tap>

      <Modal visible={open} transparent animationType="none" onRequestClose={close}>
        <Animated.View style={[styles.zoomBackdrop, { opacity: fade }]}>
          <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} pointerEvents="none" />
          {/*
           * THE CLOSER SITS BEHIND, IT DOES NOT WRAP.
           *
           * It used to be a Pressable around the whole modal, and that
           * is what stopped the card rail working: a Pressable claims
           * the touch when a finger lands, so the horizontal ScrollView
           * inside it was never handed the pan and the cards did not
           * move a pixel - measured, not guessed, by shooting a frame
           * mid-drag with the finger still down and finding it identical
           * to the frame at rest.
           *
           * Behind and absolutely filled, the rail owns its own gesture
           * and a tap anywhere off the panel still closes. `box-none` on
           * the layer above lets those taps through to it.
           */}
          <Pressable style={StyleSheet.absoluteFill} onPress={close} />
          <View style={styles.zoomFill} pointerEvents="box-none">
            {/* A whisper of scale rides the fade, so the panel settles
                into place instead of just appearing. The keyboard, when
                the offer's field wakes it, pushes the panel up. */}
            <KeyboardAvoidingView
              behavior={Platform.OS === "ios" ? "position" : undefined}
              pointerEvents="box-none"
            >
              <Animated.View
                style={[
                  styles.zoomPanel,
                  { width: window.width },
                  {
                    transform: [
                      {
                        scale: fade.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0.97, 1],
                        }),
                      },
                    ],
                  },
                ]}
              >
                <Pressable style={{ alignSelf: "stretch" }} onPress={close}>
                  {/*
                   * THREE LINES, CENTRED, THE SAME THREE ON EVERY CARD.
                   *
                   * Centred over the card they name. The founder: "center
                   * the text. so, for example, fire first and op15-020
                   * should be centered on that screen." Then, of the line
                   * under them: "'you have this'. but it's not really
                   * centered with anything", and of swiping: "the top and
                   * bottom of the 'block' can sometimes shift in height
                   * depending on the card name, which is kinda
                   * disorienting".
                   *
                   * So the name, the number and the status are one line
                   * each and never wrap, and the status line holds its
                   * place on every card of the shelf if any card has one.
                   * Anything that runs long or only some cards carry -
                   * a note, pledges, terms - sits under the picture,
                   * where the space is reserved (`belowMin`). The card
                   * stays still; only the words on it change.
                   */}
                  {/* Padded clear of the close in the corner. */}
                  <Text
                    style={[
                      styles.title,
                      { textAlign: "center", paddingHorizontal: spacing(9) },
                    ]}
                    numberOfLines={1}
                  >
                    {name}
                  </Text>
                  <Text
                    style={[
                      styles.muted,
                      { textAlign: "center", paddingHorizontal: spacing(9) },
                    ]}
                    numberOfLines={1}
                  >
                    {cardNumber}
                    {caption ? ` · ${caption}` : ""}
                  </Text>
                  {/*
                   * THE STATUS LINE: the ask, and your own binder's answer,
                   * side by side and centred. "You have this" was a row of
                   * its own, left-aligned under centred lines, in a green
                   * the ring on the tile is not drawn in; now it is the
                   * ring's accent, after a dot. Said in words even though
                   * the tile draws it, for anyone who cannot read the
                   * ring. Same three phrases as the web.
                   */}
                  {lookingFor != null || youHave || statusOnShelf || viewerTerms ? (
                    <View style={styles.zoomStatus}>
                      {lookingFor != null ? (
                        <Text style={styles.zoomLooking} numberOfLines={1}>
                          {direction === "showcase"
                            ? lookingFor === 1
                              ? "Offering this"
                              : `Offering ${lookingFor}`
                            : `Looking for ${lookingFor}${
                                stillNeeds != null && stillNeeds !== lookingFor
                                  ? stillNeeds === 0
                                    ? " · all offered"
                                    : ` · still needs ${stillNeeds}`
                                  : ""
                              }`}
                        </Text>
                      ) : null}
                      {lookingFor != null && youHave ? (
                        <Text style={styles.zoomLooking}>·</Text>
                      ) : null}
                      {youHave ? (
                        <>
                          <MaterialCommunityIcons
                            name={
                              youHave.kind === "exact"
                                ? "package-variant-closed-check"
                                : "layers-outline"
                            }
                            size={14}
                            color={colors.accent}
                          />
                          <Text style={styles.zoomLooking} numberOfLines={1}>
                            {youHaveLabel(youHave.kind, youHave.count)}
                          </Text>
                        </>
                      ) : null}
                      {/* Cash named where you decide (2026-12-03). */}
                      {direction !== "showcase" && viewerTerms ? (
                        <Text style={styles.zoomLooking}>
                          {lookingFor != null || youHave ? `· ${viewerTerms}` : viewerTerms}
                        </Text>
                      ) : null}
                    </View>
                  ) : null}

                  {/*
                   * NOTHING BUT THE CARDS.
                   *
                   * There was a counter here reading "2 of 6" between two
                   * chevrons. The counter went first - "i dont think the
                   * '2 of 6' thing is necessary when viewing a full size
                   * card... you should be able to see the card to the
                   * left of it, and the right of, so it contextually
                   * tells you that you can swipe" - and the chevrons
                   * followed: "i still would like to be able to remove
                   * the 'arrows' when looking at cards up top. no need to
                   * have those. then remove the vertical space that is
                   * dead space."
                   *
                   * Both were explaining a gesture that now explains
                   * itself. The rail below tracks the finger and the
                   * neighbours are visible at both edges, so a control
                   * that did the same job in words was a row of chrome
                   * between the title and the art.
                   */}
                </Pressable>
                {/*
                 * The card, with its neighbours showing at the edges.
                 *
                 * A sibling can be a card with no art of its own; the
                 * panel shows the empty frame rather than a broken box.
                 *
                 * Each neighbour is drawn at the SAME size as the hero
                 * inside a narrow window that clips it, so what peeks out
                 * is a real card edge at the right scale rather than a
                 * squashed thumbnail. The left one is pushed over so its
                 * RIGHT edge is the part that shows, which is the edge
                 * that would come into view if you pulled it across.
                 */}
                {shelf ? (
                  /*
                   * THE RAIL LIVES IN A BOX OF EXACTLY ONE CARD.
                   *
                   * A horizontal ScrollView does not take a height from
                   * its own style here - it grew to 665pt inside a panel
                   * that should have been 566, which stretched the panel
                   * to the full height of the screen and pushed the title
                   * up under the dynamic island. The founder: "it should
                   * not take up the whole screen... it didn't have this
                   * issue like 30 mins ago." Measured off the screenshot,
                   * not guessed: the panel came back 831pt on an 874pt
                   * screen.
                   *
                   * A parent with a fixed width and height is not
                   * negotiable, and `flex: 1` inside it makes the rail
                   * fill exactly that and no more.
                   */
                  <View
                    style={{
                      width: large,
                      /* Out past the panel's side padding, to the screen's edges. */
                      marginHorizontal: -spacing(4),
                      height: Math.round((hero * 88) / 63),
                    }}
                  >
                    <ScrollView
                      ref={rail}
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      /* Snap to a CARD, not to a screen: the viewport is
                     wider than a card, because the neighbours live in
                     the margins either side of it. */
                      {...IMMEDIATE_TOUCHES}
                      onScrollBeginDrag={() => {
                        scrolled.current = true;
                        settling.current = false;
                      }}
                      /* Cleared a beat after the gesture settles, so the
                     press that ends a swipe still sees it. */
                      onScrollEndDrag={() => {
                        settling.current = true;
                        setTimeout(() => {
                          scrolled.current = false;
                        }, 80);
                      }}
                      onTouchStart={(event) => {
                        settleTouch.current = settling.current
                          ? {
                              x: event.nativeEvent.pageX,
                              y: event.nativeEvent.pageY,
                            }
                          : null;
                      }}
                      onTouchEnd={(event) => {
                        const from = settleTouch.current;
                        settleTouch.current = null;
                        if (!from) return;
                        const moved =
                          Math.abs(event.nativeEvent.pageX - from.x) +
                          Math.abs(event.nativeEvent.pageY - from.y);
                        /* A still finger mid-slide is a tap: close now. */
                        if (moved < 12) close();
                      }}
                      snapToInterval={page}
                      snapToAlignment="start"
                      decelerationRate="fast"
                      disableIntervalMomentum
                      contentOffset={{ x: position * page, y: 0 }}
                      /*
                       * BOTH dimensions, explicitly.
                       *
                       * A horizontal ScrollView with no height does not size
                       * itself to its cards - it takes the room that is
                       * going, which made the panel taller than its own
                       * content and pushed the title up off the top of the
                       * screen. The founder saw it as "it like clips into
                       * the top now."
                       */
                      style={{ flex: 1 }}
                      contentContainerStyle={{
                        paddingHorizontal: sidePad,
                        gap: PEEK_GAP,
                        alignItems: "center",
                      }}
                      /* The panel above follows the card you LANDED on, and
                     only once you have landed - retitling it mid-drag
                     reads as the text flickering. */
                      onMomentumScrollEnd={(event) => {
                        const landed = Math.round(
                          event.nativeEvent.contentOffset.x / page,
                        );
                        if (landed >= 0 && landed < shelf.length) setAt(landed);
                        scrolled.current = false;
                        settling.current = false;
                      }}
                    >
                      {shelf.map((card, index) => (
                        /*
                         * A tap on the card closes; a drag on it scrolls.
                         * Both, from the same finger, because React Native
                         * cancels a press the moment the ScrollView under it
                         * claims the gesture - which is why the dismiss can
                         * live INSIDE the rail without being the thing that
                         * broke it when it was wrapped around the outside.
                         */
                        <Pressable
                          key={`${card.cardNumber}-${index}`}
                          onPress={() => {
                            if (scrolled.current) return;
                            close();
                          }}
                        >
                          <ZoomArt
                            imageUrl={card.imageUrl}
                            name={card.name}
                            cardNumber={card.cardNumber}
                            width={hero}
                            state={card.state ?? "open"}
                          />
                        </Pressable>
                      ))}
                    </ScrollView>
                  </View>
                ) : (
                  <Pressable onPress={close}>
                    <ZoomArt
                      imageUrl={imageUrl}
                      name={name}
                      cardNumber={cardNumber}
                      width={hero}
                      state={state}
                    />
                  </Pressable>
                )}
                {/*
                 * UNDER THE PICTURE: what only some cards carry, then the
                 * forms, where the thumb is.
                 *
                 * Its height only ever grows while the viewer is open
                 * (`belowMin`), so swiping from a card with a note and a
                 * button to one with neither leaves the panel the size it
                 * was instead of snapping it shorter - the panel is
                 * centred, so a change here moved its top as well.
                 */}
                {belowOnShelf || hasBelow ? (
                  <View
                    style={[styles.zoomBelow, { minHeight: belowMin }]}
                    onLayout={(event) => {
                      const height = Math.ceil(event.nativeEvent.layout.height);
                      setBelowMin((current) => Math.max(current, height));
                    }}
                  >
                    {/* Who is bringing what - the founder's ask: tap the
                      card, see "Kaito is bringing 3". */}
                    {pledges.map((pledge, index) => (
                      <Text key={index} style={styles.zoomPledge}>
                        <Text style={{ color: colors.textPrimary, fontWeight: "600" }}>
                          {pledge.name}
                        </Text>
                        {` is bringing ${pledge.quantity}`}
                      </Text>
                    ))}
                    {terms ? (
                      <Text style={[styles.zoomLooking, { textAlign: "center" }]}>
                        {terms}
                      </Text>
                    ) : null}
                    {/* Your binder's copies in this pocket (2026-12-04). */}
                    {shown?.copies ? (
                      <ZoomCopiesEditor
                        key={`copies-${at}`}
                        quantity={shown.copies.quantity}
                        name={shown.name}
                        save={shown.copies.save}
                      />
                    ) : null}
                    {/* The grade, on a slab: a fact about the card, beside
                      its note. */}
                    {shown?.slabEdit ? (
                      <ZoomSlabEditor
                        key={`slab-${at}`}
                        slab={slab}
                        save={shown.slabEdit.save}
                      />
                    ) : slab ? (
                      <Text style={styles.zoomSlab}>{slabTag(slab)}</Text>
                    ) : null}
                    {/* The tile has no room for the note; the zoom is where
                      it gets read. */}
                    {shown?.noteEdit ? (
                      <ZoomNoteEditor
                        key={`note-${at}`}
                        note={note ?? null}
                        cardName={shown.name}
                        save={shown.noteEdit.save}
                      />
                    ) : note ? (
                      <Text style={styles.zoomNote}>{`\u201C${note}\u201D`}</Text>
                    ) : null}
                    {/* Keyed on the shelf position so a half-typed note
                      does not ride along to the next card. */}
                    {offer ? (
                      <ZoomOfferForm key={shelf ? at : "own"} offer={offer} />
                    ) : null}
                    {have || Object.keys(picks).length > 0 ? (
                      <ZoomHaveForm
                        key={`have-${shelf ? at : "own"}`}
                        have={have}
                        picks={picks}
                        onPicks={setPicks}
                        sent={sent}
                        onReview={() => setReviewing(true)}
                        onViewOffer={
                          have?.onViewOffer ? () => closeThen(have.onViewOffer) : undefined
                        }
                      />
                    ) : null}
                  </View>
                ) : null}
                {/*
                 * A quiet X in the corner, last so it sits over the title.
                 * The sentence that used to sit under the bar and say a
                 * tap closes went with round 13: a tap off the panel or
                 * on the card still closes, and the corner says so
                 * without a line of text.
                 */}
                <Tap
                  onPress={close}
                  accessibilityLabel="Close"
                  style={styles.zoomClose}
                >
                  <Ionicons name="close" size={22} color={colors.textSecondary} />
                </Tap>
                {shown?.manage ? (
                  <ZoomManage
                    key={`manage-${at}`}
                    manage={shown.manage}
                    onDone={close}
                  />
                ) : null}
              </Animated.View>
            </KeyboardAvoidingView>
          </View>
        </Animated.View>
        {/*
         * The review, over the viewer: the one place the offer is sent.
         * The screen's door reloads the Feed behind the result, and the
         * viewer marks its cards from the result at once, so "Sending…"
         * settles when the server answers. The viewer stays open; its
         * strip is the confirmation.
         */}
        {reviewing && door ? (
          <OfferReviewSheet
            postId={door.postId}
            /* The "+" adds cards from your binders to a binder offer
               (offer-plus.tsx). Never on a Flare (founder, 2026-12-03):
               "I have it" names only what the Flare asks for. */
            addFromBinders={door.verb === "want"}
            posterName={door.posterName}
            lines={Object.entries(picks).map(([flareId, quantity]) => ({
              flareId,
              name: haveOf(flareId)?.name ?? "one card",
              imageUrl: artOf(flareId).imageUrl,
              printingLabel: artOf(flareId).caption,
              quantity,
              max: haveOf(flareId)?.remaining ?? 1,
            }))}
            onChange={(flareId, quantity) => {
              const next = { ...picks };
              if (quantity <= 0) delete next[flareId];
              else next[flareId] = quantity;
              setPicks(next);
            }}
            send={door.onOffer}
            /* A binder's words; a Flare's when these are undefined. */
            sendLabel={door.verb === "want" ? BINDER_OFFER_COPY.send : undefined}
            notePlaceholder={
              door.verb === "want" ? BINDER_OFFER_COPY.notePlaceholder : undefined
            }
            failure={door.failure}
            termsNote={
              door.accepts
                ? flareTermsNote(door.posterName, door.accepts.trade, door.accepts.cash)
                : null
            }
            onSent={(outcome) => {
              /* A door that says it itself: the picks go, the viewer
                 closes, and the screen speaks once it has. */
              if (door.onSent) {
                const said = door.onSent;
                setPicks({});
                setReviewing(false);
                closeThen(said);
                return;
              }
              const refused = outcome.refused ?? [];
              const taken = Object.keys(picks).filter((id) => !refused.includes(id));
              setSent((previous) => ({
                flareIds: [...(previous?.flareIds ?? []), ...taken],
                refused: refused.map((id) => haveOf(id)?.name ?? "one card"),
              }));
              setPicks({});
              setReviewing(false);
            }}
            onClose={() => setReviewing(false)}
          />
        ) : null}
      </Modal>
    </>
  );
}

/** One card in `OfferCardViewer`: what it shows, and the key it is removed by. */
export interface OfferViewerCard {
  key: string;
  imageUrl: string | null;
  name: string;
  /** The printing, under the name. */
  caption?: string | null;
}

/**
 * THE CLASSIC FULL VIEW, FOR THE CARDS IN AN OFFER BEING BUILT.
 *
 * The founder (build 122), on the review before an offer goes: tapping
 * a card opens "the classic CardFlare full-card view: blurred
 * background, card large, swipe left/right between all cards in the
 * offer", with "Remove from offer" in it. This is the zoom's look built
 * from the zoom's own parts (the blur, `ZoomArt`, the paging rail, the
 * corner X), but owned by the review rather than by a thumbnail:
 * CardImage's zoom lives inside the thumbnail that opened it, and here
 * the thumbnail is the thing being removed.
 *
 * Remove takes the shown card out at once, no confirm. The caller drops
 * it from `cards`; the viewer stays on the same place in the row, which
 * is now the next card, or the one before when the last went, and
 * closes itself when nothing is left.
 */
export function OfferCardViewer({
  cards,
  index,
  onClose,
  onRemove,
  removeLabel,
  below,
}: {
  cards: OfferViewerCard[];
  /** The card it opens on. */
  index: number;
  onClose: () => void;
  onRemove: (key: string) => void;
  removeLabel: string;
  /** Anything else under the card, for the shown one: the review's stepper. */
  below?: (key: string) => ReactNode;
}) {
  const window = useWindowDimensions();
  const [at, setAt] = useState(Math.max(0, Math.min(index, cards.length - 1)));
  const rail = useRef<ScrollView>(null);
  const fade = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(fade, { toValue: 1, duration: 160, useNativeDriver: true }).start();
  }, [fade]);

  const close = () => {
    Animated.timing(fade, { toValue: 0, duration: 120, useNativeDriver: true }).start(
      () => onClose(),
    );
  };

  const shelf = cards.length > 1;
  const heightHero = Math.floor(((window.height - 320) * 63) / 88);
  const hero = Math.min(Math.round(window.width * 0.7), heightHero, 340);
  const page = hero + PEEK_GAP;
  const sidePad = (window.width - hero) / 2;

  /* A card went: stay where we were, which is now the next card (or the
     one before, when it was the last); nothing left, and the view goes. */
  const count = cards.length;
  useEffect(() => {
    if (count === 0) {
      onClose();
      return;
    }
    const next = Math.min(at, count - 1);
    if (next !== at) setAt(next);
    rail.current?.scrollTo({ x: next * page, animated: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);

  const shown = cards[Math.min(at, cards.length - 1)];
  if (!shown) return null;

  return (
    <Modal visible transparent animationType="none" onRequestClose={close}>
      <Animated.View style={[styles.zoomBackdrop, { opacity: fade }]}>
        <BlurView
          intensity={40}
          tint="dark"
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        <Pressable style={StyleSheet.absoluteFill} onPress={close} />
        <View style={styles.zoomFill} pointerEvents="box-none">
          <Animated.View
            style={[
              styles.zoomPanel,
              { width: window.width },
              {
                transform: [
                  {
                    scale: fade.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.97, 1],
                    }),
                  },
                ],
              },
            ]}
          >
            <Pressable style={{ alignSelf: "stretch" }} onPress={close}>
              <Text
                style={[styles.title, { textAlign: "center", paddingHorizontal: spacing(9) }]}
                numberOfLines={1}
              >
                {shown.name}
              </Text>
              <Text
                style={[styles.muted, { textAlign: "center", paddingHorizontal: spacing(9) }]}
                numberOfLines={1}
              >
                {shown.caption ?? "Any printing"}
              </Text>
            </Pressable>
            <View
              style={{
                width: window.width,
                marginHorizontal: -spacing(4),
                height: Math.round((hero * 88) / 63),
              }}
            >
              <ScrollView
                ref={rail}
                horizontal
                scrollEnabled={shelf}
                showsHorizontalScrollIndicator={false}
                {...IMMEDIATE_TOUCHES}
                snapToInterval={page}
                snapToAlignment="start"
                decelerationRate="fast"
                disableIntervalMomentum
                contentOffset={{ x: at * page, y: 0 }}
                style={{ flex: 1 }}
                contentContainerStyle={{
                  paddingHorizontal: sidePad,
                  gap: PEEK_GAP,
                  alignItems: "center",
                }}
                onMomentumScrollEnd={(event) => {
                  const landed = Math.round(event.nativeEvent.contentOffset.x / page);
                  if (landed >= 0 && landed < cards.length) setAt(landed);
                }}
              >
                {cards.map((card) => (
                  <ZoomArt
                    key={card.key}
                    imageUrl={card.imageUrl}
                    name={card.name}
                    cardNumber=""
                    width={hero}
                    state="open"
                  />
                ))}
              </ScrollView>
            </View>
            <View style={[styles.zoomBar, { alignItems: "center" }]}>
              {/* Held at one height, so Remove does not jump between a
                  card with a stepper and one without. */}
              {below && cards.some((card) => below(card.key)) ? (
                <View style={{ minHeight: 44, justifyContent: "center" }}>
                  {below(shown.key)}
                </View>
              ) : null}
              <Tap
                onPress={() => onRemove(shown.key)}
                accessibilityRole="button"
                accessibilityLabel={`${removeLabel}: ${shown.name}`}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: spacing(1.5),
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: colors.borderStrong,
                  backgroundColor: "rgba(0,0,0,0.55)",
                  paddingHorizontal: spacing(4),
                  paddingVertical: spacing(2.5),
                }}
              >
                <Ionicons name="trash-outline" size={16} color={colors.danger} />
                <Text style={{ color: colors.danger, fontSize: 15, fontWeight: "700" }}>
                  {removeLabel}
                </Text>
              </Tap>
            </View>
            <Tap onPress={close} accessibilityLabel="Close" style={styles.zoomClose}>
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </Tap>
          </Animated.View>
        </View>
      </Animated.View>
    </Modal>
  );
}

export function Card({
  children,
  style,
  onLayout,
}: PropsWithChildren<{
  style?: StyleProp<ViewStyle>;
  /** Measured, for a layer that has to be sized to the block: a worn scene. */
  onLayout?: (event: LayoutChangeEvent) => void;
}>) {
  return (
    <View style={[styles.card, style]} onLayout={onLayout}>
      {children}
    </View>
  );
}

export function Title({ children }: PropsWithChildren) {
  return <Text style={styles.title}>{children}</Text>;
}

export function Body({ children }: PropsWithChildren) {
  return <Text style={styles.body}>{children}</Text>;
}

export function Muted({ children }: PropsWithChildren) {
  return <Text style={styles.muted}>{children}</Text>;
}

/** The solid red of a button that cannot be undone; the website's too. */
export const DANGER_SOLID = "#e5484d";

export function Button({
  label,
  onPress,
  busy = false,
  disabled = false,
  variant = "primary",
  mark,
}: {
  label: string;
  onPress: () => void;
  busy?: boolean;
  /** Inert without the spinner — e.g. while "Posted ✓" is on display. */
  disabled?: boolean;
  /** "danger": solid red, white words - Delete your account. */
  variant?: "primary" | "secondary" | "danger";
  /** Drawn after the label, in its line: the PRO mark on a door to Pro. */
  mark?: ReactNode;
}) {
  return (
    <Tap
      onPress={onPress}
      disabled={busy || disabled}
      style={[
        styles.button,
        variant === "secondary" && styles.buttonSecondary,
        variant === "danger" && { backgroundColor: DANGER_SOLID },
        /* Red reads as "go": until it may be pressed, it looks it. */
        variant === "danger" && disabled && !busy && { opacity: 0.4 },
        busy && { opacity: 0.7 },
      ]}
    >
      {busy && (
        <ActivityIndicator
          size="small"
          color={
            variant === "primary"
              ? colors.accentContrast
              : variant === "danger"
                ? "#ffffff"
                : colors.textPrimary
          }
        />
      )}
      <Text
        style={[
          styles.buttonLabel,
          variant === "secondary" && { color: colors.textPrimary },
          variant === "danger" && { color: "#ffffff" },
        ]}
      >
        {label}
        {mark ? <> {mark}</> : null}
      </Text>
    </Tap>
  );
}

/**
 * A Button that works out its own pending state from the work it starts.
 *
 * The founder's report: "when clicking 'post all'... it kinda just
 * stalls there. The button should give you immediate feedback... so
 * people don't feel they have to click it multiple times." Every button
 * that reaches the network needed the same three lines of state, and
 * three lines copied nine times is three lines forgotten on the tenth.
 *
 * Hand it an async onPress: it disables, shows the spinner and the
 * pending label until the promise settles, and refuses re-entry while
 * in flight. Unmount-safe, because a room can navigate away mid-post.
 */
export function AsyncButton({
  label,
  pendingLabel,
  onPress,
  disabled = false,
  variant = "primary",
}: {
  label: string;
  /** What it says while working. "Posting…" beats a bare spinner. */
  pendingLabel: string;
  onPress: () => Promise<unknown>;
  disabled?: boolean;
  variant?: "primary" | "secondary" | "danger";
}) {
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  const running = useRef(false);

  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );

  return (
    <Button
      label={busy ? pendingLabel : label}
      busy={busy}
      disabled={disabled}
      variant={variant}
      onPress={() => {
        if (running.current) return;
        running.current = true;
        setBusy(true);
        void Promise.resolve(onPress())
          .catch(() => {
            // The screen's own error line is the truthful report; a
            // button must not be the thing that swallows a page.
          })
          .finally(() => {
            running.current = false;
            if (alive.current) setBusy(false);
          });
      }}
    />
  );
}

export function Input(props: TextInputProps) {
  return (
    <TextInput
      placeholderTextColor={colors.textMuted}
      {...props}
      /*
       * After the spread and merged, never before it. A caller that
       * only wants a taller box — the deck-list paste field asks for
       * minHeight and top-aligned text — used to replace this whole
       * style, and the field lost its border, its background and its
       * padding: a placeholder floating on the card with nothing round
       * it. HandleInput has always done it this way; now so does this.
       */
      style={[styles.input, props.style]}
    />
  );
}

/**
 * A handle field: an input with the at-sign drawn inside it.
 *
 * Inside rather than beside, so this input keeps the same left edge as
 * whatever name field sits above it. A prefix outside the box pushes the
 * text in by its own width, and a ragged left edge on a two-field form
 * is exactly the "all over the place" the founder has called out.
 */
export function HandleInput(props: TextInputProps) {
  return (
    <View style={{ justifyContent: "center" }}>
      <Text style={styles.handlePrefix}>@</Text>
      <TextInput
        placeholderTextColor={colors.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        {...props}
        style={[styles.input, styles.handleInput]}
      />
    </View>
  );
}

export function ErrorLine({ message }: { message: string | null }) {
  if (!message) return null;
  return <Text style={styles.error}>{message}</Text>;
}

/**
 * The one loading state, everywhere something is still on its way.
 *
 * It used to be a line of muted "Loading…" text in the top-left corner
 * of whatever screen was waiting, which the founder called out on the
 * Room: "not pretty to go into a room and there's just this tiny
 * 'loading' text in top left." So a centred green spinner instead, with
 * room around it, and a one-line label only where the label says
 * something the spinner does not (which room, for instance).
 */
export function Loading({ label }: { label?: string }) {
  return (
    <View
      style={styles.loading}
      accessibilityRole="progressbar"
      accessibilityLabel="Loading"
    >
      <ActivityIndicator size="large" color={colors.accent} />
      {label ? <Muted>{label}</Muted> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    minHeight: 240,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing(2),
  },
  card: {
    get backgroundColor() {
      return colors.surface;
    },
    get borderColor() {
      return colors.border;
    },
    borderWidth: 1,
    borderRadius: radius.card,
    padding: spacing(4),
    gap: spacing(2),
  },
  title: { color: colors.textPrimary, fontSize: 18, fontWeight: "700" },
  body: { color: colors.textSecondary, fontSize: 15, lineHeight: 22 },
  muted: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing(2),
    backgroundColor: colors.accent,
    borderRadius: radius.control,
    paddingVertical: spacing(3),
    paddingHorizontal: spacing(5),
    minHeight: 48,
  },
  buttonSecondary: {
    get backgroundColor() {
      return colors.elevated;
    },
    get borderColor() {
      return colors.border;
    },
    borderWidth: 1,
  },
  buttonLabel: { color: colors.accentContrast, fontSize: 15, fontWeight: "700" },
  input: {
    backgroundColor: colors.canvas,
    get borderColor() {
      return colors.border;
    },
    borderWidth: 1,
    borderRadius: radius.control,
    color: colors.textPrimary,
    fontSize: 16,
    paddingVertical: spacing(3),
    paddingHorizontal: spacing(3.5),
    minHeight: CONTROL_HEIGHT,
  },
  /* Room for the at-sign, which is drawn over this padding. */
  handleInput: { paddingLeft: spacing(7) },
  handlePrefix: {
    position: "absolute",
    left: spacing(3.5),
    color: colors.textMuted,
    fontSize: 16,
    zIndex: 1,
  },
  error: { color: colors.danger, fontSize: 14 },
  /* The screen behind, blurred and darkened (the BlurView under it). */
  zoomBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  zoomFill: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: spacing(5),
  },
  /* No panel: no fill, no border. The words and the card float on the
     blur; only the side padding keeps the words off the edges. */
  zoomPanel: {
    paddingHorizontal: spacing(4),
    paddingVertical: spacing(2),
    gap: spacing(3),
    alignItems: "center",
  },
  zoomBar: {
    alignSelf: "stretch",
    gap: spacing(2),
  },
  /* The two lines over the button: small and muted, under the card. */
  zoomAsk: { color: colors.textMuted, fontSize: 12, textAlign: "center" },
  zoomMore: {
    position: "absolute",
    top: spacing(1),
    left: spacing(1),
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  zoomMoreMenu: {
    position: "absolute",
    top: spacing(1) + 44,
    left: spacing(1),
    minWidth: 160,
    borderRadius: radius.control,
    borderWidth: 1,
    overflow: "hidden",
  },
  zoomMoreItem: {
    paddingHorizontal: spacing(4),
    paddingVertical: spacing(3),
  },
  zoomClose: {
    position: "absolute",
    top: spacing(1),
    right: spacing(1),
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  /* Words on the blur, no box: "we delete all the black box views";
     centred like the card's name above them (the founder, 2026-11-27:
     "the text for you offered this isn't centered"). */
  zoomSaid: {
    alignSelf: "stretch",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing(2),
    paddingHorizontal: spacing(1),
  },
  zoomStep: {
    width: 32,
    height: 32,
    borderRadius: radius.control,
    borderWidth: 1,
    get borderColor() {
      return colors.border;
    },
    alignItems: "center",
    justifyContent: "center",
  },
  zoomStepGlyph: { color: colors.textPrimary, fontSize: 18, fontWeight: "700" },
  zoomNote: {
    color: colors.textSecondary,
    fontSize: 13,
    fontStyle: "italic",
    textAlign: "center",
  },
  zoomLooking: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: "600",
    flexShrink: 1,
  },
  /* One line, centred, its height held even when it is empty. */
  zoomStatus: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing(1),
    minHeight: 18,
    marginTop: spacing(1),
    paddingHorizontal: spacing(2),
  },
  zoomBelow: {
    alignSelf: "stretch",
    gap: spacing(2),
  },
  zoomSlab: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: "700",
    textAlign: "center",
  },
  zoomPledge: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: "center",
  },
});

/**
 * The note on one card: one line to type in, the examples in its
 * placeholder. Used by the
 * composer's card editor and by "Edit note" under an open card. The
 * website's CardNoteField is the same
 * (src/components/flares/card-note-field.tsx).
 */
export function CardNoteField({
  value,
  onChange,
  cardName,
}: {
  value: string;
  onChange: (next: string) => void;
  cardName: string;
}) {
  return (
    <View style={{ gap: spacing(1.5) }}>
      <Text style={{ color: colors.textSecondary, fontSize: 13 }}>{CARD_NOTE_LABEL}</Text>
      <Input
        value={value}
        onChangeText={onChange}
        maxLength={CARD_NOTE_MAX}
        placeholder={CARD_NOTE_PLACEHOLDER}
        accessibilityLabel={`Note on ${cardName}`}
      />
    </View>
  );
}

/**
 * The note under your own card, with the way to change it: the reason
 * other people read when they open it, and on Wanted near you.
 */
function ZoomNoteEditor({
  note,
  cardName,
  save,
}: {
  note: string | null;
  cardName: string;
  save: (note: string | null) => Promise<string | null>;
}) {
  const [saved, setSaved] = useState(note);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!editing) {
    return (
      <View style={{ alignItems: "center", gap: spacing(1) }}>
        {saved ? <Text style={styles.zoomNote}>{`\u201C${saved}\u201D`}</Text> : null}
        <Tap
          accessibilityLabel={saved ? "Edit note" : "Add a note"}
          onPress={() => {
            setText(saved ?? "");
            setEditing(true);
          }}
        >
          <Text style={{ color: colors.accent, fontSize: 13, fontWeight: "700" }}>
            {saved ? "Edit note" : "Add a note"}
          </Text>
        </Tap>
      </View>
    );
  }

  return (
    <View style={{ alignSelf: "stretch", gap: spacing(2) }}>
      <CardNoteField value={text} onChange={setText} cardName={cardName} />
      <View style={{ flexDirection: "row", gap: spacing(2) }}>
        <View style={{ flex: 1 }}>
          <Button
            label="Save"
            busy={busy}
            onPress={() => {
              setBusy(true);
              setError(null);
              save(text.trim() || null)
                .then((stored) => {
                  setSaved(stored);
                  setEditing(false);
                })
                .catch(() => setError("Could not save that. Try again in a moment."))
                .finally(() => setBusy(false));
            }}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button label="Cancel" variant="secondary" onPress={() => setEditing(false)} />
        </View>
      </View>
      <ErrorLine message={error} />
    </View>
  );
}

/**
 * "Graded?" under your own card on offer: pick the grader and the grade
 * (or Authentic), or take it back to raw. The website's is the same
 * (src/components/cards/card-image-zoom.tsx ZoomSlabEditor).
 */
function ZoomSlabEditor({
  slab,
  save,
}: {
  slab: Slab | null;
  save: (slab: Slab | null) => Promise<Slab | null>;
}) {
  const [saved, setSaved] = useState(slab);
  const [editing, setEditing] = useState(false);
  const [grader, setGrader] = useState<string>(slab?.grader ?? SLAB_GRADERS[0]);
  const [grade, setGrade] = useState<number | null>(slab ? slab.grade : 10);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const store = (next: Slab | null) => {
    setBusy(true);
    setError(null);
    save(next)
      .then((stored) => {
        setSaved(stored);
        setEditing(false);
      })
      .catch(() => setError("Could not save that. Try again in a moment."))
      .finally(() => setBusy(false));
  };

  if (!editing) {
    return (
      <View style={{ alignItems: "center", gap: spacing(1) }}>
        {saved ? <Text style={styles.zoomSlab}>{slabTag(saved)}</Text> : null}
        <Tap
          accessibilityLabel={saved ? "Edit grade" : "Graded?"}
          onPress={() => {
            setGrader(saved?.grader ?? SLAB_GRADERS[0]);
            setGrade(saved ? saved.grade : 10);
            setEditing(true);
          }}
        >
          <Text style={{ color: colors.accent, fontSize: 13, fontWeight: "700" }}>
            {saved ? "Edit grade" : "Graded?"}
          </Text>
        </Tap>
      </View>
    );
  }

  const chip = (label: string, on: boolean, onPress: () => void) => (
    <Tap
      key={label}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        borderRadius: 999,
        borderWidth: 1,
        borderColor: on ? colors.accent : colors.border,
        backgroundColor: on ? colors.accent : "transparent",
        paddingHorizontal: spacing(3),
        paddingVertical: spacing(1),
      }}
    >
      <Text
        style={{
          color: on ? colors.accentContrast : colors.textSecondary,
          fontSize: 14,
          fontWeight: "600",
        }}
      >
        {label}
      </Text>
    </Tap>
  );

  return (
    <View style={{ alignSelf: "stretch", gap: spacing(2) }}>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel="Grader"
        style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing(1.5) }}
      >
        {SLAB_GRADERS.map((name) => chip(name, grader === name, () => setGrader(name)))}
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityLabel="Grade"
        contentContainerStyle={{ gap: spacing(1.5) }}
      >
        {SLAB_GRADES.map((value) =>
          chip(String(value), grade === value, () => setGrade(value)),
        )}
        {chip("Authentic", grade === null, () => setGrade(null))}
      </ScrollView>
      <View style={{ flexDirection: "row", gap: spacing(2) }}>
        <View style={{ flex: 1 }}>
          <Button label="Save" busy={busy} onPress={() => store({ grader, grade })} />
        </View>
        {saved ? (
          <View style={{ flex: 1 }}>
            <Button label="Not graded" variant="secondary" onPress={() => store(null)} />
          </View>
        ) : null}
        <View style={{ flex: 1 }}>
          <Button label="Cancel" variant="secondary" onPress={() => setEditing(false)} />
        </View>
      </View>
      <ErrorLine message={error} />
    </View>
  );
}

/**
 * The card at full size in the viewer, saying what its thumbnail says:
 * a found card in black and white with the green FOUND band at its
 * foot, an offered one dimmed with OFFERED. ONE language, on the
 * thumbnail and on the card opened from it - the founder, "it's
 * important we have a universal language across the app."
 */
function ZoomArt({
  imageUrl,
  name,
  cardNumber,
  width,
  state,
}: {
  imageUrl: string | null;
  name: string;
  cardNumber: string;
  width: number;
  state: "open" | "offered" | "found";
}) {
  const height = Math.round((width * 88) / 63);
  const box = { width, height, borderRadius: radius.control };
  const art = !imageUrl ? (
    <NoArt name={name} cardNumber={cardNumber} large style={box} />
  ) : state === "found" ? (
    <FoundArt uri={imageUrl} width={width} height={height} borderRadius={radius.control} />
  ) : (
    <RemoteImage
      uri={imageUrl}
      contentFit="contain"
      style={{ ...box, backgroundColor: colors.canvas }}
    />
  );
  /* Offered, opened: the card whole and bright. The OFFERED band sat on
     its name and type line (the founder, 2026-11-27: "see how there's
     overlap? fix that"), and the words under the card already say it.
     A found card keeps its band ("with the green 'found' thing at
     bottom"). */
  if (state === "open" || state === "offered") return art;
  return (
    <View style={{ ...box, overflow: "hidden" }}>
      {art}
      <StateBand state={state} large />
    </View>
  );
}

/**
 * The ⋯ in an open card's corner, on your own Flare in a room: Found it
 * and Take down, two rows with room between them, so a thumb in a busy
 * shop never takes a card down when it meant Found it. Either one
 * closes the card view; Take down keeps its undo toast on the board.
 */
function ZoomManage({
  manage,
  onDone,
}: {
  manage: {
    found: () => Promise<void>;
    takeDown: () => Promise<void>;
    done?: () => Promise<void>;
  };
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await work();
      onDone();
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Tap
        onPress={() => setOpen((value) => !value)}
        accessibilityLabel="Manage this Flare"
        style={styles.zoomMore}
      >
        <Ionicons name="ellipsis-horizontal" size={22} color={colors.textSecondary} />
      </Tap>
      {open ? (
        <View
          style={[
            styles.zoomMoreMenu,
            { borderColor: colors.border, backgroundColor: colors.elevated },
          ]}
        >
          <Tap
            onPress={() => void run(manage.found)}
            disabled={busy}
            accessibilityLabel="Found it"
            style={styles.zoomMoreItem}
          >
            <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "600" }}>
              Found it
            </Text>
          </Tap>
          <View style={{ height: 1, backgroundColor: colors.border }} />
          {/* "Mark it done" (2026-12-27): it was an underlined link
              under every one of your rows in the room. */}
          {manage.done ? (
            <>
              <Tap
                onPress={() => void run(manage.done!)}
                disabled={busy}
                accessibilityLabel={MARK_IT_DONE}
                style={styles.zoomMoreItem}
              >
                <Text
                  style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "600" }}
                >
                  {MARK_IT_DONE}
                </Text>
              </Tap>
              <View style={{ height: 1, backgroundColor: colors.border }} />
            </>
          ) : null}
          <Tap
            onPress={() => void run(manage.takeDown)}
            disabled={busy}
            accessibilityLabel="Take down"
            style={styles.zoomMoreItem}
          >
            <Text style={{ color: colors.danger, fontSize: 15, fontWeight: "600" }}>
              Take down
            </Text>
          </Tap>
        </View>
      ) : null}
    </>
  );
}

/**
 * The copies in one pocket of your own binder (founder, 2026-12-04):
 * "should say quantity in the binder too ... should have a way to
 * lessen quantity inside binders". The app's one Stepper, 1 to 99,
 * saved as it moves; the count shows at once and the server follows.
 * Taking the card out is still holding it and dropping it on Remove.
 */
function ZoomCopiesEditor({
  quantity,
  name,
  save,
}: {
  quantity: number;
  name: string;
  save: (quantity: number) => Promise<void>;
}) {
  const [value, setValue] = useState(quantity);
  const [failed, setFailed] = useState(false);
  return (
    <View style={{ alignItems: "center", gap: spacing(1.5) }}>
      <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: "600" }}>
        {value === 1 ? "1 copy in this pocket" : `${value} copies in this pocket`}
      </Text>
      <Stepper
        value={value}
        min={1}
        max={99}
        label={`copies of ${name}`}
        onChange={(next) => {
          const before = value;
          setValue(next);
          setFailed(false);
          save(next).catch(() => {
            setValue(before);
            setFailed(true);
          });
        }}
      />
      {failed ? <ErrorLine message="Could not save that. Try again." /> : null}
    </View>
  );
}
