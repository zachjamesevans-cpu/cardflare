import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  type TextInput,
  useWindowDimensions,
  type TextInputProps,
  type StyleProp,
  type TextStyle,
  View,
} from "react-native";
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  LinearTransition,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { StackParams } from "../App";
import { searchCards, type CardHit } from "./api";
import {
  activeQuery,
  distinctLabel,
  editWithMentions,
  insertMention,
  mentionLabel,
  mentionSegments,
  orderMentions,
  variantTag,
  type CardMention,
} from "./card-mentions";
import { useLabFlag } from "./lab-flags";
import {
  artFor,
  prefetchMention,
  printingBadge,
  printingLine,
  rememberArt,
  type MentionArt,
} from "./mention-art";
import { FloatBackdrop } from "./float-backdrop";
import { RemoteImage } from "./remote-image";
import { colors, CONTROL_HEIGHT, gutter, radius, spacing } from "./theme";
import { Input, Tap } from "./ui";

/**
 * CARD MENTIONS, the app's half (experiment "cardMentionsEnabled",
 * src/lab-flags.ts): "@" in a comment or a message opens a small list
 * of cards just above the field, and a tap puts "@Roronoa Zoro" into
 * the sentence, tied to that exact printing. The rules (what opens a
 * query, how a mention is found again, what a server keeps) are the
 * shared ones in card-mentions.ts.
 *
 * The suggestions come from the catalogue search everything else uses
 * (GET /api/v1/cards), one printing per row so an alt art is its own
 * pick, after 150ms of quiet; a newer query supersedes an older one in
 * flight. With nothing typed yet, the cards the conversation is about
 * (`context`) and the ones you mentioned lately come first.
 */

/** Where each mention's "@" sits in the text. */
function mentionStarts(text: string, mentions: readonly CardMention[]): Set<number> {
  const starts = new Set<number>();
  let at = 0;
  for (const segment of mentionSegments(text, mentions)) {
    if (segment.mention) starts.add(at);
    at += segment.text.length;
  }
  return starts;
}

/** One row in the menu: an exact printing of a card. */
export interface MentionPick {
  cardId: string;
  printingId: string | null;
  name: string;
  cardNumber: string;
  printingLabel: string | null;
  imageUrl: string | null;
}

/* Cards mentioned this session, newest first: the empty "@"'s memory. */
const recent: MentionPick[] = [];
function remember(pick: MentionPick) {
  const at = recent.findIndex((r) => r.cardId === pick.cardId && r.printingId === pick.printingId);
  if (at >= 0) recent.splice(at, 1);
  recent.unshift(pick);
  recent.splice(8);
}

const VARIANT_WORDS: Record<string, string> = {
  alt: "AA",
  aa: "AA",
  sp: "SP",
  manga: "Manga",
  promo: "Promo",
};

/** "zoro alt" -> search "zoro", rows whose printing is an alt art first. */
function splitQuery(query: string): { search: string; tag: string | null } {
  const words = query.trim().split(/\s+/);
  const last = words[words.length - 1]?.toLowerCase() ?? "";
  const tag = words.length > 1 ? (VARIANT_WORDS[last] ?? null) : null;
  return { search: tag ? words.slice(0, -1).join(" ") : query.trim(), tag };
}

/**
 * How well a card's name answers the query, lower first: the exact
 * name, a whole word of it ("zoro" in "Roronoa Zoro"), a word starting
 * with it ("Zoroark"), then anything else the search sent.
 */
function nameRank(name: string, number: string, q: string): number {
  const n = name.toLowerCase();
  if (number.toLowerCase() === q) return 0;
  if (n === q) return 1;
  const words = n.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const asked = q.split(/\s+/).filter(Boolean);
  if (asked.every((word) => words.includes(word))) return 2;
  if (asked.every((word) => words.some((w) => w.startsWith(word)))) return 3;
  return 4;
}

/**
 * The search's cards as rows: each card's leading printing, then only
 * its real variants (alt art, SP, manga, promo), at most three a card,
 * so one card with seven foils does not fill the list. "zoro alt" keeps
 * the alt art rows only.
 */
