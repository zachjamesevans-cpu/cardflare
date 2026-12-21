"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type ReactNode,
} from "react";
import { Tour } from "@/components/onboarding/tour";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import Link from "next/link";

import { AttachBinders } from "@/components/trades/attach-binders";
import { createTradeOfferAction } from "@/lib/trades/trade-offer-actions";
import { useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronRight,
  Flame,
  Hand,
  Lock,
  Pencil,
  Share2,
  XIcon,
} from "lucide-react";

import { HEADER_BUTTON, HEADER_ICON } from "@/components/ui/header-button";
import {
  QueueBanners,
  usePageQueues,
  type PageQueues,
} from "@/components/binder/page-queues";
import {
  usePocketDrag,
  useSlide,
  type DropSpot,
} from "@/components/binder/pocket-drag";
import {
  AddPocket,
  COLUMNS,
  EmptyPocket,
  POCKETS_PER_PAGE,
  PageDots,
  PocketTile,
  RingHoles,
} from "@/components/binder/pockets";
import {
  CardImageZoom,
  OfferPicksContext,
  useOfferBuild,
  type OfferBuild,
  type OfferSend,
  type OfferableCard,
  type ZoomAsk,
  type ZoomCard,
} from "@/components/cards/card-image-zoom";
import { Sheet } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { useOpened } from "@/components/ui/use-opened";
import { placeBinderCardAction, removeBinderCardAction } from "@/lib/binder/actions";
import { nightSharedLine } from "@/lib/events/night-binder-rules";
import {
  MOVE_HINT,
  MOVE_HINT_KEY,
  binderStatusLabel,
  wantedNearbyLine,
} from "@/lib/binder/binder-status";
import type { Binder, BinderCard, BinderSettingsPatch } from "@/lib/binder/binder";
import type { BinderCoverId } from "@/lib/binder/covers";
import {
  BINDER_OFFER_COPY,
  BINDER_OFFER_MAX_CARDS,
  BINDER_OFFER_NOTE_MAX,
  BINDER_PICK_HINT,
} from "@/lib/binder/offer-copy";
import { picksTotal, totalLine, totalPrice } from "@/lib/binder/binder-value";
import { inYourOfferLine } from "@/lib/feed/offer-copy";
import {
  LAST_POCKET,
  pageOf,
  pagesFor,
  placeInPockets,
} from "@/lib/binder/pocket-math";
import { isRenderableImageUrl } from "@/lib/cards/images";
import type { ScanRights } from "@/lib/cards/scan";
import { cn } from "@/lib/cn";

/*
 * The four things on this page that are only seen after a tap, loaded
 * when the tap happens and not with the binder: the Add cards sheet
 * (the search, the pasted list and the scanner behind it), the check
 * of a read page, the settings and the offer's review. Until one has
 * loaded there is nothing of it on the page, which is what a closed
 * sheet looked like anyway.
 */
const AddBinderCard = dynamic(() =>
  import("@/components/binder/add-binder-card").then((m) => m.AddBinderCard),
);
const BinderSettings = dynamic(
  () => import("@/components/binder/binder-settings").then((m) => m.BinderSettings),
  {
    /* Its sheet is already open around it: the ring, where the rows land. */
    loading: () => (
      <div className="flex min-h-40 items-center justify-center">
        <Spinner />
      </div>
    ),
  },
);
const QueueCheck = dynamic(() =>
  import("@/components/cards/queue-check").then((m) => m.QueueCheck),
);
const OfferReview = dynamic(() =>
  import("@/components/flares/offer-review").then((m) => m.OfferReview),
);

