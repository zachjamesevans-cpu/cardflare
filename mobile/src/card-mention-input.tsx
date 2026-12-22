import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import * as Haptics from "expo-haptics";
import { useEffect, useRef, useState } from "react";
import {
  ScrollView,
  Text,
  type TextInputProps,
  type StyleProp,
  type TextStyle,
  View,
} from "react-native";
import Animated, { FadeIn, FadeOut, useReducedMotion } from "react-native-reanimated";

import type { StackParams } from "../App";
import { getCardPage, searchCards, type CardHit } from "./api";
import {
  activeQuery,
  distinctLabel,
  editWithMentions,
  insertMention,
  mentionLabel,
  mentionSegments,
  orderMentions,
  shortPrinting,
  variantTag,
  type CardMention,
} from "./card-mentions";
import { useLabFlag } from "./lab-flags";
import { RemoteImage } from "./remote-image";
import { colors, radius, spacing } from "./theme";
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
    .slice(0, 12)
    .map(({ rank: _rank, order: _order, ...pick }) => {
      void _rank;
      void _order;
      return pick;
    });
}

function useSuggestions(query: string | null, context: MentionPick[]) {
  const [picks, setPicks] = useState<MentionPick[]>([]);
  const generation = useRef(0);
  useEffect(() => {
    const mine = ++generation.current;
    if (query === null) {
      setPicks([]);
      return;
    }
    const { search, tag } = splitQuery(query);
    if (search.length < 2) {
      /* "@" alone, or one letter: the conversation's cards, then recent. */
      const seen = new Set<string>();
      setPicks(
        [...context, ...recent]
          .filter((pick) => {
            const key = `${pick.cardId}:${pick.printingId}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return !search || pick.name.toLowerCase().includes(search.toLowerCase());
          })
          .slice(0, 8),
      );
      return;
    }
    const timer = setTimeout(() => {
      void searchCards(search)
        .then(({ cards }) => {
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
          setPicks(
            [...near, ...found]
              .filter((pick) => {
                const key = `${pick.cardId}:${pick.printingId}`;
                if (seen.has(key)) return false;
                seen.add(key);
                return true;
              })
              .slice(0, 12),
          );
        })
        .catch(() => {
          if (mine === generation.current) setPicks([]);
        });
    }, 150);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);
  return picks;
}

/**
 * The menu, floating just above the field: a dark rounded panel with
 * about four rows showing and the rest a scroll away. Each row: the
 * printing's art, the name, the number and printing, and a short
 * variant badge when the printing is one.
 */
function MentionMenu({ picks, onPick }: { picks: MentionPick[]; onPick: (pick: MentionPick) => void }) {
  const reduce = useReducedMotion();
  if (picks.length === 0) return null;
  return (
    <Animated.View
      entering={reduce ? undefined : FadeIn.duration(160)}
      exiting={reduce ? undefined : FadeOut.duration(120)}
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: "100%",
        marginBottom: spacing(2),
        maxHeight: 4 * 58 + 8,
        borderRadius: radius.card,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.elevated,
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
          const tag = variantTag(pick.printingLabel);
          return (
            <Tap
              key={`${pick.cardId}:${pick.printingId}`}
              onPress={() => onPick(pick)}
              accessibilityRole="button"
              accessibilityLabel={`${pick.name}${tag ? `, ${tag}` : ""}, ${pick.cardNumber}`}
              style={{
                minHeight: 58,
                flexDirection: "row",
                alignItems: "center",
                gap: spacing(3),
                paddingHorizontal: spacing(3),
              }}
            >
              <View
                style={{
                  width: 36,
                  height: 50,
                  borderRadius: 3,
                  overflow: "hidden",
                  backgroundColor: colors.surface,
                }}
              >
                <RemoteImage uri={pick.imageUrl} contentFit="contain" style={{ width: 36, height: 50 }} />
              </View>
              <View style={{ flex: 1, gap: 1 }}>
                <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "600" }}>
                  {pick.name}
                </Text>
                <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 12 }}>
                  {[pick.cardNumber, shortPrinting(pick.printingLabel)].filter(Boolean).join(" · ")}
                </Text>
              </View>
              {tag ? (
                <Text
                  style={{
                    color: colors.textSecondary,
                    fontSize: 11,
                    fontWeight: "700",
                    paddingHorizontal: 6,
                    paddingVertical: 2,
                    borderRadius: 6,
                    borderWidth: 1,
                    borderColor: colors.border,
                    overflow: "hidden",
                  }}
                >
                  {tag}
                </Text>
              ) : null}
            </Tap>
          );
        })}
      </ScrollView>
    </Animated.View>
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
  ...rest
}: Omit<TextInputProps, "value" | "onChangeText"> & {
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
  const picks = useSuggestions(open ? open.query : null, context);
  const menuShown = on && picks.length > 0;
  useEffect(() => {
    onMenu?.(menuShown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menuShown]);
  /*
   * A field drawn from styled children does not shrink back on iOS when
   * it is emptied: after a send the box kept its tall height and pushed
   * the bar up (2026-12-22). Emptied, it starts again as a fresh field,
   * focused so the keyboard stays.
   */
  const [epoch, setEpoch] = useState(0);
  const wasFilled = useRef(value.length > 0);
  useEffect(() => {
    if (value.length === 0 && wasFilled.current) {
      setEpoch((n) => n + 1);
      setCursor(0);
    }
    wasFilled.current = value.length > 0;
  }, [value]);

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

  return (
    <View style={{ position: "relative" }}>
      <MentionMenu picks={picks} onPick={pick} />
      <Input
        key={epoch}
        autoFocus={epoch > 0}
        {...rest}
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
  /** Instead of the card page: the comments sheet's own preview. */
  onOpenCard?: (mention: CardMention) => void;
  text: string;
  mentions?: readonly CardMention[] | null;
  style?: StyleProp<TextStyle>;
  /** On a lime bubble (your own message): dark, bold and underlined. */
  onAccent?: boolean;
}) {
  const on = useLabFlag("cardMentionsEnabled");
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  if (!on || !mentions || mentions.length === 0) return <Text style={style}>{text}</Text>;
  return (
    <Text style={style}>
      {mentionSegments(text, mentions).map((segment, index) =>
        segment.mention ? (
          <Text
            key={index}
            onPress={() => {
              const mention = segment.mention!;
              if (onOpenCard) onOpenCard(mention);
              else navigation.navigate("Card", { cardId: mention.cardId, printingId: mention.printingId });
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
            {/* The card's name in green, no "@" (2026-12-22, the founder:
                "it shouldn't have the @ in the comment. should just be the
                green text"). The "@" stays in the stored text, where it
                marks the mention. */}
            {segment.text.slice(1)}
          </Text>
        ) : (
          <Text key={index}>{segment.text}</Text>
        ),
      )}
    </Text>
  );
}

/**
 * A mention's card, floating over a conversation that is itself a sheet
 * (the comments): its art for that exact printing, name, number and
 * printing, and View card for the whole page. A tap off it closes it
 * and the comment being typed is just as it was.
 */
export function MentionPreview({
  mention,
  onClose,
  onOpenCard,
}: {
  mention: CardMention | null;
  onClose: () => void;
  onOpenCard: (mention: CardMention) => void;
}) {
  const [page, setPage] = useState<{
    name: string;
    number: string;
    imageUrl: string | null;
    label: string | null;
  } | null>(null);
  useEffect(() => {
    if (!mention) return;
    let live = true;
    setPage(null);
    void getCardPage(mention.cardId)
      .then(({ page: read }) => {
        if (!live) return;
        const art = mention.printingId
          ? (read.card.arts ?? []).find((entry) => (entry.printingIds ?? []).includes(mention.printingId as string))
          : undefined;
        setPage({
          name: read.card.name,
          number: read.card.number,
          imageUrl: art?.imageUrl ?? read.card.imageUrl ?? null,
          label: shortPrinting(art?.label) || null,
        });
      })
      .catch(() => {
        if (live) setPage({ name: mention.label, number: "", imageUrl: null, label: null });
      });
    return () => {
      live = false;
    };
  }, [mention]);
  if (!mention) return null;
  return (
    <Animated.View
      entering={FadeIn.duration(160)}
      exiting={FadeOut.duration(120)}
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 50,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Tap
        onPress={onClose}
        accessibilityLabel="Close"
        style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.6)" }}
      />
      <View style={{ alignItems: "center", gap: spacing(3), paddingHorizontal: spacing(6) }}>
        <View style={{ width: 200, aspectRatio: 63 / 88, borderRadius: 10, overflow: "hidden", backgroundColor: colors.elevated }}>
          {page?.imageUrl ? (
            <RemoteImage uri={page.imageUrl} contentFit="contain" style={{ width: "100%", height: "100%" }} />
          ) : null}
        </View>
        <View style={{ alignItems: "center", gap: 2 }}>
          <Text style={{ color: colors.textPrimary, fontSize: 18, fontWeight: "700" }}>
            {page?.name ?? mention.label}
          </Text>
          {page && (page.number || page.label) ? (
            <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
              {[page.number, page.label].filter(Boolean).join(" · ")}
            </Text>
          ) : null}
        </View>
        <Tap
          onPress={() => onOpenCard(mention)}
          accessibilityRole="button"
          style={{
            minHeight: 44,
            paddingHorizontal: spacing(5),
            borderRadius: 999,
            alignItems: "center",
            justifyContent: "center",
            borderWidth: 1,
            borderColor: colors.borderStrong,
            backgroundColor: colors.surface,
          }}
        >
          <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "600" }}>View card</Text>
        </Tap>
      </View>
    </Animated.View>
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