function picksOf(hits: CardHit[], query: string, tag: string | null): MentionPick[] {
  const q = query.trim().toLowerCase();
  const rows: (MentionPick & { rank: number; order: number })[] = [];
  hits.forEach((hit, order) => {
    const number = hit.cardNumber ?? "";
    const base = hit.printings.find((p) => p.id === hit.basePrintingId) ?? hit.printings[0];
    const variants = hit.printings.filter((p) => p !== base && variantTag(p.label) !== null);
    const chosen = (tag
      ? hit.printings.filter((p) => variantTag(p.label) === tag)
      : [base, ...variants].filter(Boolean)
    ).slice(0, 3);
    const rank = nameRank(hit.name, number, q);
    for (const printing of chosen.length > 0 ? chosen : [null]) {
      rows.push({
        cardId: hit.id,
        printingId: printing?.id ?? null,
        name: hit.name,
        cardNumber: number,
        printingLabel: printing?.label ?? null,
        imageUrl: printing?.imageUrl ?? null,
        rank,
        order,
      });
    }
  });
  return rows
    .sort((a, b) => a.rank - b.rank || a.order - b.order)
    .slice(0, ROWS_MAX)
    .map(({ rank: _rank, order: _order, ...pick }) => {
      void _rank;
      void _order;
      return pick;
    });
}

/* Searches already answered, by their words: typed again, or typed back
   over after a backspace, they show at once (2026-12-23). */
const searched = new Map<string, CardHit[]>();
/* As many rows as a scrolling list wants; the floating menu shows four. */
const ROWS_MAX = 30;
const SEARCH_PAUSE_MS = 120;

/** Every row shown is a picture the preview may want: kept and warmed. */
function keepArt(picks: MentionPick[]) {
  for (const pick of picks) {
    rememberArt(pick.cardId, pick.printingId, {
      name: pick.name,
      number: pick.cardNumber,
      imageUrl: pick.imageUrl,
      label: pick.printingLabel,
    });
  }
}

