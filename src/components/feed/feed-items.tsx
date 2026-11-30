import Link from "next/link";
import { FirstFlareCard } from "@/components/feed/first-flare-card";
import { PostSocial } from "@/components/feed/post-social";
import {
  binderPhrase,
  lookingForLine,
  OPEN_BINDER,
  pickupLead,
  PICKUP_SHOWN,
} from "@/lib/feed/pickup-copy";
import { BinderCover } from "@/components/binder/binder-cover";
import type { ZoomCard } from "@/components/cards/card-image-zoom";
import { isBinderCover } from "@/lib/binder/covers";
import {
  SEE_EVENT,
  eventUpdateTitle,
  eventUpdateWhen,
} from "@/lib/feed/event-update-copy";
import {
  ChevronRight,
  CalendarClock,
  ClipboardList,
  Flame,
  MapPin,
  PackageCheck,
  Sparkles,
} from "lucide-react";

import { agoFrom, FlareFeedCard } from "@/components/feed/flare-feed-card";
import { FlareFeedCardCompact } from "@/components/feed/flare-feed-card-compact";
import { StorePostCard } from "@/components/feed/store-post-card";
import type { FeedView } from "@/lib/feed/views";
import { CardRail, FeedTile, TILE_CLASS, tileWidth } from "@/components/feed/feed-tile";
import { PostalAsk } from "@/components/feed/postal-ask";
import { GoingButton } from "@/components/nights/going-button";
import { PlayerAvatar } from "@/components/players/player-avatar";
import { VerifiedMark } from "@/components/stores/verified-mark";
import { FeedPerson, PersonLink } from "@/components/feed/feed-person";
import { WantedMessageButton } from "@/components/feed/wanted-message-button";
import { WantedSummaryCard } from "@/components/nearby/wanted-summary";
import { Card } from "@/components/ui/card";
import { buttonStyles } from "@/components/ui/button";
import type { FeedItem } from "@/lib/feed/repository";

/**
 * What one item of the Feed looks like.
 *
 * Split out of the page so the presentation can be rendered from fixtures
 * without a database behind it — this is a screen judged by eye, and a
 * screen judged by eye has to be lookable-at before it ships.
 */

/**
 * When the doors open, in the store's own clock.
 *
 * A board days out needs a day and an hour and nothing else. The room's
 * formatter says "open since", which is true of an event underway and wrong
 * about every board this line is drawn for.
 */
function doorsAt(startsAt: string | null, timeZone: string): string {
  if (!startsAt) return "Taking Flares early";

  return `Doors ${new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(new Date(startsAt))}`;
}

/**
 * How wide a card is drawn, given how many are in the row.
 *
 * The founder, looking at a lone Flare in the deployed feed: "it looks a
 * little silly to have one single card on a thing." He was right - a
 * thumbnail the size of a thumbnail, marooned in a full-width card, reads
 * as a mistake rather than as one card.
 *
 * So the art carries the weight of what is actually in the row. One card
 * gets a picture worth looking at, two or three get something in between,
 * and a deck goes back to a strip of thumbnails because at that point the
 * row is about the SIZE of the hunt rather than about any one card in it.
 *
 * Two sizes, not three. The old ramp shrank tiles to "sm" as a row filled
 * up, because the row WRAPPED and four small tiles were what fitted on one
 * line. Rows are rails now, so nothing has to fit: a lone card still gets a
 * picture, and every rail gets the same readable tile whether it holds two
 * cards or twenty. Shrinking them was only ever paying for the wrap.
 *
 * Thresholds are duplicated in the app deliberately and pinned together by
 * tests/unit/app-feed-parity.test.ts: one product, one set of sizes.
 */
export /**
 * What the two starter items say.
 *
 * Kept as data rather than two more branches below, because the pair
 * are the same card with different words in it and the shape is the
 * argument: a question, why it is worth answering, and one button.
 */
