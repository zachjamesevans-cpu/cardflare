import { foundLast } from "@/lib/feed/card-copy";
import Link from "next/link";
import {
  CheckCircle2,
  ChevronRight,
  Crosshair,
  Banknote,
  Heart,
  MessageCircle,
} from "lucide-react";

import { FeedTile, haveFor } from "@/components/feed/feed-tile";
import { FlareCarousel, SingleFlare } from "@/components/feed/flare-carousel";
import {
  InYourOffer,
  OfferCardsButton,
  PostMenu,
  PostOffer,
  UnlessHidden,
} from "@/components/feed/post-actions";
import { GuestChip } from "@/components/feed/feed-person";
import { PostSocial } from "@/components/feed/post-social";
import { PlayerAvatar } from "@/components/players/player-avatar";
import { cardCountLabel, postSubject } from "@/lib/feed/card-copy";
import type { ZoomCard } from "@/components/cards/card-image-zoom";
import type { HuntItem } from "@/lib/feed/repository";
import { HUNTS_ENABLED } from "@/lib/players/hunts-enabled";
import { flareTerms } from "@/lib/local/offer-message";
import { shortMiles } from "@/lib/nearby/shared";

/**
 * One Flare on the Feed, drawn as a post.
 *
 * A post is one person, one caption, one or many cards. The header
 * says who and which way ("is looking for" or "is offering") and how many
 * cards, and a post in a hunt says "is hunting" and names it, the name
 * the door to it; the caption is theirs. The cards are slides - the picture beside what
 * matters about it - and the whole list is one press away with the
 * toggles to say which you have. The heart and the thread belong to
 * the post. The app draws the same card natively
 * (mobile/src/flare-feed-card.tsx).
 *
 * THE POST OWNS THE OFFER. The picks a viewer makes along the cards
 * are the post's (`PostOffer`), so closing the viewer keeps them and
 * "2 in your offer · Review" says so under the cards until they are
 * sent. And a post that was just taken down leaves the list on the
 * same paint as its toast (`UnlessHidden`). Both are client wrappers
 * around this server-rendered card: the state is theirs, the markup
 * stays here.
 */

/**
 * How long ago, in the shortest true form.
 *
 * Under a minute is "now", not "1m ago": the composer's preview draws
 * the post the instant it is written, and a post written this second
 * that claimed a minute's age was the audit's first finding. The app's
 * `agoFrom` says the same (mobile/src/flare-feed-card.tsx).
 */