function useSuggestions(query: string | null, context: MentionPick[]) {
  const [picks, setPicks] = useState<MentionPick[]>([]);
  /* The server is being asked and nothing answered these words yet. */
  const [searching, setSearching] = useState(false);
  const generation = useRef(0);
  useEffect(() => {
    const mine = ++generation.current;
    setSearching(false);
    if (query === null) {
      setPicks([]);
      return;
    }
    const { search, tag } = splitQuery(query);
    if (search.length < 2) {
      /* "@" alone, or one letter: the conversation's cards, then recent. */
      const seen = new Set<string>();
      keepArt(context);
      setPicks(
        [...context, ...recent]
          .filter((pick) => {
            const key = `${pick.cardId}:${pick.printingId}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return !search || pick.name.toLowerCase().includes(search.toLowerCase());
          })
          .slice(0, 20),
      );
      return;
    }
    const show = (cards: CardHit[]) => {
      if (mine !== generation.current) return;
          /* The conversation's cards and the ones mentioned lately that
             answer the words go first: "@sha" in a chat about Shanks is
             Shanks, before any other card whose name starts "Sha". */
          const q = search.toLowerCase();
          const near = [...context, ...recent].filter((pick) =>
            pick.name.toLowerCase().split(/[^\p{L}\p{N}]+/u).some((word) => word.startsWith(q)),
          );
          const found = picksOf(cards, search, tag);
          const seen = new Set<string>();
          const rows = [...near, ...found]
            .filter((pick) => {
              const key = `${pick.cardId}:${pick.printingId}`;
              if (seen.has(key)) return false;
              seen.add(key);
              return true;
            })
            .slice(0, ROWS_MAX);
          keepArt(rows);
          setPicks(rows);
          setSearching(false);
    };
    /* Asked before: drawn now, no wait and no flash of an empty list. */
    const known = searched.get(search.toLowerCase());
    if (known) {
      show(known);
      return;
    }
    /* While the server is asked, the last rows stay up rather than the
       list emptying and filling again. */
    setSearching(true);
    const timer = setTimeout(() => {
      void searchCards(search)
        .then(({ cards }) => {
          searched.set(search.toLowerCase(), cards);
          show(cards);
        })
        .catch(() => {
          if (mine !== generation.current) return;
          setPicks([]);
          setSearching(false);
        });
    }, SEARCH_PAUSE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);
  return { picks, searching };
}

function rowLine(pick: MentionPick): string {
  return printingLine(pick.cardNumber, pick.printingLabel);
}

function rowBadge(pick: MentionPick): string | null {
  return printingBadge(pick.printingLabel);
}

const ROW_HEIGHT = 64;

/**
 * The menu, floating just above the field: a dark rounded panel with
 * about four rows showing and the rest a scroll away. It opens in 180ms,
 * grows and shrinks smoothly as rows come and go, and never moves the
 * field or the keyboard: it floats over the comments.
 */
function MentionMenu({
  picks,
  onPick,
  reach = 0,
}: {
  picks: MentionPick[];
  onPick: (pick: MentionPick) => void;
  reach?: number;
}) {
  const reduce = useReducedMotion();
  if (picks.length === 0) return null;
  return (
    <Animated.View
      entering={reduce ? undefined : FadeIn.duration(180).easing(Easing.out(Easing.cubic))}
      exiting={reduce ? undefined : FadeOut.duration(120)}
      layout={reduce ? undefined : LinearTransition.duration(150)}
      style={{
        position: "absolute",
        left: 0,
        /* Across the whole composer, the send button's column too, so no
           comment or its ⋯ shows beside it (2026-12-23). */
        right: -reach,
        bottom: "100%",
        marginBottom: spacing(2),
        maxHeight: 4 * ROW_HEIGHT + 8,
        borderRadius: radius.card,
        borderWidth: 1,
        borderColor: "rgba(255,255,255,0.10)",
        /* Solid: nothing behind it reads through. */
        backgroundColor: colors.surface,
        shadowColor: "#000",
        shadowOpacity: 0.45,
        shadowRadius: 14,
        shadowOffset: { width: 0, height: 6 },
        overflow: "hidden",
        zIndex: 20,
      }}
    >
      <ScrollView keyboardShouldPersistTaps="always" contentContainerStyle={{ paddingVertical: 4 }}>
        {picks.map((pick) => {
          const badge = rowBadge(pick);
          const line = rowLine(pick);
          return (
            <Tap
              key={`${pick.cardId}:${pick.printingId}`}
              onPress={() => onPick(pick)}
              accessibilityRole="button"
              accessibilityLabel={`${pick.name}${badge ? `, ${badge}` : ""}, ${line}`}
              style={{
                minHeight: ROW_HEIGHT,
                flexDirection: "row",
                alignItems: "center",
                gap: spacing(3),
                paddingHorizontal: spacing(3),
              }}
            >
              <View
                style={{
                  width: 40,
                  height: 56,
                  borderRadius: 4,
                  overflow: "hidden",
                  backgroundColor: "rgba(255,255,255,0.06)",
                }}
              >
                <RemoteImage uri={pick.imageUrl} contentFit="cover" style={{ width: 40, height: 56 }} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "600" }}>
                  {pick.name}
                </Text>
                <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 12.5 }}>
                  {line}
                </Text>
              </View>
              {badge ? (
                <Text
                  style={{
                    color: colors.textSecondary,
                    fontSize: 11,
                    fontWeight: "700",
                    paddingHorizontal: 7,
                    paddingVertical: 3,
                    borderRadius: 6,
                    borderWidth: 1,
                    borderColor: "rgba(255,255,255,0.14)",
                    overflow: "hidden",
                  }}
                >
                  {badge}
                </Text>
              ) : null}
            </Tap>
          );
        })}
      </ScrollView>
    </Animated.View>
  );
}

/** An "@" being typed: its rows, whether more are on the way, and the pick. */
export interface MentionSuggestions {
  query: string;
  picks: MentionPick[];
  searching: boolean;
  choose: (pick: MentionPick) => void;
}

/**
 * The suggestions as a plain list filling the room they are given: the
 * comments sheet draws it in the comments' place while an "@" is typed,
 * the way Instagram does (2026-12-23). A row is the card's picture, its
 * name, its number and rarity, and its variant at the right: no box, no
 * border, no divider. Taps keep the keyboard.
 */
export function MentionList({ suggestions }: { suggestions: MentionSuggestions }) {
  const { picks, searching, choose } = suggestions;
  return (
    <ScrollView
      keyboardShouldPersistTaps="always"
      keyboardDismissMode="none"
      contentContainerStyle={{ paddingBottom: spacing(2) }}
    >
      {searching && picks.length === 0 ? (
        <View style={{ height: 44, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator size="small" color={colors.textMuted} />
        </View>
      ) : null}
      {!searching && picks.length === 0 && suggestions.query.trim().length >= 2 ? (
        <Text style={{ color: colors.textMuted, fontSize: 14, paddingHorizontal: gutter, paddingVertical: spacing(3) }}>
          No cards found
        </Text>
      ) : null}
      {picks.map((pick) => {
        const badge = rowBadge(pick);
        const line = rowLine(pick);
        return (
          <Pressable
            key={`${pick.cardId}:${pick.printingId}`}
            onPress={() => choose(pick)}
            accessibilityRole="button"
            accessibilityLabel={`${pick.name}${badge ? `, ${badge}` : ""}, ${line}`}
            style={({ pressed }) => ({
              minHeight: ROW_HEIGHT,
              flexDirection: "row",
              alignItems: "center",
              gap: spacing(3),
              paddingHorizontal: gutter,
              backgroundColor: pressed ? "rgba(255,255,255,0.06)" : "transparent",
            })}
          >
            <View style={{ width: 40, height: 56, borderRadius: 4, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.06)" }}>
              {pick.imageUrl ? (
                <RemoteImage uri={pick.imageUrl} contentFit="cover" style={{ width: 40, height: 56 }} />
              ) : null}
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "600" }}>
                {pick.name}
              </Text>
              <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 13 }}>
                {line}
              </Text>
            </View>
            {badge ? (
              <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: "700" }}>{badge}</Text>
            ) : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/**
 * A text field that takes card mentions. With the experiment off it is
 * the ordinary Input, untouched. On, the mentions in it draw in lime
 * as you type, and `mentions` follows the text: an edit inside one
 * turns it back into plain words, one backspace at its end removes it.
 */
export function MentionInput({
  value,
  onChangeText,
  mentions,
  onMentions,
  context = [],
  onMenu,
  inputRef,
  menuReach = 0,
  onSuggestions,
  ...rest
}: Omit<TextInputProps, "value" | "onChangeText"> & {
  /**
   * The suggestions handed to the screen to draw in its own list (the
   * comments sheet, where they take the comments' place, 2026-12-23)
   * instead of the floating menu. Null when no "@" is being typed.
   */
  onSuggestions?: (state: MentionSuggestions | null) => void;
  /** How far past the field's right edge the @ list may stretch. */
  menuReach?: number;
  /** The field itself, so a screen can give it the cursor back. */
  inputRef?: React.Ref<TextInput>;
  /** Told when the card list opens and closes: a sheet can make room. */
  onMenu?: (open: boolean) => void;
  value: string;
  onChangeText: (next: string) => void;
  mentions: CardMention[];
  onMentions: (next: CardMention[]) => void;
  /** The cards the conversation is about, first in an empty "@". */
  context?: MentionPick[];
}) {
  const on = useLabFlag("cardMentionsEnabled");
  const [cursor, setCursor] = useState(value.length);
  const [forced, setForced] = useState<{ start: number; end: number } | undefined>(undefined);
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  /* An "@" that starts a mention already made is that mention, not a
     new query: the cursor after "@Shanks (AA)" opens nothing. */
  const raw = on ? activeQuery(value, cursor) : null;
  const query = raw && !mentionStarts(value, mentions).has(raw.start) ? raw : null;
  const open = query && query.start !== dismissedAt ? query : null;
  const { picks, searching } = useSuggestions(open ? open.query : null, context);
  const menuShown = on && picks.length > 0;
  useEffect(() => {
    onMenu?.(menuShown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menuShown]);
  /* The pick, always the latest, behind one function that never changes,
     for a screen drawing the list itself. */
  const pickRef = useRef<(choice: MentionPick) => void>(() => {});
  const choose = useCallback((choice: MentionPick) => pickRef.current(choice), []);
  const openKey = open ? `${open.start}:${open.query}` : null;
  useEffect(() => {
    if (!onSuggestions) return;
    onSuggestions(on && open ? { query: open.query, picks, searching, choose } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, openKey, picks, searching]);

  if (!on) {
    return <Input value={value} onChangeText={onChangeText} {...rest} />;
  }

  const change = (next: string) => {
    const edited = editWithMentions(value, next, mentions);
    if (edited.text !== next) {
      /* A whole mention went in one backspace: the cursor stays where it was cut. */
      const cut = edited.text.length - (value.length - cursor);
      setForced({ start: Math.max(0, cut), end: Math.max(0, cut) });
    }
    onChangeText(edited.text);
    onMentions(edited.mentions);
    if (dismissedAt !== null && !activeQuery(edited.text, cursor)) setDismissedAt(null);
  };

  const pick = (choice: MentionPick) => {
    if (!open) return;
    Haptics.selectionAsync().catch(() => {});
    const label = distinctLabel(
      mentionLabel(choice.name, choice.printingLabel),
      choice.cardNumber,
      mentions,
      choice.cardId,
      choice.printingId,
    );
    const placed = insertMention(value, open.start, cursor, label);
    const mention: CardMention = { label, cardId: choice.cardId, printingId: choice.printingId };
    onChangeText(placed.text);
    onMentions(orderMentions(placed.text, [...mentions, mention]));
    remember(choice);
    setCursor(placed.cursor);
    /* The menu keeps taps (keyboardShouldPersistTaps), so the field keeps
       its focus and the keyboard stays up. */
    setForced({ start: placed.cursor, end: placed.cursor });
  };
  pickRef.current = pick;

  return (
    <View style={{ position: "relative" }}>
      {onSuggestions ? null : <MentionMenu picks={picks} onPick={pick} reach={menuReach} />}
      {/* One field for its whole life: it used to be rebuilt each time it
          was emptied, and on a send that put the keyboard down and back
          up and dropped the sheet with it (2026-12-23). */}
      <Input
        {...({ ref: inputRef } as object)}
        {...rest}
        /* iOS keeps a field drawn from styled words at its tallest once
           emptied: held to one line while empty, it starts small again
           without being rebuilt. */
        style={[rest.style, value.length === 0 ? { height: CONTROL_HEIGHT } : null]}
        onChangeText={change}
        selection={forced}
        onSelectionChange={(event) => {
          setCursor(event.nativeEvent.selection.end);
          if (forced) setForced(undefined);
        }}
        onBlur={(event) => {
          if (query) setDismissedAt(query.start);
          rest.onBlur?.(event);
        }}
      >
        {/* The words as typed, the mentions in lime: drawn inside the
            field so a mention reads as one the moment it goes in. */}
        <Text>
          {mentionSegments(value, mentions).map((segment, index) =>
            segment.mention ? (
              <Text key={index} style={{ color: colors.accent, fontWeight: "600" }}>
                {segment.text}
              </Text>
            ) : (
              <Text key={index}>{segment.text}</Text>
            ),
          )}
        </Text>
      </Input>
    </View>
  );
}

/**
 * A sent comment or message with its mentions in lime, each a tap away
 * from that exact card (the card page, floating over the conversation,
 * opened on the mentioned printing's art). Plain text when there are
 * none or the experiment is off, exactly as before.
 */
export function MentionText({
  text,
  mentions,
  style,
  onAccent = false,
  onOpenCard,
}: {
  /** Instead of the card page: the comments sheet's own preview, told
      where on screen the name was tapped so the card can rise from it. */
  onOpenCard?: (mention: CardMention, origin?: { x: number; y: number }) => void;
  text: string;
  mentions?: readonly CardMention[] | null;
  style?: StyleProp<TextStyle>;
  /** On a lime bubble (your own message): dark, bold and underlined. */
  onAccent?: boolean;
}) {
  const on = useLabFlag("cardMentionsEnabled");
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  /* A mention on screen has its card read and its picture warmed once,
     so a tap draws the art on the preview's first frame. */
  useEffect(() => {
    if (!on || !mentions) return;
    for (const mention of mentions) void prefetchMention(mention);
  }, [on, mentions]);
  if (!on || !mentions || mentions.length === 0) return <Text style={style}>{text}</Text>;
  return (
    <Text style={style}>
      {mentionSegments(text, mentions).map((segment, index) =>
        segment.mention ? (
          <Text
            key={index}
            onPress={(event) => {
              const mention = segment.mention!;
              Haptics.selectionAsync().catch(() => {});
              if (onOpenCard) {
                onOpenCard(mention, { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY });
              } else {
                navigation.navigate("Card", { cardId: mention.cardId, printingId: mention.printingId });
              }
            }}
            accessibilityRole="link"
            accessibilityLabel={`${segment.text.slice(1)}, card`}
            suppressHighlighting={false}
            style={
              onAccent
                ? { color: colors.accentContrast, fontWeight: "800", textDecorationLine: "underline" }
                : { color: colors.accent, fontWeight: "600" }
            }
          >
            {/* "@Perona" in green, the "@" kept, as a name is on Instagram
                (2026-12-23, the founder: "Keep the @ symbol visible in both
                the composer and published comments"). */}
            {segment.text}
          </Text>
        ) : (
          <Text key={index}>{segment.text}</Text>
        ),
      )}
    </Text>
  );
}

/**
 * A mention's card, picked up to look at (2026-12-23, the founder: "the
 * interaction should feel like picking up a trading card to inspect it").
 *
 * It rises from where the name was tapped to the middle of the room above
 * the keyboard on one spring, while the screen behind dims and blurs; a
 * tap off it or a swipe down sends it back to the name. The keyboard, the
 * draft and the sheet underneath are never touched, so closing it is
 * being back in the conversation exactly as it was. The art is the one
 * mention-art.ts already holds when it can: no empty box first.
 */
export function MentionPreview({
  mention,
  origin,
  keyboardHeight = 0,
  onClose,
  onOpenCard,
}: {
  mention: CardMention | null;
  /** Where the name was tapped, in screen points. */
  origin?: { x: number; y: number } | null;
  /** The room the keyboard takes: the card fits above it. */
  keyboardHeight?: number;
  onClose: () => void;
  onOpenCard: (mention: CardMention) => void;
}) {
  const reduce = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  /* The mention on show, held through the closing animation. */
  const [held, setHeld] = useState<CardMention | null>(null);
  const [from, setFrom] = useState<{ x: number; y: number } | null>(null);
  const [known, setKnown] = useState<MentionArt | null>(null);
  const progress = useSharedValue(0);
  const drag = useSharedValue(0);

  /* The room above the keyboard, and the card as big as fits in it. */
  const roomTop = insets.top + 24;
  const roomBottom = height - Math.max(keyboardHeight, insets.bottom) - 24;
  const textRoom = 150;
  const cardWidth = Math.round(
    Math.min(width * 0.68, ((roomBottom - roomTop - textRoom) * 63) / 88),
  );
  const cardHeight = Math.round((cardWidth * 88) / 63);
  const centreY = roomTop + (roomBottom - roomTop - textRoom) / 2;

  const finishClose = () => {
    setHeld(null);
    setKnown(null);
    drag.value = 0;
  };
  const close = () => {
    progress.value = reduce
      ? withTiming(0, { duration: 120 }, (done) => done && runOnJS(finishClose)())
      : withTiming(0, { duration: 220, easing: Easing.out(Easing.cubic) }, (done) => {
          if (done) runOnJS(finishClose)();
        });
    onClose();
  };

  useEffect(() => {
    if (!mention) return;
    setHeld(mention);
    setFrom(origin ?? null);
    setKnown(artFor(mention));
    drag.value = 0;
    progress.value = 0;
    progress.value = reduce
      ? withTiming(1, { duration: 150 })
      : withSpring(1, { damping: 26, stiffness: 300, mass: 0.9 });
    let live = true;
    if (!artFor(mention)?.imageUrl) {
      void prefetchMention(mention).then(() => {
        if (live) setKnown(artFor(mention));
      });
    }
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mention]);

  /* Rising from the tapped name to the middle, and back to it on close. */
  const startX = (from?.x ?? width / 2) - width / 2;
  const startY = (from?.y ?? centreY) - centreY;
  const cardStyle = useAnimatedStyle(() => {
    const p = progress.value;
    if (reduce) return { opacity: p };
    return {
      opacity: Math.min(1, p * 2.5),
      transform: [
        { translateX: startX * (1 - p) },
        { translateY: startY * (1 - p) + drag.value },
        { scale: 0.18 + 0.82 * p - Math.min(drag.value, 240) / 2400 },
      ],
    };
  });
  const backStyle = useAnimatedStyle(() => ({
    opacity: progress.value * (1 - Math.min(drag.value, 300) / 450),
  }));

  const swipe = Gesture.Pan()
    .activeOffsetY(8)
    .onUpdate((event) => {
      drag.value = Math.max(0, event.translationY);
    })
    .onEnd((event) => {
      if (event.translationY > 90 || event.velocityY > 800) {
        runOnJS(close)();
      } else {
        drag.value = withSpring(0, { damping: 22, stiffness: 260 });
      }
    });

  if (!held) return null;
  const shown = known ?? { name: held.label, number: "", imageUrl: null, label: null };
  const detail = shown.number ? printingLine(shown.number, shown.label) : "";
  const badge = printingBadge(shown.label);

  return (
    <GestureHandlerRootView
      style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 50 }}
      pointerEvents="box-none"
    >
      <Animated.View
        style={[{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }, backStyle]}
      >
        <FloatBackdrop />
        <Tap
          onPress={close}
          accessibilityLabel="Close"
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
        />
      </Animated.View>
      <GestureDetector gesture={swipe}>
        <Animated.View
          style={[
            {
              position: "absolute",
              left: 0,
              right: 0,
              top: centreY - cardHeight / 2,
              alignItems: "center",
              gap: spacing(3),
            },
            cardStyle,
          ]}
        >
          <View
            style={{
              width: cardWidth,
              height: cardHeight,
              borderRadius: Math.round(cardWidth * 0.045),
              backgroundColor: colors.elevated,
              shadowColor: "#000",
              shadowOpacity: 0.55,
              shadowRadius: 24,
              shadowOffset: { width: 0, height: 14 },
            }}
          >
            <View
              style={{
                flex: 1,
                borderRadius: Math.round(cardWidth * 0.045),
                overflow: "hidden",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {/* Until the art is known: the card's name on its shape,
                  never a black box. */}
              {!shown.imageUrl ? (
                <Text
                  style={{
                    color: colors.textMuted,
                    fontSize: 15,
                    fontWeight: "600",
                    textAlign: "center",
                    paddingHorizontal: spacing(4),
                  }}
                >
                  {shown.name}
                </Text>
              ) : null}
              {shown.imageUrl ? (
                <RemoteImage
                  uri={shown.imageUrl}
                  contentFit="cover"
                  style={{ position: "absolute", width: cardWidth, height: cardHeight }}
                />
              ) : null}
            </View>
          </View>
          <View style={{ alignItems: "center", gap: 3, paddingHorizontal: spacing(6) }}>
            <Text
              numberOfLines={1}
              style={{ color: colors.textPrimary, fontSize: 20, fontWeight: "700" }}
            >
              {shown.name}
            </Text>
            {detail || badge ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
                {detail ? (
                  <Text numberOfLines={1} style={{ color: colors.textSecondary, fontSize: 14 }}>
                    {detail}
                  </Text>
                ) : null}
                {badge ? (
                  <Text
                    style={{
                      color: colors.textSecondary,
                      fontSize: 11,
                      fontWeight: "700",
                      paddingHorizontal: 7,
                      paddingVertical: 2,
                      borderRadius: 6,
                      borderWidth: 1,
                      borderColor: "rgba(255,255,255,0.14)",
                      overflow: "hidden",
                    }}
                  >
                    {badge}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </View>
          <Tap
            onPress={() => {
              const opened = held;
              finishClose();
              progress.value = 0;
              onOpenCard(opened);
            }}
            accessibilityRole="button"
            style={{
              minHeight: 48,
              paddingHorizontal: spacing(6),
              borderRadius: radius.control,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: colors.accent,
            }}
          >
            <Text style={{ color: colors.accentContrast, fontSize: 15, fontWeight: "700" }}>
              View card details
            </Text>
          </Tap>
        </Animated.View>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}

/** A Feed post's cards as mention picks: the empty "@"'s first rows. */
export function mentionCardsOf(
  feed: readonly { kind: string; postId?: string; cards?: unknown }[],
  postId: string | null,
): MentionPick[] {
  if (!postId) return [];
  const post = feed.find((item) => item.kind === "hunt" && item.postId === postId) as
    | {
        cards: {
          cardId: string;
          cardName: string;
          cardNumber: string;
          imageUrl: string | null;
          printingId?: string | null;
          printingLabel?: string | null;
        }[];
      }
    | undefined;
  return (post?.cards ?? []).map((card) => ({
    cardId: card.cardId,
    printingId: card.printingId ?? null,
    name: card.cardName,
    cardNumber: card.cardNumber,
    printingLabel: card.printingLabel ?? null,
    imageUrl: card.imageUrl,
  }));
}