const STARTERS = {
  store: {
    icon: MapPin,
    variant: "primary",
    headline: "Where do you play?",
    body: "Follow the store you play at and its events show up here, with who is going and who has the cards you want.",
    /* The Events page: the stores near you and their events, and the
       store you are standing in (2026-11-29, Plan a visit gone). */
    label: "Find your store",
    href: "/nights?tab=nearby",
  },
  deck: {
    icon: ClipboardList,
    /* Secondary, deliberately. Two accent buttons stacked is two leads
       and therefore none, and a store is the answer that makes every
       other item on this screen possible. */
    variant: "secondary",
    headline: "What are you looking for?",
    body: "Paste a deck list and every card in it goes up as one Flare post, so people nearby and your friends see what you are after.",
    label: "Paste a deck list",
    href: "/profile/settings",
  },
} as const;

export function Item({
  item,
  view = "classic",
}: {
  item: FeedItem;
  /** How the reader asked for the Feed to be drawn. */
  view?: FeedView;
}) {
  if (item.kind === "announcement") {
    return (
      <Card className="flex flex-col gap-3 p-4">
        <div className="flex items-center gap-3">
          {/* A flame, not a face. There is no cardflare player and this
              is the item that has to look like it knows that. */}
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-border-strong bg-elevated text-accent">
            <Flame className="size-5" aria-hidden="true" />
          </span>
          <div className="flex min-w-0 flex-col">
            <p className="truncate font-semibold text-text-primary">{item.headline}</p>
            <p className="text-xs text-text-muted">cardflare</p>
          </div>
        </div>

        <p className="text-sm text-text-secondary">{item.body}</p>

        {item.linkLabel && item.linkHref && (
          <Link href={item.linkHref} className={buttonStyles("secondary", "sm")}>
            {item.linkLabel}
          </Link>
        )}
      </Card>
    );
  }

  /* The second starter is the first Flare now, not a deck list. */
  if (item.kind === "start" && item.topic === "deck") return <FirstFlareCard />;

  if (item.kind === "start") {
    const starter = STARTERS[item.topic];
    const Icon = starter.icon;

    return (
      <Card className="flex flex-col gap-3 p-4">
        <div className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-border bg-elevated">
            <Icon className="size-5 text-accent" aria-hidden="true" />
          </span>
          <p className="min-w-0 font-semibold text-text-primary">{starter.headline}</p>
        </div>

        <p className="text-sm text-text-secondary">{starter.body}</p>

        <Link href={starter.href} className={buttonStyles(starter.variant, "sm")}>
          {starter.label}
        </Link>
      </Card>
    );
  }

  /* A store you follow, saying something. One card in both views: the
     compact view is about card art, and this post has none. */
  if (item.kind === "storePost") {
    return <StorePostCard item={item} />;
  }

  if (item.kind === "hunt") {
    return view === "compact" ? (
      <FlareFeedCardCompact item={item} />
    ) : (
      <FlareFeedCard item={item} />
    );
  }

  if (item.kind === "traded") {
    return (
      <Card className="flex items-center gap-3 p-4">
        {item.imageUrl && (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={item.imageUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className="w-9 shrink-0 rounded-[4px] border border-border"
          />
        )}
        <p className="min-w-0 flex-1 text-sm text-text-secondary">
          <span className="font-semibold text-text-primary">{item.requester}</span>
          {" traded for "}
          <span className="font-semibold text-text-primary">{item.cardName}</span>
          {item.holder ? (
            <>
              {" with "}
              <span className="font-semibold text-text-primary">{item.holder}</span>
            </>
          ) : null}
          {` at ${item.storeName}.`}
        </p>
      </Card>
    );
  }

  /* A night a store you follow just changed: moved, renamed or
     cancelled. Back up in the stream, saying what is true now. */
  if (item.kind === "eventUpdate") {
    const when = eventUpdateWhen(item.cancelled, item.startsAt, item.timeZone);
    return (
      <Card className="flex flex-col gap-2 p-4">
        <Link
          href={`/s/${item.storeId}`}
          className="text-sm font-semibold text-accent hover:underline"
        >
          {item.storeName}
        </Link>
        <p
          className={`font-bold ${item.cancelled ? "text-danger" : "text-text-primary"}`}
        >
          {eventUpdateTitle(item.cancelled, item.eventName)}
        </p>
        {when && <p className="text-sm text-text-secondary">{when}</p>}
        {!item.cancelled && item.code && (
          <Link href={`/e/${item.code}`} className={buttonStyles("secondary", "sm")}>
            {SEE_EVENT}
          </Link>
        )}
      </Card>
    );
  }

  /* A pickup: a friend's new cards in one binder, with its own hearts
     and thread (2026-11-29, "omg he finally got it"). The Feed's own card
     row, led by the binder's cover, which opens it with the new cards
     marked NEW; the binder's name in the line is the same door. */
  if (item.kind === "added") {
    const shown = item.cards.slice(0, PICKUP_SHOWN);
    const more = item.total - shown.length;
    const size = tileWidth(shown.length);
    const binderHref = item.binderId
      ? `/p/${item.playerId}/binders/${item.binderId}?fresh=${(
          item.cardIds ?? shown.map((card) => card.cardId)
        ).join(",")}`
      : null;
    const shelf: ZoomCard[] = shown.map((card) => ({
      imageUrl: card.imageUrl,
      exactName: card.cardName,
      cardNumber: card.cardNumber,
      youHave: card.onYourList ? { kind: "exact", count: 0 } : null,
    }));
    return (
      <Card className="flex flex-col gap-3 p-4">
        <div className="flex items-center gap-3">
          <FeedPerson
            playerId={item.playerId}
            displayName={item.displayName}
            avatarUrl={item.avatarUrl}
            frame={item.frame}
            ring={item.ring}
            detail={
              <>
                {`${pickupLead(item.total)} `}
                {binderHref ? (
                  <Link
                    href={binderHref}
                    className="font-bold text-accent hover:underline"
                  >
                    {binderPhrase(item.binderName)} ›
                  </Link>
                ) : (
                  binderPhrase(item.binderName)
                )}
              </>
            }
          />
        </div>

        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {binderHref && (
            <Link
              href={binderHref}
              aria-label={`Open ${binderPhrase(item.binderName)}`}
              className={`relative flex aspect-[63/88] shrink-0 ${TILE_CLASS[size]}`}
            >
              <BinderCover
                cover={isBinderCover(item.binderCover) ? item.binderCover : "charcoal"}
                label={item.binderName ?? null}
                size="fill"
              />
              {/* The door, so the cover reads as a thing to tap. */}
              <span className="absolute inset-0 flex items-center justify-center">
                <span className="inline-flex items-center gap-0.5 rounded-full bg-accent px-2.5 py-1 text-xs font-extrabold text-accent-contrast">
                  {OPEN_BINDER}
                  <ChevronRight className="size-3" aria-hidden="true" />
                </span>
              </span>
            </Link>
          )}
          {shown.map((card, index) => (
            <div key={card.cardId} className="flex shrink-0">
              <FeedTile
                imageUrl={card.imageUrl}
                name={card.cardName}
                cardNumber={card.cardNumber}
                match={card.onYourList ? "exact" : null}
                size={size}
                siblings={shelf}
                position={index}
              />
            </div>
          ))}
          {more > 0 &&
            (binderHref ? (
              <Link
                href={binderHref}
                className={`flex aspect-[63/88] shrink-0 items-center justify-center rounded-[8px] border border-border bg-elevated text-lg font-extrabold text-text-primary ${TILE_CLASS[size]}`}
              >
                +{more}
              </Link>
            ) : (
              <span
                className={`flex aspect-[63/88] shrink-0 items-center justify-center rounded-[8px] border border-border bg-elevated text-lg font-extrabold text-text-primary ${TILE_CLASS[size]}`}
              >
                +{more}
              </span>
            ))}
        </div>

        {/* Only on a binder up for trade (the server's rule), and a door:
            the binder, where the card wears ON YOUR HUNT. */}
        {item.onYourListCount > 0 &&
          (binderHref ? (
            <Link
              href={binderHref}
              className="self-start text-sm font-semibold text-accent hover:underline"
            >
              {lookingForLine(item.onYourListCount)} ›
            </Link>
          ) : (
            <p className="text-sm font-semibold text-accent">
              {lookingForLine(item.onYourListCount)}
            </p>
          ))}

        {item.postId && (
          <PostSocial
            postId={item.postId}
            likes={item.likes ?? 0}
            liked={item.liked ?? false}
            comments={item.comments ?? 0}
          />
        )}
      </Card>
    );
  }

  if (item.kind === "suggest") {
    return (
      <Card className="flex flex-col gap-3 p-4">
        <div className="flex flex-col gap-0.5">
          <p className="font-semibold text-text-primary">Worth following</p>
          <p className="text-xs text-text-muted">
            Their binders answer what you&rsquo;re looking for.
          </p>
        </div>

        {item.players.map((person) => (
          <div key={person.playerId} className="flex items-center gap-3">
            <PlayerAvatar
              displayName={person.displayName}
              seed={person.playerId}
              avatarUrl={person.avatarUrl}
              frame={person.frame}
              ring={person.ring}
              aura={person.aura}
              size="md"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-text-primary">
                {person.displayName}
              </p>
              <p className="text-xs text-text-muted">
                {/* Always "wants": the list is plural even when the
                    overlap with it is one card. None at all, and the
                    server says why they are here instead. */}
                {person.answers === 0 && person.note
                  ? person.note
                  : `has ${person.answers} of your wants`}
              </p>
            </div>
            <Link
              href={`/p/${person.playerId}`}
              className={buttonStyles("secondary", "sm")}
            >
              View
            </Link>
          </div>
        ))}
      </Card>
    );
  }

  if (item.kind === "nearbyMatch") {
    /* Shown whatever Local's switch says, as the app always has: a
       reply opens in Messages, which stays on with Local off. */
    return <WantedSummaryCard summary={item.summary} />;
  }

  if (item.kind === "wanted") {
    return (
      <Card className="flex flex-col gap-3 border-accent-muted/60 bg-gradient-to-b from-accent/5 to-transparent p-4">
        <div className="flex flex-col gap-0.5">
          <p className="text-lg font-semibold text-text-primary">
            {/* The number is the item. It moves on its own, which is the
                whole reason to open the app again. */}
            {item.total} {item.total === 1 ? "player wants" : "players want"} a card
            you&rsquo;re holding
          </p>
          <p className="text-xs text-text-muted">
            They already asked. Tell them you have it.
          </p>
        </div>

        <div className="flex flex-col gap-2.5">
          {item.entries.map((entry) => (
            /*
             * The CARD leads this row, not the person: it answers
             * "which of my wants is out there", and the name is how
             * you find them once you know. So this keeps its own
             * layout rather than using FeedPerson, but the face and
             * the name still open a profile. Everybody here has one:
             * a guest's want is left out of the item, because the
             * button at the end needs an inbox on the other side.
             */
            <WantedMessageButton
              key={`${entry.playerSessionId}-${entry.card.cardId}`}
              flareId={entry.flareId}
              threadId={entry.threadId}
              cardName={entry.card.cardName}
            >
              <FeedTile
                imageUrl={entry.card.imageUrl}
                name={entry.card.cardName}
                cardNumber={entry.card.cardNumber}
                match={entry.card.match}
              />
              <PersonLink playerId={entry.playerId}>
                <PlayerAvatar
                  displayName={entry.displayName ?? "A player"}
                  seed={entry.playerId}
                  avatarUrl={entry.avatarUrl}
                  frame={entry.frame}
                  ring={entry.ring}
                  aura={entry.aura}
                  size="sm"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-text-primary">
                    {entry.card.cardName}
                  </p>
                  <p className="truncate text-xs text-text-muted">
                    {entry.displayName ?? "A player"} · {entry.storeName} ·{" "}
                    {agoFrom(entry.when)}
                  </p>
                </div>
              </PersonLink>
            </WantedMessageButton>
          ))}
        </div>

        {item.total > item.entries.length && (
          <p className="text-xs text-text-muted">
            +{item.total - item.entries.length} more across your stores
          </p>
        )}
      </Card>
    );
  }

  if (item.kind === "upcoming") {
    return (
      <Card className="flex flex-col gap-3 p-4">
        <div className="flex flex-col gap-0.5">
          <p className="text-sm font-medium text-accent">
            {item.storeName}
            {item.city ? ` · ${item.city}` : ""}
          </p>
          <p className="text-lg font-semibold text-text-primary">
            {/* A night on the calendar is the headline. Without one, the
                counter code is: a walk-in room has no name and needs
                none, because the answer is "whenever you like". */}
            {item.nextEventName ?? "Walk in any time"}
          </p>
          <p className="flex items-center gap-1.5 text-sm text-text-secondary">
            <CalendarClock className="size-4 shrink-0 text-text-muted" aria-hidden />
            {item.nextEventAt
              ? doorsAt(item.nextEventAt, item.timeZone)
              : "The counter code is always open"}
          </p>
        </div>

        {item.wants > 0 && (
          <p className="text-sm text-text-secondary">
            {/* What there is to do when you get there. A want list is the
                reason to walk in, and the number is the size of it. */}
            {item.wants} {item.wants === 1 ? "card" : "cards"} on your Flares to ask
            about
          </p>
        )}

        {/* A night on the calendar can be said yes to from here: the
            same one tap as the Nights tab, with the roster's size
            beside it. The Feed is a signed-in page, so the button is
            always the real one and never the sign-in door. */}
        {item.nextEventId && (
          <GoingButton
            eventId={item.nextEventId}
            youGoing={item.youGoing}
            goingCount={item.goingCount}
            signedIn
            next={`/e/${item.nextEventCode ?? item.joinCode}`}
          />
        )}

        <Link
          href={`/e/${item.nextEventCode ?? item.joinCode}`}
          className={buttonStyles("secondary", "sm")}
        >
          {item.nextEventCode ? "See the board" : "Open the room"}
        </Link>
      </Card>
    );
  }

  if (item.kind === "recent") {
    return (
      <Card className="flex flex-col gap-3 p-4">
        <div className="flex items-center gap-3">
          <FeedPerson
            playerId={item.playerId}
            displayName={item.displayName}
            avatarUrl={item.avatarUrl}
            frame={item.frame}
            ring={item.ring}
            aura={item.aura}
            /* The direction in words, never a texture: PRODUCT.md is
               explicit that foil means rare, not available. Only an
               offer says so; the founder, on the want label on every
               card: "Seems kinda redundant when they know it's for
               flares." */
            detail={[
              item.direction === "showcase" ? "Offering" : null,
              item.deckLabel,
              item.storeName,
            ]
              .filter(Boolean)
              .join(" · ")}
          />
          <p className="shrink-0 text-xs text-text-muted">{agoFrom(item.when)}</p>
        </div>

        <CardRail
          cards={item.cards}
          more={item.more}
          size={tileWidth(item.cards.length)}
        />

        <Link href={`/e/${item.joinCode}`} className={buttonStyles("secondary", "sm")}>
          See the board
        </Link>
      </Card>
    );
  }

  if (item.kind === "nearbyStores") {
    /*
     * Three states, and the two empty ones are the point. A section that
     * simply vanishes when we do not know where somebody is teaches them
     * nothing; a section that asks is how anybody discovers the feature
     * exists. See nearbyStoreItems.
     */
    if (item.needsLocation) {
      return (
        <Card className="flex flex-col gap-3 p-4">
          <div className="flex flex-col gap-0.5">
            <p className="font-semibold text-text-primary">Find stores near you</p>
            <p className="text-xs text-text-muted">
              cardflare knows about shops whether or not they use it yet. Tell us
              roughly where you are and we&rsquo;ll list the close ones.
            </p>
          </div>

          <PostalAsk />
        </Card>
      );
    }

    return (
      <Card className="flex flex-col gap-3 p-4">
        <div className="flex flex-col gap-0.5">
          <p className="font-semibold text-text-primary">Stores near you</p>
          <p className="text-xs text-text-muted">
            Shops cardflare knows about, whether or not they use it yet.
          </p>
        </div>

        {/* Known position, nothing in range. Said out loud, because an
            empty list is indistinguishable from a broken one - and the
            way out is to change the ZIP, which needs to be right here. */}
        {item.stores.length === 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-text-secondary">
              No stores near you yet. We&rsquo;re adding shops city by city.
            </p>
            {item.source === "postal" && <PostalAsk />}
          </div>
        )}

        {item.stores.map((store) => (
          <div key={store.storeId} className="flex items-center gap-3">
            <MapPin className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 truncate text-sm font-semibold text-text-primary">
                {store.name}
                {/* Verified only. Ultra is a product tier, not trust,
                    and a row is not where a shop's plan is anybody's
                    business: the store page's eyebrow says it. */}
                {store.verified && <VerifiedMark className="size-4" />}
              </p>
              <p className="truncate text-xs text-text-muted">
                {store.miles} mi
                {store.city ? ` · ${store.city}` : ""}
                {store.unclaimed ? " · Unclaimed listing" : ""}
              </p>
            </div>
            <Link
              href={`/s/${store.storeId}`}
              className={buttonStyles("secondary", "sm")}
            >
              View
            </Link>
          </div>
        ))}
      </Card>
    );
  }

  if (item.kind === "pack") {
    const affordable = item.balance >= item.priceEmbers;

    return (
      <Card className="flex flex-col gap-3 p-4">
        <div className="flex flex-col gap-0.5">
          <p className="text-sm font-medium text-accent">In the Embers shop</p>
          <p className="text-lg font-semibold text-text-primary">{item.name}</p>
          <p className="text-sm text-text-secondary">{item.description}</p>
        </div>

        <p className="flex items-center gap-1.5 text-sm text-text-secondary">
          <PackageCheck className="size-4 shrink-0 text-text-muted" aria-hidden />
          {item.priceEmbers} Embers
          {/* Only said when it changes what you can do about it. */}
          {affordable ? "" : ` · you have ${item.balance}`}
        </p>

        <Link href="/profile/store" className={buttonStyles("secondary", "sm")}>
          {affordable ? "Open a pack" : "See the store"}
        </Link>
      </Card>
    );
  }

  if (item.kind === "shop") {
    return (
      <Card className="flex flex-col gap-3 p-4">
        <div className="flex flex-col gap-0.5">
          <p className="font-semibold text-text-primary">Worth spending Embers on</p>
          <p className="text-xs text-text-muted">You have {item.balance} to spend.</p>
        </div>

        {item.cosmetics.map((cosmetic) => (
          <div key={cosmetic.slug} className="flex items-center gap-3">
            <Sparkles className="size-4 shrink-0 text-text-muted" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-text-primary">
                {cosmetic.name}
              </p>
              <p className="truncate text-xs text-text-muted">{cosmetic.description}</p>
            </div>
            <p className="shrink-0 text-xs text-text-secondary">
              {cosmetic.costEmbers}
            </p>
          </div>
        ))}

        <Link href="/profile/customize" className={buttonStyles("secondary", "sm")}>
          See what you can wear
        </Link>
      </Card>
    );
  }

  /*
   * A kind this build has never heard of draws NOTHING.
   *
   * The server ships on Vercel's clock and the app on TestFlight's, so a
   * phone meets item kinds newer than itself as a matter of routine - and
   * this chain used to end in the board branch, which meant an unknown
   * kind was rendered AS a board: a card with an undefined title and a
   * button to an undefined room. That is how the website and the app came
   * to show different feeds the week the new kinds landed.
   *
   * Skipping is the only honest answer, and it is what lets the server add
   * a kind without waiting for every phone to catch up.
   */
  if (item.kind !== "board") return null;

  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex flex-col gap-0.5">
        {/* A local needs no address — you drive there. A room somewhere
            you have never been is only useful with a place attached. */}
        <p className="text-sm font-medium text-accent">
          {item.storeName}
          {!item.yours && item.city ? ` · ${item.city}` : ""}
        </p>
        <p className="text-lg font-semibold text-text-primary">{item.eventName}</p>
        {/*
         * "Open now", not "Trading now": a walk-in room is itself called
         * Trading now, and the heading directly above would have said it
         * twice. And a board that has not opened yet is never "open
         * since" — the room's own formatter assumes an event underway,
         * which is exactly what an early board is not.
         */}
        <p className="flex items-center gap-1.5 text-sm text-text-secondary">
          <CalendarClock className="size-4 shrink-0 text-text-muted" aria-hidden />
          {item.live ? "Open now" : doorsAt(item.startsAt, item.timeZone)}
        </p>
      </div>

      {item.youCanAnswer > 0 && (
        <>
          <p className="text-sm font-medium text-accent">
            You can answer {item.youCanAnswer}{" "}
            {item.youCanAnswer === 1 ? "card" : "cards"} on this board
          </p>
          <div className="flex gap-2">
            {item.sample.map((card) => (
              <FeedTile
                key={card.cardId}
                imageUrl={card.imageUrl}
                name={card.cardName}
                cardNumber={card.cardNumber}
                match={card.match}
              />
            ))}
          </div>
        </>
      )}

      <Link href={`/e/${item.code}`} className={buttonStyles("secondary", "sm")}>
        {item.live ? "Open the room" : "See the board"}
      </Link>
    </Card>
  );
}