export function agoFrom(iso: string | null | undefined): string {
  /* A time that does not parse says nothing rather than "NaNd ago". */
  const at = iso ? Date.parse(iso) : Number.NaN;
  if (!Number.isFinite(at)) return "";
  const seconds = Math.max(0, (Date.now() - at) / 1000);
  if (seconds < 60) return "now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

/**
 * "Under 2 mi", "4 mi": the one distance style everywhere a person is
 * (2026-12-26), shortMiles in src/lib/nearby/shared.ts.
 */
export function awayLabel(miles: number): string {
  return shortMiles(miles);
}

/**
 * What the person did, in two words.
 *
 * A Flare points one of two ways: wanted, or offered up. The count of
 * cards is its own chip beside this, so the line itself stays short.
 *
 * A finished post says so HERE and nowhere else. The founder, on the
 * All found / All gone line under the cards: "Delete... Just
 * clutters the feed. Remember, contextual." So the status line the
 * post already has changes tense instead: "found it" for one card,
 * "found them all" for several, "offered it all" for an offer. The
 * app's `statusLabel` says the same words (mobile/src/flare-feed-card.tsx).
 */
function statusLabel(item: HuntItem): string {
  if (item.completed) {
    if (item.direction === "showcase") return "offered it all";
    return item.total === 1 ? "found it" : "found them all";
  }
  if (item.direction === "showcase") return "is offering";
  /* A post in a hunt says what it did to the hunt, and names it after
     the words (see FlareStatus). The founder, on taking the hunt picker
     out of the composer: "in the feed it'll say 'so and so updated
     their hunt' or 'so and so added a new hunt'." The hunt's first post
     started it; every later one added to it. */
  /* With Hunts hidden (hunts-enabled.ts) every post reads as a plain Flare. */
  if (!HUNTS_ENABLED || !item.hunt) return "is looking for";
  if (item.hunt.started) return "started a hunt:";
  return `added ${item.total} ${item.total === 1 ? "card" : "cards"} to`;
}

/**
 * The crosshair and the words: CardFlare's status line.
 *
 * A small muted reticle, then "is looking for" (or "is offering") in the
 * secondary text colour. It was lime with a glow; lime is kept for
 * primary actions, the selected tab and new activity counts, so the line
 * now reads as a quiet caption under the name. The words keep the two
 * directions apart. One component, so nothing else draws the pair. A
 * finished post trades the reticle for a check-circle: nothing left to
 * aim at. The app's FlareStatus is the same.
 */
export function FlareStatus({
  label = "is looking for",
  done = false,
  hunt = null,
  linkHunt = true,
}: {
  label?: string;
  /** Kept for callers; the reticle no longer glows (see above). */
  glow?: boolean;
  /** The post is complete: the check-circle instead of the crosshair, no glow. */
  done?: boolean;
  /**
   * The hunt the post went up in, named after the words - "is hunting
   * Ace <3" - and the door to it. This replaced the "Ace <3 · View
   * hunt" line under the post, which was the only sign it belonged to
   * a hunt and the easiest thing on it to miss.
   */
  hunt?: { id: string; name: string; started?: boolean } | null;
  /** False in the composer's preview, where there is nowhere to go yet. */
  linkHunt?: boolean;
}) {
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-text-secondary">
      {done ? (
        <CheckCircle2
          className="size-3.5 shrink-0 text-text-muted"
          strokeWidth={1.75}
          aria-hidden="true"
        />
      ) : (
        <Crosshair
          className="size-3.5 shrink-0 text-text-muted"
          strokeWidth={1.75}
          aria-hidden="true"
        />
      )}
      <span className="shrink-0">{label}</span>
      {/* The hunt as a name, not a button: white words and a small grey
          chevron, so it reads as a place that opens rather than the card
          wanted ("Green Zoro"), without the weight of a pill. The founder:
          "still dont think that big button for straw hat crew is the best
          option" - "lets try option a". The app draws the same. */}
      {HUNTS_ENABLED &&
        hunt &&
        (linkHunt ? (
          <Link
            href={`/hunts/${hunt.id}`}
            aria-label={`View hunt ${hunt.name}`}
            className="flex min-w-0 items-center gap-0.5 font-bold text-text-primary hover:underline"
          >
            <span className="truncate">{hunt.name}</span>
            <ChevronRight
              className="size-3.5 shrink-0 text-text-muted"
              aria-hidden="true"
            />
          </Link>
        ) : (
          <span className="flex min-w-0 items-center font-bold text-text-primary">
            <span className="truncate">{hunt.name}</span>
          </span>
        ))}
    </span>
  );
}

/**
 * Trade or cash, on the Flare (founder, 2026-12-03): a small pill after
 * the status line. Only when cash is in it; trade only is the default
 * and goes unsaid. The app's TermsPill is the same.
 */
export function TermsPill({ terms }: { terms: string | null }) {
  if (!terms) return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-elevated px-2 py-0.5 text-[11px] font-bold text-text-secondary">
      <Banknote className="size-3" aria-hidden="true" />
      {terms}
    </span>
  );
}