/**
 * The binder, open: the cards in pockets, a page at a time.
 *
 * Drawn the way a binder sits on a table: three by three pockets per
 * page, always (the founder: "Just have a 3x3."), arrows and dots to
 * turn it, and a tap on any pocket opens the card large in the same
 * viewer every other card on the site opens in.
 *
 * A trade binder is answerable. The founder: "Any card in a trade
 * binder you should be able to do the same stack as making an offer
 * on their trade cards - like scrolling through them with the same UI
 * as making an offer on someone's flares. Can then DM them about
 * them." So a signed-in visitor's viewer carries the Feed's stack: a
 * toggle on each card ("I want this card"), the tray, the bar under
 * the pages, and the same review, whose send is one message in the
 * pair's conversation (`offerOnBinderAction`). Somebody signed out is
 * shown the way in instead. The owner, and a binder that is not up for
 * trade, get the viewer as it was.
 *
 * And shareable: "Add a public link that can be shared for binders so
 * they can view it on web or app." Share is its own round button at the
 * top, beside the pencil and never inside it (the founder: "Share
 * button shouldn't be in same bubble as edit."), for the owner and a
 * visitor alike. It hands the system share sheet the short link,
 * cardflare.gg/b/<shareCode>, or copies it. On the owner's private
 * binder it stays, and says what would make it shareable.
 *
 * The owner's tools are the page itself. The founder (round 3): "the
 * add cards button and edit button are completely redundant because
 * you should be able to do both of those on that screen already.
 * Delete." So a card goes in through the "+" in an empty pocket, and
 * a card comes out by dropping it on the Remove zone that appears
 * under the page while one is held. The settings (name, Up for trade,
 * cover, Delete binder) live in a sheet behind the pencil at the top:
 * "Maybe a small edit icon at the top or something." A visitor gets the "On your hunts" chip when any card is one they
 * are hunting, and the message door.
 *
 * REAL POCKETS. Every card has a pocket (page 1 is 0 to 8), and a gap
 * stays a gap, the way a binder keeps a slot open for a card still
 * being chased. Every empty pocket on the owner's binder is a "+" that
 * opens Add cards FOR THAT POCKET: "Adding a card in a specific slot
 * should put that exact card there." Once the last page is full the
 * owner sees one more page of them (`pagesFor`). A visitor's empty
 * pockets stay empty.
 *
 * HOLD AND MOVE, in one gesture (`usePocketDrag`). The founder: "I
 * should be able to hold it down, and without lifting finger start
 * moving the cards around." A finger held on a card lifts it, a mouse
 * lifts it by moving; while it is up the pocket under it shows where
 * it will land and the other cards slide aside exactly as the drop
 * will put them (`placeInPockets`, the database's own rule: an empty
 * pocket takes it, a full one slides the run along to the next gap).
 * Held at the page's edge or over an arrow, the page turns. Let go,
 * the move paints at once and `placeBinderCardAction` keeps it; a
 * refusal puts the card back and says so. Alt and the arrow keys do
 * the same from a keyboard, pocket by pocket.
 *
 * PAGES READ IN THE BACKGROUND. Whole binder pages scanned from Add
 * cards are read on the server while the player does something else.
 * Over the pockets, one banner per queue still out (`QueueBanners`):
 * "Finding the cards on 5 pages" and a spinner while the reader works,
 * then "5 pages ready to check" and Check now, which opens the check
 * (`QueueCheck`). The notice opens the same check by its link,
 * `?scan=<batchId>` (`openScan`). A page that did not read is
 * retaken from the check, in the scanner, for that page of that queue.
 *
 * The page's settings and order are held here as live values so a
 * change paints at once; the server's copy arrives behind it with the
 * refresh and wins, which is also what keeps two tabs honest. The
 * line under the title follows the live Up for trade switch, so
 * flipping it in the sheet repaints the words at the top.
 */

type Settings = {
  cover: BinderCoverId;
  forTrade: boolean;
  isPublic: boolean;
  name: string;
};

const settingsOf = (binder: Binder): Settings => ({
  cover: binder.cover,
  forTrade: binder.forTrade,
  isPublic: binder.isPublic,
  name: binder.name,
});

/**
 * The line under the pill, when there is one: only the night-shared
 * line a visitor needs. The same on the app's Binder screen.
 */
function binderLine(
  forTrade: boolean,
  yours: boolean,
  ownerName: string,
  isPublic = false,
): string | null {
  /* The owner has none: the pill says which way the switch is and
     opens the sheet that explains it. A visitor sees a private binder
     only when its owner brought it to a night and showed it to that
     night's attendees, and is told so. */
  if (yours || forTrade || isPublic) return null;
  return nightSharedLine(ownerName);
}

