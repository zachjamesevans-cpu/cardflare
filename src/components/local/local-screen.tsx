"use client";

import Link from "next/link";
import { Tour } from "@/components/onboarding/tour";
import { useRouter } from "next/navigation";
import {
  Fragment,
  useCallback,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import {
  Ban,
  Check,
  ChevronLeft,
  Flag,
  Handshake,
  Loader2,
  MapPin,
  MessageCircle,
  RefreshCw,
  UserRound,
} from "lucide-react";

import { CardImageZoom } from "@/components/cards/card-image-zoom";
import { PostalAsk } from "@/components/feed/postal-ask";
import { draftFor, draftMentionsFor, keepDraft } from "@/components/local/drafts";
import { MessageComposer } from "@/components/local/message-composer";
import { ThreadTradeBlock } from "@/components/local/thread-trade-block";
import type { TradeBinderAction } from "@/lib/trades/trade-binders";
import { TradeOfferCard } from "@/components/trades/trade-offer-card";
import type { OfferView } from "@/lib/trades/trade-offers";
import {
  cardList,
  offerStatusLine,
  YOU_GET,
  YOU_GIVE,
} from "@/lib/trades/trade-offer-copy";
import { OfferMessageCard } from "@/components/local/offer-message-card";
import {
  CardPickerSheet,
  OfferBuilderSheet,
  PickTray,
  PlusMenu,
  type ChatPick,
  type PickSource,
} from "@/components/local/chat-cards";
import { shareCardsAction } from "@/lib/local/actions";
import { createThreadOfferAction } from "@/lib/trades/trade-offer-actions";
import { CHAT_CARDS_COPY } from "@/lib/local/chat-cards-copy";
import { carriesOffer, offerMessageView } from "@/lib/local/offer-message";
import { threadTimeLabel } from "@/components/local/thread-time";
import { PlayerAvatar } from "@/components/players/player-avatar";
import { ReportSheet } from "@/components/players/report-sheet";
import { blockPlayerAction } from "@/lib/players/safety-actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/controls";
import { HEADER_BUTTON, HEADER_ICON } from "@/components/ui/header-button";
import { DotsMenu, type MenuItem } from "@/components/ui/menu";
import { QuantityBadge } from "@/components/ui/quantity-badge";
import { Spinner } from "@/components/ui/spinner";
import {
  answerTradeAction,
  answerTradeBindersAction,
  localFeedAtAction,
  openThreadAction,
  proposeTradeAction,
  readThreadAction,
  sendMessageAction,
  setLocalRadiusAction,
} from "@/lib/local/actions";
import type { LocalFeed, LocalFlare } from "@/lib/local/feed";
import { messageRuns, tidyMessage } from "@/lib/local/message-runs";
import {
  LOCAL_RADII,
  MESSAGE_MAX_LENGTH,
  agoLabel,
  milesLabel,
} from "@/lib/local/shared";
import { meetAtLine } from "@/lib/trades/trade-meet-copy";
import type { ThreadMessage, ThreadRead, ThreadSummary } from "@/lib/local/threads";
import type { ProposeInput, ThreadTrade } from "@/lib/trades/thread-trades";
import { cn } from "@/lib/cn";
import { previewWithoutPostLink, splitSharedPost } from "@/lib/notifications/preview";
import { DROPPED_LINE, safeAction } from "@/lib/safe-action";

/** One bit in the browser: "they chose device location here before". */
const DEVICE_CHOICE_KEY = "cf-local-device";

/** How often an open conversation asks for anything new: the app's pace. */
const THREAD_POLL_MS = 5000;

/** A send that never came back, as the answer the failure path expects. */
const DROPPED = { ok: false as const, message: DROPPED_LINE };

/**
 * The Local tab: the room's question, asked across your whole area.
 *
 * Two halves on one screen, because they are one loop: the Flares
 * people near you have posted, and the conversations those Flares
 * started. "I have this" is the hinge: it writes into the person's one
 * conversation with that exact card drawn above the message, so the
 * subject is on the table. A profile's Message button opens the same
 * conversation with nothing attached.
 *
 * Distance is a number the server computed; no coordinate ever reaches
 * this component. When the player has given no location at all, the
 * whole screen is the ask — a Local tab that quietly shows nothing
 * would read as broken, and the ask says exactly what the five digits
 * buy.
 */

export function LocalScreen({
  feed: serverFeed,
  threads,
  postalCode,
  initialThreadId = null,
  imagesEnabled = false,
  playerGames = [],
}: {
  /** Null with Local switched off: then this is the Messages list only. */
  feed: LocalFeed | null;
  threads: ThreadSummary[];
  postalCode: string | null;
  /** A thread to open straight away: the Feed's "I have this" lands here. */
  initialThreadId?: string | null;
  /** For the card picker a direct message's "We traded" needs. */
  imagesEnabled?: boolean;
  playerGames?: readonly string[];
}) {
  const [openThreadId, setOpenThreadId] = useState<string | null>(
    initialThreadId ?? null,
  );

  /*
   * The browser-location override. The server rendered the ZIP's view;
   * "Use my location" asks the browser, hands the coordinates to ONE
   * action call — never stored, same promise as the app — and shows
   * what came back. State rather than a reload because a reload would
   * ask the browser all over again.
   */
  const [deviceFeed, setDeviceFeed] = useState<LocalFeed | null>(null);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);

  const feed = deviceFeed ?? serverFeed;

  const locate = useCallback(() => {
    if (!("geolocation" in navigator)) {
      setLocateError("This browser cannot share a location. The ZIP works.");
      return;
    }
    setLocating(true);
    setLocateError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        void (async () => {
          const found = await safeAction(
            () =>
              localFeedAtAction(position.coords.latitude, position.coords.longitude),
            null,
          );
          setLocating(false);
          if (found) {
            setDeviceFeed(found);
            /* Remember the CHOICE, never the place. The founder: "when
               you do location it should cache it and save it." The
               browser keeps the grant; this one bit is what lets the
               next visit use it without another tap. Coordinates still
               ride one request and are never written anywhere. */
            try {
              localStorage.setItem(DEVICE_CHOICE_KEY, "1");
            } catch {
              /* Storage blocked: the tap still worked, it just will not
                 be remembered. */
            }
          } else {
            setLocateError("Could not look around from here. The ZIP works.");
          }
        })();
      },
      () => {
        setLocating(false);
        setLocateError("No problem. A ZIP code works just as well.");
      },
      { enableHighAccuracy: false, timeout: 10_000 },
    );
  }, []);

  /*
   * The remembered choice, honoured quietly — the app's exact manner:
   * a permission already granted is used on open, and nobody who never
   * granted one sees a prompt for merely arriving. The permissions API
   * is asked first so a since-revoked grant cannot pop a dialog; where
   * that API is missing or refuses to answer, the stored choice only
   * exists because a grant once succeeded here, so trying is right.
   */
  useEffect(() => {
    let cancelled = false;

    let remembered = false;
    try {
      remembered = localStorage.getItem(DEVICE_CHOICE_KEY) === "1";
    } catch {
      remembered = false;
    }
    if (!remembered || !("geolocation" in navigator)) return;

    const attempt = () => {
      if (!cancelled) locate();
    };

    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: "geolocation" })
        .then((status) => {
          if (status.state === "granted") attempt();
        })
        .catch(attempt);
    } else {
      void Promise.resolve().then(attempt);
    }

    return () => {
      cancelled = true;
    };
  }, [locate]);

  if (openThreadId) {
    return (
      <ThreadView
        threadId={openThreadId}
        onBack={() => setOpenThreadId(null)}
        imagesEnabled={imagesEnabled}
        playerGames={playerGames}
      />
    );
  }

  /*
   * Local switched off (src/lib/local/enabled.ts): the conversations
   * people already had, readable, and nothing else. No radius, no
   * near-you list, no new "I have this" door.
   */
  if (!feed) {
    return (
      <div className="flex flex-col gap-6">
        {threads.length > 0 ? (
          <section className="flex flex-col gap-3" aria-label="Messages">
            <Card className="flex flex-col p-0">
              {threads.map((thread) => (
                <ThreadRow
                  key={thread.threadId}
                  thread={thread}
                  onOpen={() => setOpenThreadId(thread.threadId)}
                />
              ))}
            </Card>
          </section>
        ) : (
          <Card className="flex flex-col gap-1">
            <h2 className="font-semibold text-text-primary">No conversations yet</h2>
            <p className="text-sm text-text-secondary">
              When somebody answers one of your Flares, or you message a player from
              their profile, the conversation lands here.
            </p>
          </Card>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {/* A new player's first look: two stops, once (onboarding/tour). A
          stop with nothing showing - no ZIP ask once one is saved - is
          passed over. */}
      <Tour id="nearby" />
      {feed.source === "none" ? (
        <Card className="flex flex-col gap-4" tour="nearby:location">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-accent/30 bg-accent/10">
              <MapPin className="size-5 text-accent" aria-hidden="true" />
            </span>
            <div className="flex flex-col gap-1">
              <h2 className="font-semibold text-text-primary">Flares near you</h2>
              <p className="text-sm text-text-secondary">
                Local shows every Flare posted near you, and you can message the poster
                when you have the card. It just needs to know roughly where you are,
                once.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Button
              type="button"
              className="w-full sm:w-auto sm:self-start"
              onClick={locate}
              disabled={locating}
            >
              <MapPin className="size-4" aria-hidden="true" />
              {locating ? "Looking around…" : "Use my location"}
            </Button>
            {locateError && (
              <p className="text-sm text-text-secondary">{locateError}</p>
            )}
          </div>

          <div className="flex items-center gap-3" aria-hidden="true">
            <span className="h-px flex-1 bg-border" />
            <span className="text-xs font-semibold tracking-wide text-text-muted uppercase">
              or
            </span>
            <span className="h-px flex-1 bg-border" />
          </div>

          <PostalAsk defaultValue={postalCode ?? ""} />
        </Card>
      ) : (
        <RadiusRow
          current={feed.radius}
          onSaved={deviceFeed ? locate : undefined}
          usingDevice={deviceFeed !== null}
        />
      )}

      {threads.length > 0 && (
        <section className="flex flex-col gap-3" aria-label="Messages">
          <h2 className="text-sm font-semibold tracking-wide text-text-secondary uppercase">
            Messages
          </h2>
          <Card className="flex flex-col p-0">
            {threads.map((thread) => (
              <ThreadRow
                key={thread.threadId}
                thread={thread}
                onOpen={() => setOpenThreadId(thread.threadId)}
              />
            ))}
          </Card>
        </section>
      )}

      {/*
       * No composer here.
       *
       * Posting lives in one place — the Flare tab — because two
       * composers asking the same questions is what made "where does
       * this go" unanswerable. Local is where Flares are READ and
       * answered; the Flare tab is where they are written.
       */}
      {feed.source !== "none" && (
        <section
          className="flex flex-col gap-3"
          aria-label="Wanted near you"
          data-tour="nearby:wanted"
        >
          <h2 className="text-sm font-semibold tracking-wide text-text-secondary uppercase">
            Wanted near you
          </h2>

          {feed.flares.length === 0 ? (
            <Card className="flex flex-col gap-2">
              <p className="font-semibold text-text-primary">
                Nothing on the boards within {feed.radius} miles
              </p>
              <p className="text-sm text-text-secondary">
                Flares land here the moment somebody posts one in a room at a store near
                you. Widen the range, or check back after event night.
              </p>
            </Card>
          ) : (
            <Card className="flex flex-col p-0">
              {groupFlares(feed.flares).map((entry) =>
                entry.kind === "one" ? (
                  <FlareRow
                    key={entry.flare.flareId}
                    flare={entry.flare}
                    onThreadOpened={setOpenThreadId}
                  />
                ) : (
                  <FlareGroup
                    key={entry.batchId}
                    flares={entry.flares}
                    onThreadOpened={setOpenThreadId}
                  />
                ),
              )}
            </Card>
          )}
        </section>
      )}
    </div>
  );
}

/** The distances Local offers, as chips. Saving reloads the list. */
function RadiusRow({
  current,
  onSaved,
  usingDevice = false,
}: {
  current: number;
  /** Set when a browser location is in play: re-look there instead of
      reloading the ZIP's server render. */
  onSaved?: () => void;
  /** Says quietly WHERE "within" is measured from. */
  usingDevice?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [choosing, setChoosing] = useState(current);
  const [failed, setFailed] = useState<string | null>(null);

  function choose(radius: number) {
    const before = choosing;
    setChoosing(radius);
    setFailed(null);
    startTransition(async () => {
      const result = await safeAction(() => setLocalRadiusAction(radius), DROPPED);
      if (!result.ok) {
        setChoosing(before);
        setFailed(result.message);
        return;
      }
      if (onSaved) onSaved();
      else router.refresh();
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-text-secondary">Within</span>
      {LOCAL_RADII.map((radius) => (
        <button
          key={radius}
          type="button"
          disabled={pending}
          onClick={() => choose(radius)}
          className={cn(
            "rounded-full border px-3 py-1 text-sm font-semibold",
            choosing === radius
              ? "border-accent bg-accent text-accent-contrast"
              : "border-border-strong text-text-secondary hover:text-text-primary",
          )}
        >
          {radius} mi
        </button>
      ))}
      {pending && (
        <Loader2 className="size-4 animate-spin text-text-muted" aria-hidden="true" />
      )}
      {usingDevice && !pending && (
        <span className="inline-flex items-center gap-1 text-xs text-text-muted">
          <MapPin className="size-3" aria-hidden="true" />
          your location
        </span>
      )}
      {failed && (
        <span role="alert" className="text-xs text-danger">
          {failed}
        </span>
      )}
    </div>
  );
}

/**
 * One conversation, one person: Instagram's Messages row. The founder
 * (2026-10-04): "Conversation should be person. Like this, showing
 * their profile pic." So the row is their face, their name, and the
 * last thing said; a card offer lives inside the conversation as a
 * message, never on the row. Unread is a dot, not a count.
 */
function ThreadRow({ thread, onOpen }: { thread: ThreadSummary; onOpen: () => void }) {
  const unread = thread.unread > 0;
  const preview = previewWithoutPostLink(thread.lastMessagePreview ?? "");
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-center gap-3 border-t border-border px-3 py-2.5 text-left first:border-t-0 hover:bg-elevated"
    >
      <PlayerAvatar
        displayName={thread.withName}
        seed={thread.withPlayerId}
        avatarUrl={thread.withAvatarUrl}
        size="lg"
        className="size-14! text-lg!"
      />
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            "block truncate text-text-primary",
            unread ? "font-bold" : "font-medium",
          )}
        >
          {thread.withName}
        </span>
        <span
          className={cn(
            "flex min-w-0 text-sm",
            unread ? "font-semibold text-text-primary" : "text-text-secondary",
          )}
        >
          <span className="truncate">
            {thread.lastFromYou ? "You: " + preview : preview}
          </span>
          <span className="shrink-0 whitespace-pre">
            {" · "}
            {agoLabel(thread.lastMessageAt)}
          </span>
        </span>
      </span>
      {unread && (
        <span className="size-2.5 shrink-0 rounded-full bg-accent">
          <span className="sr-only">Unread</span>
        </span>
      )}
    </button>
  );
}

function FlareRow({
  flare,
  onThreadOpened,
}: {
  flare: LocalFlare;
  onThreadOpened: (threadId: string) => void;
}) {
  const [composing, setComposing] = useState(false);

  return (
    <div className="flex flex-col gap-3 border-t border-border p-3 first:border-t-0">
      <div className="flex items-start gap-3">
        {/* The same zoom the rest of the product uses. A flat thumbnail
            here was the one card face that did nothing when clicked. */}
        <span className="block w-12 shrink-0">
          <CardImageZoom
            imageUrl={flare.imageUrl}
            exactName={flare.cardName}
            cardNumber={flare.cardNumber}
            enabled
            caption={flare.printingLabel}
            note={flare.note}
            lookingFor={flare.quantity}
            direction={flare.intent === "showcase" ? "showcase" : "want"}
          />
        </span>

        <div className="min-w-0 flex-1">
          <p className="flex min-w-0 items-center gap-2">
            <span className="truncate font-semibold text-text-primary">
              {flare.cardName}
            </span>
            <QuantityBadge quantity={flare.quantity} size="md" className="shrink-0" />
          </p>
          <p className="truncate font-mono text-xs text-text-muted">
            {flare.cardNumber}
            {flare.printingLabel ? ` · ${flare.printingLabel}` : ""}
          </p>
          <p className="mt-1 truncate text-sm text-text-secondary">
            {flare.poster.name}
            {flare.isYours ? " (you)" : ""} · {flare.storeName} ·{" "}
            {milesLabel(flare.miles)} · {agoLabel(flare.postedAt)}
          </p>
          {flare.note && (
            <p className="mt-1 line-clamp-2 text-sm text-text-secondary">
              {flare.note}
            </p>
          )}
          {/* Only an offer names its direction: a want is what a Flare
              is, and the founder found the want label on every card
              redundant. The app's local.tsx says the same. */}
          <p className="mt-1 text-xs text-text-muted">
            {flare.intent === "showcase" ? "Offering · " : ""}
            {flare.intent === "showcase"
              ? acceptsLabelFor(flare)
              : capitalised(acceptsLabelFor(flare))}
          </p>
        </div>

        {flare.canMessage && !composing && (
          <Button type="button" size="sm" onClick={() => setComposing(true)}>
            <MessageCircle className="size-4" aria-hidden="true" />I have this
          </Button>
        )}
      </div>

      {composing && (
        <OpenThreadComposer
          flare={flare}
          onCancel={() => setComposing(false)}
          onOpened={onThreadOpened}
        />
      )}
    </div>
  );
}

/** The first message. Sending it is what creates the conversation. */
function OpenThreadComposer({
  flare,
  onCancel,
  onOpened,
}: {
  flare: LocalFlare;
  onCancel: () => void;
  onOpened: (threadId: string) => void;
}) {
  const [body, setBody] = useState(`I have ${flare.cardName}. `);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function send() {
    setMessage(null);
    startTransition(async () => {
      const result = await safeAction(
        () => openThreadAction(flare.flareId, body),
        DROPPED,
      );
      if (result.ok) onOpened(result.threadId);
      else setMessage(result.message);
    });
  }

  return (
    <div className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-border bg-elevated p-3">
      <Textarea
        rows={2}
        maxLength={MESSAGE_MAX_LENGTH}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        aria-label={`Message ${flare.poster.name}`}
      />
      <div className="flex items-center gap-2">
        <Button type="button" size="sm" onClick={send} disabled={pending}>
          {pending ? "Sending…" : "Send"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        {message && <p className="text-sm text-danger">{message}</p>}
      </div>
      <p className="text-xs text-text-muted">
        Goes to {flare.poster.name} only. Meet at the store; never send money to
        somebody you have not met.
      </p>
    </div>
  );
}

/**
 * One conversation. Loaded fresh on open (reading is the receipt),
 * refreshed after every send, and asked again every few seconds while the
 * tab is in front of somebody, and at once when they come back to it, so
 * an answer turns up without a tap. The app's chat does the same. The
 * asking is quiet: nothing moves unless something changed. The refresh
 * button in the header is still there for a dropped connection.
 *
 * Instagram's chat, on both platforms. The header is a plain chevron,
 * their face, their name with the @handle under it (face and name open
 * their profile), and a ⋯ that holds everything else: View profile, We
 * traded, Report, Block. The founder: Block and Report were "a massive
 * button in the chat". The messages run together the way messageRuns
 * says, and the box under them grows to five lines.
 */
function ThreadView({
  threadId,
  onBack,
  imagesEnabled,
  playerGames,
}: {
  threadId: string;
  onBack: () => void;
  imagesEnabled: boolean;
  playerGames: readonly string[];
}) {
  const router = useRouter();
  const [messages, setMessages] = useState<ThreadMessage[] | null>(null);
  const [cardName, setCardName] = useState<string | null>(null);
  const [withName, setWithName] = useState<string | null>(null);
  const [kind, setKind] = useState<ThreadRead["kind"]>("direct");
  const [trade, setTrade] = useState<ThreadTrade | null>(null);
  /* The newest two-way trade offer here (2026-12-02). */
  const [offer, setOffer] = useState<OfferView | null>(null);
  /* Where they could meet, for an agreed trade (trade-meet-copy.ts). */
  const [meetAt, setMeetAt] = useState<ThreadRead["meet"]>(null);
  const [withPlayerId, setWithPlayerId] = useState<string | null>(null);
  const [withAvatarUrl, setWithAvatarUrl] = useState<string | null>(null);
  const [withHandle, setWithHandle] = useState<string | null>(null);
  /* Block's inline question, and whether it has landed. */
  const [asking, setAsking] = useState(false);
  const [blocked, setBlocked] = useState(false);
  /* The server's word that a block stands between the two, either
     way round: the composer gives way to one plain line. */
  const [closed, setClosed] = useState(false);
  const [draft, setDraft] = useState(() => draftFor(threadId));
  const [error, setError] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const [pending, startTransition] = useTransition();

  /* "We traded": the form's open state, the call in flight, and what a
     refusal said. Its own transition, so marking a trade never greys
     out the Send button under it. */
  const [composingTrade, setComposingTrade] = useState(false);
  const [tradeError, setTradeError] = useState<string | null>(null);
  const [tradePending, startTrade] = useTransition();

  /* What was typed waits for you when you come back to the chat. */
  useEffect(() => keepDraft(threadId, draft), [draft, threadId]);

  /*
   * What is on screen, as it was answered, and which read is the newest.
   * A quiet read that was already on its way when something was sent is
   * older than what the send brings back, so it is dropped.
   */
  const shown = useRef<string | null>(null);
  const reads = useRef(0);

  const apply = useCallback((thread: ThreadRead & { offers?: OfferView[] }) => {
    const answer = JSON.stringify(thread);
    if (answer === shown.current) return;
    shown.current = answer;
    setMessages(thread.messages);
    setCardName(thread.cardName);
    setWithName(thread.withName);
    setKind(thread.kind);
    setTrade(thread.trade);
    setOffer(thread.offers?.[0] ?? null);
    setMeetAt(thread.meet ?? null);
    setWithPlayerId(thread.withPlayerId ?? null);
    setWithAvatarUrl(thread.withAvatarUrl ?? null);
    setWithHandle(thread.withHandle ?? null);
    setClosed(thread.blocked ?? false);
  }, []);

  const load = useCallback(() => {
    reads.current += 1;
    const turn = reads.current;
    startTransition(async () => {
      const thread = await safeAction(() => readThreadAction(threadId), null);
      if (turn !== reads.current) return;
      if (!thread) {
        setError(DROPPED_LINE);
        return;
      }
      if (!thread.ok) {
        onBack();
        return;
      }
      setError((said) => (said === DROPPED_LINE ? null : said));
      apply(thread);
    });
    /* onBack is stable enough for a mount effect; re-running on its
       identity would reload the thread on every parent render. */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadId, apply]);

  /*
   * The quiet read. A plain GET rather than a Server Action: actions run
   * one at a time and would hold up a tap on Send behind them. A failure
   * says nothing here, because the next one is seconds away.
   */
  useEffect(() => {
    let live = true;
    let asking = false;
    const ask = async () => {
      if (asking || document.visibilityState !== "visible") return;
      asking = true;
      const turn = reads.current;
      try {
        const response = await fetch(
          `/api/v1/local/threads/${encodeURIComponent(threadId)}`,
          { cache: "no-store" },
        );
        if (!response.ok) return;
        const thread = (await response.json()) as ThreadRead & {
          offers?: OfferView[];
        };
        if (live && thread.ok && turn === reads.current) apply(thread);
      } catch {
        /* Offline, or the tab went away mid-read. */
      } finally {
        asking = false;
      }
    };
    const timer = window.setInterval(() => void ask(), THREAD_POLL_MS);
    const back = () => void ask();
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => {
      live = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
    };
  }, [threadId, apply]);

  /*
   * The "+" (2026-12-03): the tray of picked cards, the picker and which
   * side it is filling, and the two-sided offer being built. The tray
   * holds across sources until it is sent, offered or cleared.
   */
  const [tray, setTray] = useState<ChatPick[]>([]);
  const [picker, setPicker] = useState<{
    mode: "tray" | "give" | "get";
    source: PickSource;
  } | null>(null);
  const [building, setBuilding] = useState<{
    give: ChatPick[];
    get: ChatPick[];
  } | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [sharing, startSharing] = useTransition();

  const togglePick = (list: ChatPick[], pick: ChatPick) =>
    list.some((entry) => entry.key === pick.key)
      ? list.filter((entry) => entry.key !== pick.key)
      : [...list, pick];

  const pickerPicks =
    picker?.mode === "give"
      ? (building?.give ?? [])
      : picker?.mode === "get"
        ? (building?.get ?? [])
        : tray;

  function onPickToggle(pick: ChatPick) {
    if (!picker) return;
    if (picker.mode === "tray") setTray((list) => togglePick(list, pick));
    else {
      const side = picker.mode;
      setBuilding((current) => {
        const sides = current ?? { give: [], get: [] };
        return { ...sides, [side]: togglePick(sides[side], pick) };
      });
    }
  }

  /* "Send to chat": one message carrying the cards, the box's words under them. */
  function shareTray() {
    if (tray.length === 0) return;
    setError(null);
    const note = tidyMessage(draft) || null;
    startSharing(async () => {
      const result = await safeAction(
        () =>
          shareCardsAction(threadId, {
            cards: tray.map((pick) => ({
              cardId: pick.cardId,
              printingId: pick.printingId,
            })),
            note,
          }),
        DROPPED,
      );
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setTray([]);
      setPicker(null);
      setDraft((now) => ((tidyMessage(now) || null) === note ? "" : now));
      load();
    });
  }

  /* "Offer": your binders' cards on You give, every other on You get. */
  function offerTray() {
    setBuilding({
      give: tray.filter((pick) => pick.from === "yours"),
      get: tray.filter((pick) => pick.from !== "yours"),
    });
    setTray([]);
    setPicker(null);
    setReviewing(true);
  }

  async function sendOffer(note: string): Promise<string | null> {
    if (!building) return null;
    const result = await safeAction(
      () =>
        createThreadOfferAction(threadId, {
          give: building.give.flatMap((pick) =>
            pick.entryId ? [{ entryId: pick.entryId, quantity: pick.quantity }] : [],
          ),
          get: building.get.map((pick) =>
            pick.entryId
              ? { entryId: pick.entryId, quantity: pick.quantity }
              : {
                  cardId: pick.cardId,
                  printingId: pick.printingId,
                  quantity: pick.quantity,
                },
          ),
          note: note.trim() || null,
        }),
      DROPPED,
    );
    if (!result.ok) return result.message;
    setBuilding(null);
    setReviewing(false);
    load();
    return null;
  }

  /* A swap started from an agreed offer: the claim came after the offer
     was agreed, so the line names the whole swap (2026-12-02). The offer
     itself says so now; the times are for one read before it could. */
  const swapStarted = Boolean(
    offer?.status === "agreed" &&
    (offer.traded ??
      (trade && Date.parse(trade.proposedAt) >= Date.parse(offer.updatedAt))),
  );
  const swapLabel =
    swapStarted && offer
      ? `${cardList(offer.youGet.map((card) => card.name))} ⇄ ${cardList(offer.youGive.map((card) => card.name))}`
      : null;

  /*
   * Confirm trade, on the agreed trade's card in the chat (founder,
   * 2026-12-03). One click by either side and it is done: the server
   * moves both binders, posts the receipt and tells the other side.
   */
  function confirmAgreed() {
    if (!offer) return;
    const first = offer.youGet[0] ?? offer.youGive[0];
    if (!first) return;
    propose({
      cardId: first.cardId,
      quantity: offer.youGet.length + offer.youGive.length,
      got: offer.youGet.length > 0,
      offerId: offer.id,
    });
  }

  /* "We traded" on an "I have it": its own cards, from whoever said it. */
  function confirmHave(messageId: string) {
    propose({ messageId, quantity: 1 });
  }

  function propose(input: ProposeInput) {
    setTradeError(null);
    startTrade(async () => {
      const result = await safeAction(
        () => proposeTradeAction(threadId, input),
        DROPPED,
      );
      if (!result.ok) {
        setTradeError(result.message);
        return;
      }
      setComposingTrade(false);
      load();
    });
  }

  function answer(tradeId: string, yes: boolean) {
    setTradeError(null);
    startTrade(async () => {
      const result = await safeAction(() => answerTradeAction(tradeId, yes), DROPPED);
      if (!result.ok) {
        setTradeError(result.message);
        return;
      }
      load();
    });
  }

  function answerBinders(tradeId: string, binderAnswer: TradeBinderAction) {
    setTradeError(null);
    startTrade(async () => {
      const result = await safeAction(
        () => answerTradeBindersAction(tradeId, binderAnswer),
        DROPPED,
      );
      if (!result.ok) {
        setTradeError(result.message);
        return;
      }
      load();
    });
  }

  useEffect(() => {
    load();
  }, [load]);

  /* Blank lines at either end are trimmed; nothing left is not sent. */
  function send() {
    const body = tidyMessage(draft);
    if (!body) return;
    setError(null);
    startTransition(async () => {
      /* A starter's @ cards ride along; the server keeps only those
         whose words are still in the text (cleanMentions). */
      const mentions = draftMentionsFor(threadId);
      const result = await safeAction(
        () => sendMessageAction(threadId, body, mentions.length > 0 ? mentions : null),
        DROPPED,
      );
      if (!result.ok) {
        setError(result.message);
        return;
      }
      /* Only what was sent: more may have been typed while it went. */
      setDraft((now) => (tidyMessage(now) === body ? "" : now));
      reads.current += 1;
      const turn = reads.current;
      const thread = await safeAction(() => readThreadAction(threadId), null);
      if (thread?.ok && turn === reads.current) apply(thread);
    });
  }

  /*
   * Block, from the ⋯. Conversations do not end, the way a DM does
   * not; the block is how somebody is stopped, with the profile's own
   * words, asked once more before it happens.
   */
  function block() {
    if (!withPlayerId) return;
    startTransition(async () => {
      const result = await safeAction(() => blockPlayerAction(withPlayerId), DROPPED);
      if (result.ok) {
        setBlocked(true);
        setAsking(false);
      } else {
        setError("Could not block them. Try again in a moment.");
      }
    });
  }

  /* "We traded" is offered while no claim is waiting: one trade at a
     time per conversation. Its flow is the one it always was. */
  const canSayTraded =
    messages !== null &&
    !blocked &&
    !closed &&
    !composingTrade &&
    (trade === null || trade.status !== "pending");

  const menu: MenuItem[] = [
    ...(withPlayerId
      ? [
          {
            key: "profile",
            label: "View profile",
            icon: <UserRound />,
            onSelect: () => router.push(`/p/${withPlayerId}`),
          },
        ]
      : []),
    ...(canSayTraded
      ? [
          {
            key: "traded",
            label: "We traded",
            icon: <Handshake />,
            onSelect: () => {
              setTradeError(null);
              setComposingTrade(true);
            },
          },
        ]
      : []),
    {
      key: "report",
      label: "Report",
      icon: <Flag />,
      onSelect: () => setReporting(true),
    },
    ...(withPlayerId && !blocked
      ? [
          {
            key: "block",
            label: "Block",
            icon: <Ban />,
            onSelect: () => setAsking(true),
          },
        ]
      : []),
  ];

  const name = withName ?? "Conversation";
  const runs = messages ? messageRuns(messages) : [];
  /* The trade's state rides on the newest trade offer's card. An "I have
     it" sent with extras is one too: it has an offer behind it. */
  const statusAt = (messages ?? []).reduce(
    (last, message, at) =>
      carriesOffer(message.body, cardsOf(message).length, message.giveCount ?? null)
        ? at
        : last,
    -1,
  );

  return (
    <div className="flex flex-col gap-4">
      {/* Instagram's chat header: chevron, face, name over @handle, ⋯. */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="-ml-2 flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-text-primary hover:bg-elevated"
        >
          <ChevronLeft className="size-6" aria-hidden="true" />
        </button>
        {withPlayerId ? (
          <Link
            href={`/p/${withPlayerId}`}
            className="flex min-w-0 flex-1 items-center gap-2.5 hover:opacity-80"
          >
            <PlayerAvatar
              displayName={withName ?? "Player"}
              seed={withPlayerId}
              avatarUrl={withAvatarUrl}
              size="sm"
            />
            <span className="flex min-w-0 flex-col">
              <span className="truncate leading-tight font-semibold text-text-primary">
                {name}
              </span>
              {withHandle && (
                <span className="truncate text-xs leading-tight text-text-muted">
                  @{withHandle}
                </span>
              )}
            </span>
          </Link>
        ) : (
          <p className="min-w-0 flex-1 truncate font-semibold text-text-primary">
            {name}
          </p>
        )}
        <button
          type="button"
          onClick={load}
          aria-label="Refresh"
          disabled={pending}
          className={HEADER_BUTTON}
        >
          <RefreshCw
            className={cn(HEADER_ICON, pending && "animate-spin")}
            aria-hidden="true"
          />
        </button>
        <DotsMenu items={menu} label={`More about ${name}`} header />
      </div>

      {/* The subject, when the thread has one. A direct message is
          about whatever the two of them say it is. */}
      {cardName && (
        <p className="-mt-2 truncate text-xs text-text-muted">About {cardName}</p>
      )}

      <Card className="flex min-h-64 flex-col">
        {messages === null && error ? (
          <p role="alert" className="py-8 text-center text-text-muted">
            Could not load the messages.{" "}
            <button
              type="button"
              onClick={load}
              disabled={pending}
              className="cursor-pointer font-semibold text-accent hover:underline"
            >
              Try again
            </button>
          </p>
        ) : messages === null ? (
          <p role="status" className="flex justify-center py-8">
            <Spinner />
            <span className="sr-only">Loading messages</span>
          </p>
        ) : messages.length === 0 ? (
          <p className="py-8 text-center text-text-muted">No messages yet.</p>
        ) : (
          messages.map((message, index) => {
            const run = runs[index];
            const messageCards = cardsOf(message);
            /* A message carrying an offer is one card, words inside. */
            const offerView = offerMessageView(
              message.body,
              messageCards.length,
              message.giveCount ?? null,
            );
            return (
              <Fragment key={message.id}>
                {/* A time line only where the talk paused. */}
                {run?.showTime && (
                  <p className="pt-2 pb-3 text-center text-[11px] font-medium text-text-muted first:pt-0">
                    {threadTimeLabel(message.sentAt)}
                  </p>
                )}
                <div
                  className={cn(
                    "flex items-end gap-2",
                    message.yours ? "justify-end" : "justify-start",
                    run?.joinsNext ? "pb-0.5" : "pb-3 last:pb-0",
                  )}
                >
                  {/* Their face once per run, beside its last message,
                      and a space the same width beside the rest so the
                      bubbles line up. Never your own face. */}
                  {!message.yours &&
                    (run?.showFace ? (
                      <PlayerAvatar
                        displayName={withName ?? "Player"}
                        seed={withPlayerId ?? threadId}
                        avatarUrl={withAvatarUrl}
                        size="sm"
                        className="size-6! text-[10px]!"
                      />
                    ) : (
                      <span className="size-6 shrink-0" aria-hidden="true" />
                    ))}
                  <div
                    className={cn(
                      "flex max-w-[80%] min-w-0 flex-col gap-1",
                      message.yours ? "items-end self-end" : "items-start self-start",
                    )}
                  >
                    {/* The cards a message is about ("I have this", a
                        nearby match, an offer on a trade binder), on
                        the sender's side just above the words. An offer
                        on a binder carries several, so every one is
                        drawn, wrapping when they do not fit. */}
                    {offerView ? (
                      <OfferMessageCard
                        view={offerView}
                        cards={messageCards}
                        yours={message.yours}
                        theirName={withName}
                        trade={
                          index === statusAt && offer?.status === "agreed"
                            ? swapStarted
                              ? { done: true }
                              : {
                                  confirm: confirmAgreed,
                                  pending: tradePending,
                                  meet: meetAtLine(meetAt),
                                }
                            : null
                        }
                        have={
                          message.haveTrade === "done"
                            ? { done: true }
                            : message.haveTrade === "open" && !closed && !blocked
                              ? {
                                  confirm: () => confirmHave(message.id),
                                  pending: tradePending,
                                }
                              : null
                        }
                        status={
                          index === statusAt && offer && offer.status !== "agreed"
                            ? {
                                text: offerStatusLine(
                                  offer.status,
                                  offer.yourTurn,
                                  offer.them.displayName,
                                  offer.withdrawnBy,
                                ),
                                live:
                                  (offer.status === "open" ||
                                    offer.status === "countered") &&
                                  offer.yourTurn,
                              }
                            : null
                        }
                      />
                    ) : (
                      <>
                        <MessageCards message={message} />
                        <div
                          className={cn(
                            "rounded-[18px] px-3 py-2 text-sm",
                            message.yours
                              ? "bg-accent text-accent-contrast"
                              : "bg-elevated text-text-primary",
                          )}
                        >
                          <MessageWords body={message.body} />
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </Fragment>
            );
          })
        )}
      </Card>

      {blocked ? (
        <p className="flex items-center gap-2 text-sm text-text-secondary">
          <Check className="size-4" aria-hidden="true" />
          Blocked. Neither of you can message the other.
        </p>
      ) : closed ? (
        <p className="text-sm text-text-secondary">
          You can&rsquo;t message this person.
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {/* Block's question, asked from the ⋯. */}
          {asking && (
            <div className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-border p-3">
              <p className="text-sm font-semibold text-text-primary">
                Block {withName ?? "them"}?
              </p>
              <p className="text-sm text-text-secondary">
                You will not see their posts, and neither of you can message the other.
                They are not told.
              </p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  disabled={pending}
                  onClick={block}
                >
                  Block
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setAsking(false)}
                >
                  Keep
                </Button>
              </div>
            </div>
          )}
          {/* A two-way trade offer: both sides, whose move, the move. */}
          {offer && (
            <TradeOfferCard
              key={`${offer.id}:${offer.updatedAt}`}
              offer={offer}
              onChanged={load}
            />
          )}
          {/* The trade, between the messages and the composer: what was
              settled last, a claim waiting on one side, or the form the
              ⋯'s "We traded" opens. */}
          {messages !== null && (
            <ThreadTradeBlock
              trade={trade}
              kind={kind}
              cardName={cardName}
              withName={withName}
              imagesEnabled={imagesEnabled}
              playerGames={playerGames}
              onPropose={propose}
              swapLabel={swapLabel}
              onAnswer={answer}
              onBinders={answerBinders}
              pending={tradePending}
              error={tradeError}
              composing={composingTrade}
              onComposingChange={(open) => {
                setTradeError(null);
                setComposingTrade(open);
              }}
            />
          )}
          <MessageComposer
            value={draft}
            onChange={setDraft}
            onSend={send}
            pending={pending}
            leading={
              <PlusMenu
                disabled={messages === null}
                onChoose={(source) =>
                  setPicker({
                    mode: "tray",
                    source: source === "binders" ? "yours" : "search",
                  })
                }
              />
            }
          />
          {error && messages !== null && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
        </div>
      )}
      {/* The "+": the picker, then the tray's Send to chat or Offer, and
          the two-sided review an offer is sent from (chat-cards.tsx). */}
      <CardPickerSheet
        open={picker !== null}
        onClose={() => {
          const mode = picker?.mode;
          setPicker(null);
          if (mode === "give" || mode === "get") setReviewing(true);
        }}
        title={
          picker?.mode === "give"
            ? YOU_GIVE
            : picker?.mode === "get"
              ? YOU_GET
              : picker?.source === "search"
                ? CHAT_CARDS_COPY.searchTitle
                : CHAT_CARDS_COPY.binders
        }
        sources={
          picker?.mode === "give"
            ? ["yours"]
            : picker?.mode === "get"
              ? withPlayerId
                ? ["theirs", "flares", "search"]
                : ["search"]
              : ["yours", "search"]
        }
        initial={picker?.source ?? "yours"}
        otherPlayerId={withPlayerId}
        picks={pickerPicks}
        onToggle={onPickToggle}
        footer={
          picker?.mode === "tray" ? (
            <PickTray
              count={tray.length}
              pending={sharing}
              error={error}
              onSend={shareTray}
              onOffer={offerTray}
              onClear={() => setTray([])}
            />
          ) : (
            <Button
              type="button"
              className="w-full"
              onClick={() => {
                setPicker(null);
                setReviewing(true);
              }}
            >
              {CHAT_CARDS_COPY.done}
            </Button>
          )
        }
      />
      <OfferBuilderSheet
        open={reviewing && building !== null}
        onClose={() => setReviewing(false)}
        give={building?.give ?? []}
        get={building?.get ?? []}
        onChange={(side, next) =>
          setBuilding((current) => ({
            ...(current ?? { give: [], get: [] }),
            [side]: next,
          }))
        }
        onAdd={(side) => {
          setReviewing(false);
          setPicker({
            mode: side,
            source: side === "give" ? "yours" : withPlayerId ? "theirs" : "search",
          });
        }}
        onSend={sendOffer}
      />
      {/* Report files the conversation, not the person, so the admin
          opens the thread the reporter was actually in. */}
      <ReportSheet
        open={reporting}
        onClose={() => setReporting(false)}
        kind="thread"
        targetId={threadId}
      />
    </div>
  );
}

/**
 * Cards posted together, kept together.
 *
 * The founder: "should be able to post multiple flares in one group in
 * local — so it looks like one post." A room's board has grouped a pasted
 * deck under one folder since `posted_batch` arrived; Local carries the
 * same batch id now, so it can stop scrolling somebody's whole deck past
 * everybody nearby one card at a time.
 *
 * A batch of one is not a group: it is a card, and dressing it up as a
 * folder with a single thing inside would be worse than the row it
 * replaced.
 */
function groupFlares(
  flares: LocalFlare[],
): (
  | { kind: "one"; flare: LocalFlare }
  | { kind: "many"; batchId: string; flares: LocalFlare[] }
)[] {
  const out: (
    | { kind: "one"; flare: LocalFlare }
    | { kind: "many"; batchId: string; flares: LocalFlare[] }
  )[] = [];
  const seen = new Set<string>();

  for (const flare of flares) {
    if (!flare.batchId) {
      out.push({ kind: "one", flare });
      continue;
    }
    if (seen.has(flare.batchId)) continue;
    seen.add(flare.batchId);

    const group = flares.filter((other) => other.batchId === flare.batchId);
    if (group.length === 1) out.push({ kind: "one", flare });
    else out.push({ kind: "many", batchId: flare.batchId, flares: group });
  }

  return out;
}

/**
 * One posting act, shown as one post.
 *
 * The header carries what the whole group has in common — who, where, how
 * far, when — so each card underneath is just the card. Every face opens
 * the same zoom as everywhere else, with the group as its shelf, so one
 * swipe walks the deck.
 */
function FlareGroup({
  flares,
  onThreadOpened,
}: {
  flares: LocalFlare[];
  onThreadOpened: (threadId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const lead = flares[0];
  if (!lead) return null;

  const shelf = flares.map((flare) => ({
    imageUrl: flare.imageUrl,
    exactName: flare.cardName,
    cardNumber: flare.cardNumber,
    caption: flare.printingLabel,
    note: flare.note,
    lookingFor: flare.quantity,
    direction: (flare.intent === "showcase" ? "showcase" : "want") as
      "showcase" | "want",
  }));

  return (
    <div className="flex flex-col gap-3 border-t border-border p-3 first:border-t-0">
      <button
        type="button"
        onClick={() => setOpen((was) => !was)}
        aria-expanded={open}
        className="flex items-center gap-2 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold text-text-primary">
            {lead.deckLabel?.trim() || `${flares.length} cards`}
          </span>
          <span className="block truncate text-sm text-text-secondary">
            {lead.poster.name}
            {lead.isYours ? " (you)" : ""}
            {lead.storeName ? ` · ${lead.storeName}` : ""} · {milesLabel(lead.miles)} ·{" "}
            {agoLabel(lead.postedAt)}
          </span>
        </span>
        <span className="shrink-0 text-xs text-text-muted">
          {open ? "Hide" : `${flares.length} cards`}
        </span>
      </button>

      {/* The faces, always: a group nobody can see into is a headline
          with no story. */}
      <div className="flex flex-wrap gap-2">
        {flares.map((flare, index) => (
          <span key={flare.flareId} className="block w-12">
            <CardImageZoom
              imageUrl={flare.imageUrl}
              exactName={flare.cardName}
              cardNumber={flare.cardNumber}
              enabled
              caption={flare.printingLabel}
              note={flare.note}
              lookingFor={flare.quantity}
              direction={flare.intent === "showcase" ? "showcase" : "want"}
              siblings={shelf}
              position={index}
            />
          </span>
        ))}
      </div>

      {open &&
        flares.map((flare) => (
          <FlareRow key={flare.flareId} flare={flare} onThreadOpened={onThreadOpened} />
        ))}
    </div>
  );
}

/** The card a message carries, small, opening the card's page. */
/**
 * Every card a message carries, as bubbles. `cards` is the whole list;
 * a message from before many-card messages has only `card`, so that
 * one stands in when the list is empty.
 */
/** Every card a message carries; an older one has only `card`. */
function cardsOf(message: ThreadMessage): NonNullable<ThreadMessage["card"]>[] {
  return message.cards && message.cards.length > 0
    ? message.cards
    : message.card
      ? [message.card]
      : [];
}

function MessageCards({ message }: { message: ThreadMessage }) {
  const cards = cardsOf(message);
  if (cards.length === 0) return null;
  return (
    <div
      className={cn(
        "flex max-w-full flex-wrap gap-1.5",
        message.yours ? "justify-end" : "justify-start",
      )}
    >
      {cards.map((card, index) => (
        <CardBubble key={`${card.cardId}-${index}`} card={card} />
      ))}
    </div>
  );
}

function CardBubble({ card }: { card: NonNullable<ThreadMessage["card"]> }) {
  return (
    <Link
      href={`/cards/${card.cardId}`}
      className="flex max-w-full items-center gap-2 rounded-[var(--radius-control)] border border-border bg-elevated/60 p-2 hover:bg-elevated"
    >
      <Thumb imageUrl={card.imageUrl} />
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold text-text-primary">
          {card.name}
        </span>
        <span className="block truncate font-mono text-xs text-text-muted">
          {card.number}
        </span>
      </span>
    </Link>
  );
}

function Thumb({ imageUrl }: { imageUrl: string | null }) {
  return (
    <span className="block w-11 shrink-0 overflow-hidden rounded-[4px] border border-border bg-elevated">
      <span className="block aspect-[60/84] w-full">
        {imageUrl && (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={imageUrl}
            alt=""
            loading="lazy"
            className="size-full object-cover"
          />
        )}
      </span>
    </span>
  );
}

/** "trade or cash", "cash" or "trade": what this Flare takes. */
function acceptsLabelFor(flare: LocalFlare): string {
  return flare.acceptsTrade && flare.acceptsCash
    ? "trade or cash"
    : flare.acceptsCash
      ? "cash"
      : "trade";
}

/** A line's first word, capitalised: "Trade or cash". */
function capitalised(text: string): string {
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

/**
 * A message's words. A post shared from the app rides on a last line,
 * `cardflare://post/<id>`; the app draws the post there, and here it
 * reads "Shared a post" instead of a raw link.
 */
function MessageWords({ body }: { body: string }) {
  const { text, postId } = splitSharedPost(body);
  return (
    <>
      {text ? <p className="break-words whitespace-pre-wrap">{text}</p> : null}
      {postId ? <p className="italic opacity-80">Shared a post</p> : null}
    </>
  );
}