export function FlareFeedCard({
  item,
  preview = false,
}: {
  item: HuntItem;
  /**
   * The composer's look before posting: the same card, with nothing
   * on it that would write to a post that does not exist yet.
   */
  preview?: boolean;
}) {
  const direction: "want" | "showcase" =
    item.direction === "showcase" ? "showcase" : "want";
  /* Found cards at the far right, whatever order they arrived in. */
  const cards = [...item.cards].sort(foundLast);
  const lead = cards[0];
  const single = item.total === 1 && lead;
  const post = {
    postId: item.postId,
    yours: item.yours || preview,
    posterId: item.playerId || null,
    posterName: item.displayName,
    accepts: { trade: item.acceptsTrade !== false, cash: item.acceptsCash === true },
  };
  /* What the menu, the offer button and the offer itself read. */
  const shape = {
    postId: item.postId,
    cards: cards,
    total: item.total,
    direction,
    yours: item.yours,
    completed: item.completed,
    /* A guest's post carries an empty id: nobody to block. */
    playerId: item.playerId || null,
    playerName: item.displayName,
    accepts: { trade: item.acceptsTrade !== false, cash: item.acceptsCash === true },
  };

  /* The zoom pages along the whole deck from any card. */
  const shelf: ZoomCard[] = cards.map((card) => ({
    imageUrl: card.imageUrl,
    exactName: card.cardName,
    cardNumber: card.cardNumber,
    caption: card.printingLabel ?? null,
    anyPrinting: !card.printingId,
    direction,
    lookingFor: card.quantity ?? null,
    stillNeeds: direction === "want" ? (card.remaining ?? null) : null,
    youHave: card.match ? { kind: card.match, count: 0 } : null,
    have: preview ? null : haveFor(card, post),
    note: card.cardNote ?? null,
    slab: card.slab ?? null,
    state: card.state ?? "open",
    /* A note or grade already saved is still shown; no card offers to
       add or change one any more (2026-12-22, the founder: the Flare's
       own note covers "who gets my card", and graded cards come back
       later, maybe as a Pro feature). */
  }));

  const tiles = cards.map((card, index) => (
    <FeedTile
      key={card.cardId}
      imageUrl={card.imageUrl}
      name={card.cardName}
      cardNumber={card.cardNumber}
      match={card.match}
      size="pager"
      state={card.state}
      direction={direction}
      have={preview ? null : haveFor(card, post)}
      slab={card.slab ?? null}
      siblings={shelf}
      position={index}
    />
  ));

  const article = (
    /* No panel: the post sits on the Feed's own green with a hairline
       under it, the app's FEED_LOOK "open". The founder (2026-10-11):
       "without the green 'blocks' in the feed ... the full background was
       just that dark gray green color". */
    <article className="flex flex-col gap-2.5 border-b border-border-strong/70 px-3 pt-1 pb-4">
      {/* The header: face, then the name with when and how far beside it,
          then the status line; the three dots at the right. "Your Flare"
          is a small label inside the name's row, never a line between
          posts. */}
      {/*
       * The face and the name open the profile; the status line sits
       * outside that link, because the hunt's name in it is a link of
       * its own and a link cannot hold another.
       */}
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <Link
            href={`/p/${item.playerId}`}
            tabIndex={-1}
            aria-hidden="true"
            className="shrink-0 rounded-full"
          >
            <PlayerAvatar
              displayName={item.displayName}
              seed={item.playerId}
              avatarUrl={item.avatarUrl}
              frame={item.frame}
              ring={item.ring}
              size="md"
            />
          </Link>
          <span className="flex min-w-0 flex-col gap-0.5">
            {/* When and how far sit on the name's line, the way Instagram
                writes "name • 2h", so the status line below has the width
                for a hunt's pill. The app draws the same. */}
            <span className="flex min-w-0 items-center gap-1.5">
              <Link
                href={`/p/${item.playerId}`}
                className="flex min-w-0 items-center gap-1.5 hover:underline"
              >
                <span className="truncate text-base font-extrabold text-text-primary">
                  {item.displayName}
                </span>
                {!item.playerId && <GuestChip />}
                {item.yours && !preview && (
                  <span className="shrink-0 rounded-full border border-border px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-text-muted uppercase">
                    Your Flare
                  </span>
                )}
                {/* On Nearby, somebody you follow: their post is here and
                    on Following, so the tag says which kind of near. */}
                {item.followed && !item.yours && (
                  <span className="shrink-0 rounded-full border border-border px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-text-muted uppercase">
                    Following
                  </span>
                )}
                {/* Not somebody you follow: a new player's suggestion,
                    with why in its title ("Popular in One Piece"). */}
                {item.suggested && !item.yours && (
                  <span
                    title={item.suggested}
                    className="shrink-0 rounded-full border border-accent/40 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-accent uppercase"
                  >
                    Suggested
                  </span>
                )}
              </Link>
              <span className="shrink-0 text-[13px] text-text-muted">
                · {agoFrom(item.postedAt)}
                {/* How far, on Nearby only: the founder (2026-11-27), the
                    Feed "is for people you follow, dont really need to
                    know how close they are to you." */}
                {"tab" in item &&
                  item.tab === "nearby" &&
                  typeof item.milesAway === "number" &&
                  ` · ${awayLabel(item.milesAway)}`}
              </span>
            </span>
            <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <FlareStatus
                label={statusLabel(item)}
                glow={direction === "want"}
                done={item.completed}
                hunt={HUNTS_ENABLED ? item.hunt : null}
                linkHunt={!preview}
              />
              {item.total > 1 && !(HUNTS_ENABLED && item.hunt) && (
                <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-[11px] font-bold text-text-secondary tabular-nums">
                  {item.total} cards
                </span>
              )}
              <TermsPill
                terms={flareTerms(
                  item.acceptsTrade !== false,
                  item.acceptsCash === true,
                )}
              />
            </span>
          </span>
        </div>
        {/* The three dots alone at the right: the full list and, on your
            own post, the progress ticks. Nothing renders when there is
            nothing to offer. */}
        {!preview && (
          <div className="flex shrink-0 items-center">
            <PostMenu post={shape} />
          </div>
        )}
      </div>

      {/* What they wrote with it. Nothing at all when they wrote nothing. */}
      {item.note && (
        <p className="text-sm leading-relaxed text-text-secondary">
          &ldquo;{item.note}&rdquo;
        </p>
      )}

      {/* No hunt line: the hunt is named in the status line and opens
          from there ("is hunting Ace <3"). */}

      {/* The cards: one beside its details, or slides. */}
      {single ? (
        <SingleFlare card={lead} tile={tiles[0]}>
          <p className="line-clamp-2 text-base leading-tight font-extrabold text-text-primary">
            {lead.cardName}
          </p>
          <p className="text-xs text-text-secondary">{lead.cardNumber}</p>
          <p className="mt-0.5 text-sm font-semibold text-accent tabular-nums">
            {cardCountLabel(lead, direction)}
          </p>
          <p className="truncate text-xs text-text-muted">
            {lead.printingLabel ?? "Any printing"}
          </p>
          {lead.match && (
            <p className="text-xs font-semibold text-accent">
              {lead.match === "exact" ? "You have this" : "You have another printing"}
            </p>
          )}
        </SingleFlare>
      ) : (
        <FlareCarousel
          cards={cards}
          direction={direction}
          tiles={tiles}
          post={preview ? null : shape}
        />
      )}

      {/* "2 in your offer · Review": the picks, while the viewer is
          closed. Nothing until something is picked. */}
      {!preview && <InYourOffer />}

      {/* No row of chips under the cards. The status line in the header
          already says which way the post points, in the accent, and the
          founder read "Looking for" twice on every post: "Delete the
          'looking for' and trade/cash buttons... It's redundant when it
          already says it at the top in bright green." */}
      {!single && item.youCanAnswer > 0 && (
        <p className="text-xs font-semibold text-accent">
          You can answer {item.youCanAnswer} of {item.total}
        </p>
      )}

      {/* Nothing else under the cards: no done line (the status line in
          the header says "found them all"), no count line, no list
          button, no progress button. Those wait behind the dots in the
          corner; the founder: "only visible when you need it". */}
      {/* The one button a post is for: somebody else's want, still open. */}
      {!preview && direction === "want" && !item.yours && !item.completed && (
        <div>
          <OfferCardsButton post={shape} />
        </div>
      )}

      {preview ? (
        <div className="flex items-center gap-4 text-sm font-medium text-text-secondary">
          <span className="flex items-center gap-1.5">
            <Heart className="size-5" aria-hidden="true" />0
          </span>
          <span className="flex items-center gap-1.5">
            <MessageCircle className="size-5" aria-hidden="true" />0
          </span>
        </div>
      ) : (
        <PostSocial
          postId={item.postId}
          likes={item.likes}
          liked={item.liked}
          comments={item.comments}
          offers={item.offers}
          message={
            item.yours || !lead?.flareId
              ? null
              : {
                  flareId: lead.flareId,
                  /* The post's name for several cards, not the lead's. */
                  cardName: postSubject(item),
                  posterName: item.displayName,
                }
          }
        />
      )}

      {/* No room on the post, neither "at Card Cavern" on the name line
          nor "Go to Card Cavern" at the foot; the founder: "kinda
          redundant. remove that type of... CTA everywhere". */}
    </article>
  );

  if (preview) return article;

  return (
    <UnlessHidden postId={item.postId} playerId={shape.playerId}>
      <PostOffer post={shape}>{article}</PostOffer>
    </UnlessHidden>
  );
}