export function BinderView({
  binder,
  imagesEnabled,
  playerGames = [],
  title,
  footer = null,
  offerAs = null,
  nightId = null,
  scanRights = null,
  pageQueues = null,
  openScan = null,
  wanted = {},
  fresh = [],
}: {
  binder: Binder;
  imagesEnabled: boolean;
  /** The owner's sign-up games, for the search's default chip. */
  playerGames?: readonly string[];
  /** The visible heading, or null when the shell already names the page. */
  title: string | null;
  /** A visitor's one control under the page: the message door. */
  footer?: ReactNode;
  /**
   * Who may make an offer on the cards: a signed-in "player" who is
   * not the owner and not blocked either way, or a signed-out "guest",
   * who is shown the way in. Null for everyone else.
   */
  offerAs?: "player" | "guest" | null;
  /** Opened from a night, for a binder brought there: the offer carries it. */
  nightId?: string | null;
  /** What the owner may scan from the Add cards sheet: see `scanRights`. */
  scanRights?: ScanRights | null;
  /** The owner's page queues, read with the page; null reads them here. */
  pageQueues?: PageQueues | null;
  /** A queue to check as the page opens: the notice's `?scan=<batchId>`. */
  openScan?: string | null;
  /** Your binder up for trade: card id to how many people nearby want it. */
  wanted?: Readonly<Record<string, number>>;
  /**
   * Opened from a friend's pickup (2026-11-29): the cards that just went
   * in. They wear NEW; the binder still opens at its first page, since
   * the pickup already showed them.
   */
  fresh?: readonly string[];
}) {
  const router = useRouter();
  const [settings, setSettings] = useState(() => settingsOf(binder));
  const [cards, setCards] = useState(binder.cards);
  /* The server's copy, when a refresh brings a new one, replaces the
     live values: the documented way to derive state from a prop. */
  const [seen, setSeen] = useState(binder);
  if (seen !== binder) {
    setSeen(binder);
    setSettings(settingsOf(binder));
    setCards(binder.cards);
  }

  const [at, setAt] = useState(0);
  const freshIds = useMemo(() => new Set(fresh), [fresh]);
  const [onHuntsOnly, setOnHuntsOnly] = useState(false);
  /** The Add cards sheet, open, and the pocket that opened it, or the page to retake. */
  const [adding, setAdding] = useState<{
    pocket: number | null;
    retake?: { batchId: string; page: number };
  } | null>(null);
  /** The page queue being checked. */
  const [checking, setChecking] = useState<string | null>(
    binder.yours ? openScan : null,
  );
  const queues = usePageQueues(binder.id, binder.yours, pageQueues);
  const [settingsOpen, setSettingsOpen] = useState(false);
  /* The Add cards sheet is drawn from its first opening on: see the top. */
  const addOpened = useOpened(adding !== null);
  const [error, setError] = useState<string | null>(null);
  /** What the last batch of adds said: "Added 3 cards." */
  const [added, setAdded] = useState<string | null>(null);
  /** Share was pressed on the owner's private binder. */
  const [shareRefused, setShareRefused] = useState(false);
  const [pending, start] = useTransition();

  /*
   * WHAT IT IS WORTH (2026-12-18): each pocket's market price and the
   * binder's total, read after the binder so opening one never waits
   * on prices. Read again when the cards change. Anything but a map of
   * prices (a refusal, an old server) is no prices, never a crash. The
   * app's Binder screen reads the same route.
   */
  const [values, setValues] = useState<Readonly<Record<string, number | null>>>({});
  const valuesUrl = `/api/players/${encodeURIComponent(binder.ownerId)}/binders/${encodeURIComponent(binder.id)}/values`;
  /* The cards themselves, not how many: a card swapped for another keeps
     the count and needs its own price. */
  const valuesKey = `${valuesUrl}:${cards
    .map((card) => `${card.entryId}/${card.printingId ?? ""}`)
    .sort()
    .join()}`;
  useEffect(() => {
    let live = true;
    fetch(valuesUrl, { credentials: "same-origin" })
      .then((response) => (response.ok ? response.json() : null))
      .then((answer: unknown) => {
        if (!live) return;
        const map =
          answer && typeof answer === "object" && "values" in answer
            ? (answer as { values: unknown }).values
            : null;
        setValues(
          map && typeof map === "object" && !Array.isArray(map)
            ? (map as Record<string, number | null>)
            : {},
        );
      })
      .catch(() => {});
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valuesKey]);
  const worth = useMemo(() => totalLine(cards, values), [cards, values]);

  /* The pockets a checked page must not write over. */
  const taken = useMemo(() => new Set(cards.map((card) => card.pocket)), [cards]);
  const closeCheck = () => {
    setChecking(null);
    queues.refresh();
    /* Opened by the notice's link: the link is spent once it is closed. */
    if (openScan && window.location.search.includes("scan=")) {
      window.history.replaceState(null, "", window.location.pathname);
    }
  };

  /* A visitor's "On your hunts" packs the matches into pockets in a
     row; everything else is drawn where it sits. */
  const list = useMemo(
    () =>
      !binder.yours && onHuntsOnly
        ? cards
            .filter((card) => card.onYourHunt)
            .map((card, index) => ({ ...card, pocket: index }))
        : cards,
    [binder.yours, onHuntsOnly, cards],
  );
  const perPage = POCKETS_PER_PAGE;
  /* Enough pages to reach the last card; for the owner, one more of
     "+" pockets once the last page is full. */
  const pages = pagesFor(list, binder.yours);
  /* Never off the end: removing the last card on the last page folds
     back onto a page that exists. */
  const page = Math.min(at, pages - 1);

  /*
   * THE GESTURE. Let go over a pocket, the card goes there; over
   * Remove, it leaves; anywhere else, it goes back. Held over an edge,
   * the page turns.
   */
  const {
    lifted,
    over: hovering,
    grid,
    ghost,
    pocketProps,
  } = usePocketDrag({
    enabled: binder.yours && !pending,
    columns: COLUMNS,
    onDrop: (entryId, spot) => {
      if (spot === "remove") remove(entryId);
      else if (typeof spot === "number") move(entryId, page * perPage + spot);
    },
    onTurn: (side) => {
      const next = side === "prev" ? page - 1 : page + 1;
      if (next >= 0 && next < pages) setAt(next);
    },
    canTurn: (side) => (side === "prev" ? page > 0 : page < pages - 1),
  });
  const dragging = lifted?.entryId ?? null;
  const over: DropSpot | null = dragging ? hovering : null;
  const landing = typeof over === "number" ? page * perPage + over : null;
  /* While a card is held over a pocket, the page is drawn as the drop
     would leave it: the others already slid aside. */
  const drawn =
    dragging && landing !== null ? placeInPockets(list, dragging, landing) : list;
  const pockets = pageOf(drawn, page);
  /* The page's first empty pocket says "+ Add"; the rest stay quiet. */
  const firstEmpty = pockets.findIndex((entry) => !entry);
  const held = dragging ? cards.find((card) => card.entryId === dragging) : undefined;

  /* The move tip: shown until the owner has held a card once, then
     never again on this device. Hidden on the server, so it never
     flashes in for somebody who has already seen it. */
  const hintDone = useSyncExternalStore(onHintChange, readHintDone, () => true);
  useEffect(() => {
    if (dragging && !hintDone) finishHint();
  }, [dragging, hintDone]);

  /* The cards somebody nearby wants, for the line and the pockets' strip. */
  const wantedIds = new Set(
    Object.keys(wanted).filter((cardId) => (wanted[cardId] ?? 0) > 0),
  );
  const wantedCount = cards.filter((card) => wantedIds.has(card.cardId)).length;
  const slide = useSlide(
    grid,
    `${page}:${pockets.map((card) => card?.entryId ?? "").join(",")}`,
  );

  /*
   * THE OFFER, as the Feed post's. The picks live here, for the page's
   * life, and reach every pocket's viewer through `OfferPicksContext`,
   * so a card picked from one pocket is still picked when the viewer is
   * opened from another. Keyed by the pocket's entry id, capped at the
   * copies in the pocket. The send is the binder's: one message.
   */
  /* A binder brought to a night takes offers there too, whatever its
     own setting: its owner chose to show it to the night's players. */
  const asking =
    !binder.yours && (settings.forTrade || nightId !== null) && offerAs !== null;
  const picking = asking && offerAs === "player";
  const offerable = useMemo<OfferableCard[]>(
    () =>
      picking
        ? cards.map((card) => ({
            flareId: card.entryId,
            name: card.name,
            imageUrl: card.imageUrl,
            printingLabel: card.printingLabel,
            max: Math.max(1, card.quantity),
          }))
        : [],
    [picking, cards],
  );
  /** What the last send said, and the conversation it went to. */
  const [sent, setSent] = useState<{ message: string; threadId: string } | null>(null);
  /* Your binders that go with the offer, for them to pick back from
     (2026-12-02): null until the list arrives, then your trade ones. */
  const [attach, setAttach] = useState<string[] | null>(null);
  /* Cards of yours the review's "+" added ride as "You give" on it. */
  const sendOffer: OfferSend = async (lines, message, give = []) => {
    const result = await createTradeOfferAction(
      binder.id,
      {
        items: lines.map((line) => ({ entryId: line.key, quantity: line.quantity })),
        note: message.trim() || null,
        attachBinderIds: attach ?? undefined,
        give,
      },
      nightId,
    );
    if (!result.ok) return { ok: false, message: result.message, refused: [] };
    setSent({ message: result.message, threadId: result.threadId });
    return { ok: true, offered: lines.length, refused: [] };
  };
  const build = useOfferBuild(null, offerable, sendOffer);
  const offers: OfferBuild = {
    ...build,
    /* Never past what one offer carries; a new pick starts a new offer. */
    toggle: (key) => {
      if (!(key in build.picks) && build.count >= BINDER_OFFER_MAX_CARDS) return;
      setSent(null);
      build.toggle(key);
    },
  };
  /* The review is drawn from its first opening on: see the top. */
  const reviewOpened = useOpened(offers.reviewOpen);
  const chat = sent ? `/local?thread=${encodeURIComponent(sent.threadId)}` : null;

  const askFor = (card: BinderCard): ZoomAsk | null => {
    if (!asking) return null;
    if (!picking) {
      return {
        mode: "sign-in",
        href: `/login?next=/b/${binder.id}`,
        label: BINDER_OFFER_COPY.signIn,
      };
    }
    return {
      mode: "pick",
      key: card.entryId,
      want: BINDER_OFFER_COPY.want,
      picked: BINDER_OFFER_COPY.picked,
      max: BINDER_OFFER_MAX_CARDS,
      sent: sent && chat ? { message: sent.message, href: chat } : null,
    };
  };

  const zoomCards: ZoomCard[] = list.map((card) => ({
    imageUrl: card.imageUrl,
    exactName: card.name,
    cardNumber: card.number,
    caption: card.printingLabel,
    note: card.note,
    direction: "showcase",
    ask: askFor(card),
    /* Your own pocket's copies, in the large view (2026-12-04). */
    copies: binder.yours
      ? { binderId: binder.id, entryId: card.entryId, quantity: card.quantity }
      : null,
  }));

  const act = (work: () => Promise<{ ok: true } | { ok: false; message: string }>) => {
    if (pending) return;
    setError(null);
    start(async () => {
      const result = await work();
      if (!result.ok) {
        setError(result.message);
        return;
      }
      router.refresh();
    });
  };

  const paint = (patch: BinderSettingsPatch) =>
    setSettings((current) => ({ ...current, ...patch }));

  /**
   * Put the card in `pocket`, as the database will: an empty pocket
   * takes it, a full one slides the run along to the next gap. Painted
   * at once, and the page follows the card so it is seen landing; a
   * refusal puts every card back where it was and says so.
   */
  const move = (entryId: string, pocket: number) => {
    if (pending) return;
    const card = cards.find((entry) => entry.entryId === entryId);
    if (!card || pocket < 0 || pocket > LAST_POCKET || card.pocket === pocket) return;
    const before = cards;
    setCards(placeInPockets(cards, entryId, pocket));
    setAt(Math.floor(pocket / perPage));
    setError(null);
    setAdded(null);
    start(async () => {
      const result = await placeBinderCardAction(binder.id, { entryId, pocket });
      if (!result.ok) {
        setCards(before);
        setError(`${result.message} It is back where it was.`);
        return;
      }
      router.refresh();
    });
  };

  /**
   * Take the card out: the pocket empties at once and the server
   * follows; a refusal paints the card back through the refresh. The
   * count line under the title catches up with the refresh too.
   */
  const remove = (entryId: string) => {
    if (pending) return;
    const card = cards.find((entry) => entry.entryId === entryId);
    if (!card) return;
    setAdded(null);
    setCards((current) => current.filter((entry) => entry.entryId !== entryId));
    act(() => removeBinderCardAction(card.entryId, binder.id));
  };

  /* "7 cards · $172": the total once any pocket has a price. */
  const countLine = `${binder.count} ${binder.count === 1 ? "card" : "cards"}${
    worth ? ` · ${worth}` : ""
  }`;
  const picksValue = picksTotal(offers.picks, values);
  const line = binderLine(
    settings.forTrade,
    binder.yours,
    binder.ownerName,
    settings.isPublic,
  );
  /* A link opens for anyone once the binder is shown: public, or up. */
  const shareable = settings.forTrade || settings.isPublic;

  /* The name a share sheet and a chat preview give the link. */
  const shareTitle = `${binder.ownerName}'s ${settings.name}`;

  const view = (
    <div className="flex w-full flex-col gap-4">
      {/* The title row: the words on the left; on the right, Share in
          its own round button, and for the owner the pencil that opens
          the settings sheet beside it. */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-2">
          {title && (
            <h2 className="truncate text-lg font-extrabold text-text-primary">
              {title}
            </h2>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <span data-tour="binder:status" className="flex">
              <StatusPill
                label={binderStatusLabel(settings.forTrade, settings.isPublic)}
                on={settings.forTrade}
                onClick={binder.yours ? () => setSettingsOpen(true) : undefined}
              />
            </span>
            <span className="text-sm text-text-muted tabular-nums">{countLine}</span>
          </div>
          {line && <p className="text-sm text-text-secondary">{line}</p>}
          {binder.yours && settings.forTrade && wantedCount > 0 && (
            <Link
              href="/feed/wanted"
              className="inline-flex items-center gap-1.5 self-start text-sm font-bold text-accent hover:underline focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
            >
              <Flame className="size-3.5" aria-hidden="true" />
              {wantedNearbyLine(wantedCount)}
              <ChevronRight className="size-3.5" aria-hidden="true" />
            </Link>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {(binder.yours || shareable) && (
            <span data-tour="binder:share" className="flex">
              <ShareBinder
                binderId={binder.id}
                shareCode={binder.shareCode}
                title={shareTitle}
                forTrade={shareable}
                onPrivate={() => setShareRefused(true)}
              />
            </span>
          )}
          {binder.yours && (
            <button
              type="button"
              aria-label="Binder settings"
              data-tour="binder:settings"
              onClick={() => setSettingsOpen(true)}
              className={HEADER_BUTTON}
            >
              <Pencil className={HEADER_ICON} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Share on a private binder: no link to give, so the reason,
          inline, until Up for trade is on. */}
      {shareRefused && !shareable && (
        <p role="status" className="text-sm text-text-secondary">
          {PRIVATE_SHARE_LINE}
        </p>
      )}

      {!binder.yours && binder.onYourHunts > 0 && (
        <div className="flex gap-2" role="group" aria-label="Show">
          <Chip
            label="All"
            on={!onHuntsOnly}
            onClick={() => {
              setOnHuntsOnly(false);
              setAt(0);
            }}
          />
          <Chip
            label="On your hunts"
            count={binder.onYourHunts}
            on={onHuntsOnly}
            onClick={() => {
              setOnHuntsOnly(true);
              setAt(0);
            }}
          />
        </div>
      )}

      {/* Pages being read in the background, and ready to check. */}
      {binder.yours && <QueueBanners queues={queues.queues} onCheck={setChecking} />}

      {/* The page: pockets on the binder-page background, the arrows
          over its middle. */}
      {/* The first time you open a binder of your own: four stops, once
          (onboarding/tour), the status pill first: what Up for trade does. */}
      <Tour id="binder" when={binder.yours} />
      <div
        className="cfa-bg-binder-page relative overflow-hidden rounded-[var(--radius-card)] p-3 shadow-[var(--shadow-card)]"
        data-tour="binder:pockets"
      >
        <RingHoles />
        <ul
          ref={grid}
          className="grid grid-cols-3 gap-1.5"
          aria-label={`Page ${page + 1} of ${pages}`}
        >
          {pockets.map((card, index) => {
            const slot = page * perPage + index;
            /* The held card's own pocket: where it will land, or where
               it goes back to, drawn faint with the accent ring. */
            const own = card !== undefined && card.entryId === dragging;
            /* In your offer: the same accent ring, at full strength. */
            const picked =
              picking && card !== undefined && (offers.picks[card.entryId] ?? 0) > 0;
            return (
              <li
                key={card ? card.entryId : `empty-${page}-${index}`}
                ref={card ? slide(card.entryId) : undefined}
                className={cn(
                  "relative rounded-[5px] transition-opacity",
                  own && "opacity-40 ring-2 ring-accent",
                  picked && !own && "ring-2 ring-accent",
                )}
              >
                {card ? (
                  <div
                    role="group"
                    aria-label={
                      binder.yours
                        ? `${card.name}, page ${page + 1}, pocket ${index + 1}. Hold or drag to move it, or hold Alt and use the arrow keys.`
                        : undefined
                    }
                    /* A pocket whose card has no picture to open has
                       no button inside, so the group itself takes the
                       focus and the keys. */
                    tabIndex={
                      binder.yours &&
                      !(imagesEnabled && isRenderableImageUrl(card.imageUrl))
                        ? 0
                        : undefined
                    }
                    {...(binder.yours ? pocketProps(card.entryId) : {})}
                    onKeyDown={
                      binder.yours
                        ? (event) => {
                            if (!event.altKey) return;
                            if ((event.target as HTMLElement).closest("dialog")) return;
                            const step = ARROW_STEP(event.key);
                            if (step === null) return;
                            event.preventDefault();
                            move(card.entryId, card.pocket + step);
                          }
                        : undefined
                    }
                    className={cn(
                      "rounded-[5px]",
                      binder.yours &&
                        "cursor-grab touch-manipulation select-none [-webkit-touch-callout:none] active:cursor-grabbing",
                    )}
                  >
                    <CardImageZoom
                      imageUrl={card.imageUrl}
                      exactName={card.name}
                      cardNumber={card.number}
                      caption={card.printingLabel}
                      note={card.note}
                      direction="showcase"
                      enabled={imagesEnabled}
                      siblings={zoomCards}
                      position={list.findIndex(
                        (entry) => entry.entryId === card.entryId,
                      )}
                      ask={askFor(card)}
                      thumbClassName="w-full"
                      thumb={
                        <PocketTile
                          card={card}
                          imagesEnabled={imagesEnabled}
                          wanted={settings.forTrade ? (wanted[card.cardId] ?? 0) : 0}
                          fresh={freshIds.has(card.cardId)}
                          price={values[card.entryId] ?? null}
                        />
                      }
                    />
                  </div>
                ) : binder.yours ? (
                  <AddPocket
                    onClick={() => setAdding({ pocket: slot })}
                    quiet={index !== firstEmpty}
                  />
                ) : (
                  <EmptyPocket />
                )}
              </li>
            );
          })}
        </ul>
      </div>

      {/*
       * REMOVE, under the page, only while a card is in the air. The
       * one way a card leaves the binder: it is dropped here. Drawn in
       * the danger colour so it cannot be mistaken for a pocket, and
       * not drawn at all when nothing is held.
       */}
      {binder.yours && dragging && (
        <div
          role="group"
          aria-label="Remove from binder"
          data-drop="remove"
          className={cn(
            "flex h-14 items-center justify-center rounded-[var(--radius-control)] border-2 border-dashed border-danger text-sm font-semibold text-danger transition-colors",
            over === "remove" ? "bg-danger/20" : "bg-danger/5",
          )}
        >
          Remove
        </div>
      )}

      {/* The card in the hand: over everything, under the finger, a
          little bigger and casting a shadow, the way the app lifts it. */}
      {held &&
        lifted &&
        createPortal(
          <div
            ref={ghost}
            aria-hidden="true"
            className="pointer-events-none fixed top-0 left-0 z-50 rounded-[5px] shadow-[var(--shadow-panel)]"
            style={{ width: lifted.width, height: lifted.height }}
          >
            <PocketTile card={held} imagesEnabled={imagesEnabled} />
          </div>,
          document.body,
        )}

      {pages > 1 && <PageDots pages={pages} page={page} onPick={setAt} />}

      {/* The offer bar, always on somebody's trade binder (2026-12-18):
          "Tap cards to trade for them" before anything is picked, then
          "2 in your offer", the picks' value, and Send offer, which
          opens the review. Once an offer goes, what it said and the
          way into the chat. The app's OfferBar. */}
      {picking && (
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="flex w-full items-center gap-3 rounded-[var(--radius-panel)] border border-accent bg-elevated px-4 py-3 text-left shadow-[var(--shadow-panel)]">
            <div className="flex min-w-0 flex-1 flex-col gap-px">
              <p
                role="status"
                className={cn(
                  "text-[15px] font-bold tabular-nums",
                  offers.count > 0 ? "text-text-primary" : "text-text-secondary",
                )}
              >
                {offers.count > 0 ? inYourOfferLine(offers.count) : BINDER_PICK_HINT}
              </p>
              {offers.count > 0 && picksValue > 0 && (
                <p className="text-[13px] font-extrabold text-accent tabular-nums">
                  {totalPrice(picksValue)}
                </p>
              )}
            </div>
            {offers.count > 0 && (
              <button
                type="button"
                onClick={offers.openReview}
                className="shrink-0 cursor-pointer rounded-full bg-accent px-4 py-2 text-sm font-extrabold text-accent-contrast transition-colors hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-canvas focus-visible:outline-none"
              >
                {`${BINDER_OFFER_COPY.send} →`}
              </button>
            )}
          </div>
          {offers.count > 0 && <AttachBinders value={attach} onChange={setAttach} />}
          {sent && chat && offers.count === 0 && (
            <p role="status" className="text-sm text-text-secondary">
              <span className="font-semibold text-accent">{sent.message}</span>{" "}
              <Link
                href={chat}
                className="font-semibold text-accent hover:underline focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
              >
                Open the chat
              </Link>
            </p>
          )}
        </div>
      )}

      {binder.yours && cards.length > 0 && !hintDone && (
        <MoveTip onClose={finishHint} />
      )}

      {binder.count === 0 && (
        <p className="text-center text-sm text-text-muted">
          {binder.yours
            ? "Cards you would trade. Add the ones you carry."
            : "Nothing to trade yet."}
        </p>
      )}

      {error && (
        <p role="alert" className="text-center text-sm text-danger">
          {error}
        </p>
      )}

      {/* What the last batch of adds did, in the action's words. */}
      {added && !error && (
        <p role="status" className="text-center text-sm text-text-secondary">
          {added}
        </p>
      )}

      {binder.yours ? (
        <>
          {/* The Add cards sheet, opened from the "+" pockets alone,
              each one opening it for its own pocket. */}
          {addOpened && (
            <AddBinderCard
              binderId={binder.id}
              imagesEnabled={imagesEnabled}
              playerGames={playerGames}
              open={adding !== null}
              onOpenChange={(open) => {
                if (open) return;
                setAdding(null);
                /* Pages may have gone to be read: their banner, at once. */
                queues.refresh();
              }}
              pocket={adding?.pocket ?? null}
              inBinder={cards}
              rights={scanRights}
              pagesLeft={queues.known ? queues.left : undefined}
              retake={adding?.retake ?? null}
              onAdded={(message, firstPocket) => {
                setError(null);
                setAdded(message);
                if (firstPocket !== null) setAt(Math.floor(firstPocket / perPage));
              }}
            />
          )}
          {/* A closed check drew an empty, closed sheet; now it draws
              nothing, and each queue still gets a check of its own. */}
          {checking && (
            <QueueCheck
              key={checking}
              batchId={checking}
              imagesEnabled={imagesEnabled}
              playerGames={playerGames}
              taken={taken}
              onClose={closeCheck}
              onPlaced={(message, firstPocket) => {
                setError(null);
                setAdded(message);
                if (firstPocket !== null) setAt(Math.floor(firstPocket / perPage));
                closeCheck();
                router.refresh();
              }}
              onRetake={
                scanRights?.pages === "on" && checking
                  ? (page) => {
                      const batchId = checking;
                      closeCheck();
                      setAdding({ pocket: null, retake: { batchId, page } });
                    }
                  : null
              }
            />
          )}
          <Sheet
            open={settingsOpen}
            onClose={() => setSettingsOpen(false)}
            title="Binder settings"
            hideTitle
          >
            <BinderSettings
              binderId={binder.id}
              name={settings.name}
              count={binder.count}
              forTrade={settings.forTrade}
              isPublic={settings.isPublic || settings.forTrade}
              cover={settings.cover}
              onChange={paint}
              isDefault={binder.isDefault}
            />
          </Sheet>
        </>
      ) : (
        footer
      )}

      {/* The review, once for every pocket: the Flare's sheet, in the
          binder's words, closing on a send so the page can say where
          the offer went. */}
      {picking && reviewOpened && (
        <OfferReview
          open={offers.reviewOpen}
          onClose={offers.closeReview}
          lines={offers.lines}
          onQuantity={offers.setQuantity}
          onRemove={offers.remove}
          onSubmit={offers.submit}
          onSent={offers.clear}
          sendLabel={BINDER_OFFER_COPY.send}
          notePlaceholder={BINDER_OFFER_COPY.notePlaceholder}
          noteMax={BINDER_OFFER_NOTE_MAX}
          closeOnSent
          addFromBinders
        />
      )}
    </div>
  );

  /* The picks reach every pocket's viewer, and the bar, from here. */
  return picking ? (
    <OfferPicksContext.Provider value={offers}>{view}</OfferPicksContext.Provider>
  ) : (
    view
  );
}

/** What the owner of a private binder is told when they press Share. */
const PRIVATE_SHARE_LINE = "Turn on Show on your profile to share this binder.";

/**
 * SHARE, at the top of the binder, in its own round button: the
 * founder, "Share button shouldn't be in same bubble as edit." The link
 * is the short one, cardflare.gg/b/<shareCode> (the binder's id for a
 * binder from before codes), which opens the binder on the web for
 * anyone and in the app on a phone that has it. A phone's own share
 * sheet when there is one (a dismissed sheet is not an error); anywhere
 * else the link is copied and "Link copied" shows beside the button for
 * two seconds, because a button that copies silently gets pressed four
 * times. A private binder has no link to give, so on the owner's the
 * button stays and says, under the title, what would make it
 * shareable: never a dead press.
 */
function ShareBinder({
  binderId,
  shareCode,
  title,
  forTrade,
  onPrivate,
}: {
  binderId: string;
  /** The short link's code; null for a binder that has none yet. */
  shareCode: string | null;
  title: string;
  /** Shown to others (public or up for trade), as the page holds it live. */
  forTrade: boolean;
  /** Pressed on a private binder: the page says why there is no link. */
  onPrivate: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const share = async () => {
    if (!forTrade) {
      onPrivate();
      return;
    }
    const url = `${window.location.origin}/b/${shareCode ?? binderId}`;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, url });
        return;
      } catch (error) {
        /* Dismissed: they changed their mind, and that is the end of it. */
        if (error instanceof DOMException && error.name === "AbortError") return;
        /* Refused for another reason: copying still works. */
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      /* Clipboard refused: nothing more to offer here. */
    }
  };

  return (
    <>
      <span
        role="status"
        aria-live="polite"
        className="text-xs font-semibold text-accent"
      >
        {copied ? "Link copied" : ""}
      </span>
      <button
        type="button"
        onClick={() => void share()}
        aria-label="Share binder"
        title="Share binder"
        className={HEADER_BUTTON}
      >
        {copied ? (
          <Check className={cn(HEADER_ICON, "text-accent")} aria-hidden="true" />
        ) : (
          <Share2 className={HEADER_ICON} aria-hidden="true" />
        )}
      </button>
    </>
  );
}

/** One slot sideways, one row up or down, or nothing for any other key. */
function ARROW_STEP(key: string): number | null {
  switch (key) {
    case "ArrowLeft":
      return -1;
    case "ArrowRight":
      return 1;
    case "ArrowUp":
      return -COLUMNS;
    case "ArrowDown":
      return COLUMNS;
    default:
      return null;
  }
}

/** "All", "On your hunts 3": the two ways to look at somebody's binder. */
function Chip({
  label,
  count,
  on,
  onClick,
}: {
  label: string;
  count?: number;
  on: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "shrink-0 cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
        on
          ? "border-accent bg-accent text-accent-contrast"
          : "border-border bg-surface text-text-secondary hover:border-border-strong hover:text-text-primary",
      )}
    >
      {label}
      {count !== undefined && (
        <span className="ml-1 tabular-nums opacity-80">{count}</span>
      )}
    </button>
  );
}

/**
 * Which way the switch is, as a pill: lime when up for trade, quiet
 * otherwise. The owner's opens the settings sheet, where the switch
 * and its explanation live; a visitor's is a label. The app's
 * StatusPill in screens/binder.tsx is the same pill.
 */
function StatusPill({
  label,
  on,
  onClick,
}: {
  label: string;
  on: boolean;
  onClick?: () => void;
}) {
  const Icon = on ? ArrowLeftRight : Lock;
  const className = cn(
    "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold",
    on
      ? "bg-accent text-accent-contrast"
      : "border border-border bg-elevated text-text-secondary",
  );
  const body = (
    <>
      <Icon className="size-3" strokeWidth={2.5} aria-hidden="true" />
      {label}
      {onClick && <ChevronDown className="size-3 opacity-70" aria-hidden="true" />}
    </>
  );
  if (!onClick) return <span className={className}>{body}</span>;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${label}. Binder settings`}
      className={cn(
        className,
        "cursor-pointer focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-canvas focus-visible:outline-none",
      )}
    >
      {body}
    </button>
  );
}

/**
 * The move tip, until the owner has held a card once: a quiet bar with
 * a close, not a sentence that sits under the page forever.
 */
function MoveTip({ onClose }: { onClose: () => void }) {
  return (
    <div className="flex items-center gap-2 rounded-[var(--radius-control)] border border-border bg-surface px-3 py-2">
      <Hand className="size-4 shrink-0 text-accent" aria-hidden="true" />
      <p className="flex-1 text-xs text-text-secondary">{MOVE_HINT}</p>
      <button
        type="button"
        onClick={onClose}
        aria-label="Hide tip"
        className="cursor-pointer rounded-full p-1 text-text-muted hover:text-text-primary focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
      >
        <XIcon className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}

/* The move tip's memory: this device's storage, with an in-memory
   fallback so a browser that refuses storage still hides it once
   closed. An event tells every open binder at once. */
const HINT_EVENT = "cardflare:binder-move-hint";
let hintClosedHere = false;

function readHintDone(): boolean {
  if (hintClosedHere) return true;
  try {
    return window.localStorage.getItem(MOVE_HINT_KEY) === "1";
  } catch {
    return false;
  }
}

function onHintChange(changed: () => void): () => void {
  window.addEventListener(HINT_EVENT, changed);
  window.addEventListener("storage", changed);
  return () => {
    window.removeEventListener(HINT_EVENT, changed);
    window.removeEventListener("storage", changed);
  };
}

function finishHint(): void {
  hintClosedHere = true;
  try {
    window.localStorage.setItem(MOVE_HINT_KEY, "1");
  } catch {
    /* Private mode: the in-memory flag carries this visit. */
  }
  window.dispatchEvent(new Event(HINT_EVENT));
}
