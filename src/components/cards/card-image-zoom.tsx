"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Layers,
  Loader2,
  PackageCheck,
  X,
} from "lucide-react";

import type {
  OfferExtra,
  OfferLine,
  OfferOutcome,
} from "@/components/flares/offer-review";
import { ZoomManageMenu } from "@/components/lists/remove-entry";
import { Button, buttonStyles } from "@/components/ui/button";
import { CardNoteField } from "@/components/flares/card-note-field";
import { setCardNoteAction, setCardSlabAction } from "@/lib/feed/post-actions";
import { Select } from "@/components/ui/controls";
import { SLAB_GRADERS, SLAB_GRADES, slabTag, type Slab } from "@/lib/flares/slab";
import { SubmitButton } from "@/components/ui/submit-button";
import { useOpened } from "@/components/ui/use-opened";
import { CardThumbnail } from "./card-thumbnail";
import { cardImageAlt, isRenderableImageUrl } from "@/lib/cards/images";
import { cn } from "@/lib/cn";
import { DROPPED_LINE, safeAction } from "@/lib/safe-action";
import { openCommentsOf } from "@/lib/feed/open-comments";
import { openDirectThreadAction } from "@/lib/local/actions";
import { listOf, offerFailureMessage, reviewLabel } from "@/lib/feed/offer-copy";
import {
  flareTerms,
  flareTermsNote,
  HAVE_IT_COPY,
  haveItSent,
} from "@/lib/local/offer-message";
import { offerItemsAction } from "@/lib/feed/post-actions";
import { setBinderCardQuantityAction } from "@/lib/binder/actions";
import { Stepper } from "@/components/ui/stepper";
import type { CardState } from "@/lib/feed/post-schema";
import { offerTradeAction, withdrawOfferAction } from "@/lib/matching/actions";
import { MAX_OFFER_MESSAGE, youHaveLabel, type MatchKind } from "@/lib/matching/schema";

/** A save whose request never came back: the saver says so and stays open. */
const DROPPED = { ok: false as const, message: DROPPED_LINE };

/*
 * The review is only seen once "Review" is pressed, and every card
 * tile on the site draws this file, so the review's own code is loaded
 * on that press and not with each page of cards. Nothing is drawn in
 * its place while it loads: a closed sheet looked like nothing too.
 */
const OfferReview = dynamic(() =>
  import("@/components/flares/offer-review").then((m) => m.OfferReview),
);

/**
 * A thumbnail you can open at a readable size.
 *
 * Tap or click, not hover. Hover does not exist on the phones this is built
 * for, and on a desktop a hover-opened panel over a scrolling list fires by
 * accident every time somebody's pointer crosses a row. Hover earns its keep
 * on the affordance instead — the cursor and the ring say "this opens".
 *
 * Built on the native `<dialog>`, which brings the focus trap, Escape, inert
 * background and `::backdrop` with it.
 *
 * Not used inside the card search: those thumbnails live inside the result
 * button, and a button inside a button is invalid.
 */

/**
 * One card as the large view draws it.
 *
 * Everything the panel says about a card, so a whole shelf can be handed
 * over in one array and the viewer can move along it.
 */
export interface ZoomCard {
  imageUrl: string | null;
  exactName: string;
  cardNumber: string;
  anyPrinting?: boolean;
  caption?: string | null;
  note?: string | null;
  lookingFor?: number | null;
  direction?: "want" | "showcase";
  stillNeeds?: number | null;
  terms?: string | null;
  pledges?: { name: string; quantity: number }[];
  youHave?: { kind: MatchKind; count: number } | null;
  /**
   * The offer this viewer can make on the card, or null when it is
   * their own, or a card on offer rather than a want.
   *
   * The founder, from a phone: the handshake under a tile "is a bit
   * small", and once the card is open at full size there should be
   * "a text field to message someone, offer, etc." So the zoom carries
   * the same form the stacked row has: where to find you, how many,
   * and the button.
   */
  offer?: ZoomOffer | null;
  /**
   * The offer on a Flare post in the Feed. The founder: "tap a specific
   * requested card" and offer it, with a note. Null on your own post
   * and on a card that already traded.
   */
  have?: ZoomHave | null;
  /**
   * The ask on a card in somebody's trade binder. The founder: "Any
   * card in a trade binder you should be able to do the same stack as
   * making an offer on their trade cards." So it is the Feed's toggle
   * and tray, in the binder's own words. Null on your own binder and
   * on one that is not up for trade.
   */
  ask?: ZoomAsk | null;
  /**
   * The card's Flare, when it is the viewer's own: the note under the
   * card can be added, changed or cleared from here ("Add a note" /
   * "Edit note"). Null on anybody else's card.
   */
  noteEdit?: { flareId: string } | null;
  /** A graded card: "PSA 10" under the picture (lib/flares/slab.ts). */
  slab?: Slab | null;
  /**
   * Your own card on offer: "Graded?" to set its grader and grade, or
   * clear it back to raw. Null on a want and on anybody else's card.
   */
  slabEdit?: { flareId: string } | null;
  /**
   * Your own binder's card (2026-12-04): the copies in its pocket,
   * raised or lowered here. The app's ZoomCard.copies is the same.
   */
  copies?: { binderId: string; entryId: string; quantity: number } | null;
  /**
   * Your own Flare on a room's board: Found it and Take down behind a ⋯
   * beside the close (2026-11-29), never under the tile.
   */
  manage?: { code: string; flareId: string } | null;
  /**
   * FOUND or OFFERED, so the open card says what its thumbnail said.
   * The founder: "when viewing a card in full view, it should still
   * show that the card was found, and with the green 'found' thing at
   * bottom." The app's viewer is the same.
   */
  state?: "open" | "offered" | "found";
}

/**
 * The binder's ask: a toggle that picks the card into the offer the
 * binder holds (see `OfferPicksContext`), or, for somebody signed out,
 * the way in. The words are the caller's, so this file says nothing a
 * binder has not said.
 */
export type ZoomAsk =
  | {
      mode: "pick";
      /** What the offer keys the card by: the pocket's entry id. */
      key: string;
      /** The toggle, unpicked and picked. */
      want: string;
      picked: string;
      /** The most cards one offer carries. */
      max: number;
      /** What the last send said, and the conversation it went to. */
      sent: { message: string; href: string } | null;
    }
  | { mode: "sign-in"; href: string; label: string };

export interface ZoomHave {
  postId: string;
  /** Who posted it: "View offer" opens your conversation with them. */
  posterId?: string | null;
  /** Their name: "Sent to Maya" once you said you have it (2026-12-03). */
  posterName?: string | null;
  /** What the poster will take (2026-12-03): cash named in the status line. */
  accepts?: { trade: boolean; cash: boolean };
  flareId: string;
  state: CardState;
  /** The viewer already raised a hand on it. */
  youOffered: boolean;
}

export interface ZoomOffer {
  code: string;
  flareId: string;
  /** The board is open before the event: "I'll bring it", not "I got it". */
  early: boolean;
  /** How many the Flare asks for; more than one asks how many you have. */
  quantity: number;
  /** The viewer's standing offer, when they already raised a hand. */
  own: { quantity: number; message: string | null } | null;
}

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
 *
 * This is the room's form ("I'll bring it" / "I got it"). The Feed
 * post's block under `ZoomHaveBlock` does not send and carries no
 * note: its note lives on the review.
 *
 * A form on a dialog that closes on any click: every press in here is
 * stopped at the bar's edge, and the dialog's arrow keys ignore the
 * field (see the keydown handler), so typing "left" does not turn the
 * page.
 */
function ZoomActionForm({
  action,
  fields = {},
  caption,
  note,
  children,
}: {
  /** A form action, for a bar whose page repaints behind it. */
  action: (formData: FormData) => void | Promise<void>;
  /** Hidden inputs the action needs. */
  fields?: Record<string, string>;
  /** The one line worth saying, or nothing. */
  caption?: string | null;
  /** The optional note, revealed on request. */
  note: { name: string; maxLength: number; placeholder: string; label: string };
  /** The button row. */
  children: ReactNode;
}) {
  const [noting, setNoting] = useState(false);
  const stop = (event: React.SyntheticEvent) => event.stopPropagation();

  return (
    <form action={action} onClick={stop} className="flex flex-col gap-2">
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {caption && <p className="text-center text-xs text-text-muted">{caption}</p>}
      {noting && (
        <input
          type="text"
          name={note.name}
          maxLength={note.maxLength}
          placeholder={note.placeholder}
          aria-label={note.label}
          autoFocus
          className="w-full rounded-[var(--radius-control)] border border-border bg-canvas px-3 py-2 text-sm text-text-primary placeholder:text-text-muted hover:border-border-strong focus:border-accent focus:outline-none"
        />
      )}
      {children}
      {!noting && (
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
          <ZoomLink onClick={() => setNoting(true)}>Add a note</ZoomLink>
        </div>
      )}
    </form>
  );
}

/** A small link under a bar's button: "Add a note". */
function ZoomLink({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-[var(--radius-control)] px-2 py-1 text-xs font-medium text-text-secondary hover:text-text-primary focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
    >
      {children}
    </button>
  );
}

/** What the bar says once the hand is up: a tinted line, no box. */
function ZoomSaid({ children }: { children: ReactNode }) {
  return (
    <div
      onClick={(event) => event.stopPropagation()}
      className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 px-1 py-1 text-center text-sm text-text-secondary"
    >
      {children}
    </div>
  );
}

/** The offer on a room's Flare, at the foot of the zoom. */
function ZoomOfferBlock({ offer }: { offer: ZoomOffer }) {
  if (offer.own) {
    return (
      <ZoomSaid>
        <p className="min-w-0 flex-1 basis-40">
          <span className="font-medium text-accent">
            {offer.early ? "You've got them." : "Sent."}
          </span>{" "}
          {offer.own.quantity > 1 && `You said ${offer.own.quantity} copies. `}
          {offer.own.message
            ? `They were told: \u201c${offer.own.message}\u201d`
            : "They can see your name, so keep an eye out."}
        </p>
        <form action={withdrawOfferAction} className="shrink-0">
          <input type="hidden" name="code" value={offer.code} />
          <input type="hidden" name="flareId" value={offer.flareId} />
          <SubmitButton
            label="Withdraw"
            pendingLabel="Withdrawing…"
            variant="ghost"
            size="sm"
          />
        </form>
      </ZoomSaid>
    );
  }

  return (
    <ZoomActionForm
      action={offerTradeAction}
      fields={{ code: offer.code, flareId: offer.flareId }}
      note={{
        name: "message",
        maxLength: MAX_OFFER_MESSAGE,
        placeholder: "Where to find you?",
        label: "Where can they find you?",
      }}
    >
      <div className="flex items-center gap-2">
        {offer.quantity > 1 && (
          <label className="flex shrink-0 items-center gap-1.5 text-sm text-text-secondary">
            How many
            <input
              type="number"
              name="quantity"
              min={1}
              max={offer.quantity}
              defaultValue={1}
              inputMode="numeric"
              aria-label="How many can you bring?"
              className="h-11 w-14 rounded-[var(--radius-control)] border border-border bg-canvas px-2 text-sm text-text-primary focus:border-accent focus:outline-none"
            />
          </label>
        )}
        <SubmitButton
          label={offer.early ? "I'll bring it" : "I got it"}
          pendingLabel="Offering…"
          className="flex-1"
        />
      </div>
    </ZoomActionForm>
  );
}

/**
 * What one send did, remembered against every card it covered, so the
 * block can say so on whichever of them the viewer swipes back to.
 */
interface ZoomSend {
  /** Cards the server took. */
  count: number;
  /** Cards it could not take, by name. */
  notTaken: string[];
}

/**
 * One card an offer can be built from: what the review lists, and the
 * cap its stepper stops at.
 */
export interface OfferableCard {
  /** The key the send uses: the Flare's id, or a binder pocket's entry id. */
  flareId: string;
  name: string;
  imageUrl: string | null;
  printingLabel: string | null;
  /** The most the line allows: the card's remaining, or its quantity. */
  max: number;
}

/**
 * THE VIEWER BUILDS AN OFFER; IT DOES NOT SEND ONE.
 *
 * The founder: "The current screen... makes it feel like pressing
 * 'Offer this card' is immediately submitting an offer. In CardFlare,
 * this action actually means 'I own this card and want to include it
 * in my offer.'" So "I have this card" is a low-commitment toggle, the
 * commitment is the review's "Send offer", and nothing under the
 * picture spins or posts.
 *
 * THE PICKS LIVE ON THE POST, NOT IN THE VIEWER. The audit of
 * 2026-10-02: "Closing the viewer silently drops every picked card.
 * Picked 3 cards, closed with X, reopened. All three were gone." The
 * founder's call: keep the picks for the page's life, no warning
 * dialog, and say under the post how many are in the offer. So the
 * state is this hook, and a Feed post runs it once and hands it down
 * through `OfferPicksContext` to every tile's viewer, which reads and
 * writes the same picks whichever card it was opened from and however
 * many times it is closed. Nothing is stored: a reload starts clean.
 * The picks are quantities, keyed by Flare: the viewer adds one copy,
 * and the review is where the number is raised.
 *
 * A viewer with no post around it (a compact card, a rail on a board)
 * runs the hook itself and keeps its picks for as long as it is
 * mounted, which is the same rule at the smaller scope.
 */
export interface OfferBuild {
  /** Cards added to the offer, by Flare, and how many copies of each. */
  picks: Readonly<Record<string, number>>;
  /** How many cards are in the offer. */
  count: number;
  /** What has gone this session, by the Flare it covered. */
  sends: Readonly<Record<string, ZoomSend>>;
  /** Add this card to the offer with one copy, or take it back out. */
  toggle: (flareId: string) => void;
  /** Raise or lower a line, clamped to what it allows. */
  setQuantity: (flareId: string, value: number) => void;
  /** Take a line out. */
  remove: (flareId: string) => void;
  /** Empty the offer: a send landed. */
  clear: () => void;
  reviewOpen: boolean;
  /** Open the review, where the note is written and the offer goes. */
  openReview: () => void;
  closeReview: () => void;
  /** What the review lists: the picks, named and pictured. */
  lines: OfferLine[];
  /** One send, one notice, however many lines: the review's "Send offer". */
  submit: (message: string, give?: OfferExtra[]) => Promise<OfferOutcome>;
}

/**
 * Where an offer goes when it is not a Feed post's: a trade binder's
 * offer sends its lines as one message. Given one, the hook hands the
 * lines over and leaves the outcome to it.
 */
export type OfferSend = (
  lines: OfferLine[],
  message: string,
  /** Cards of yours from the review's "+" (2026-12-03), on the same offer. */
  give?: OfferExtra[],
) => Promise<OfferOutcome>;

/** The post's offer, when a viewer is drawn inside one. */
export const OfferPicksContext = createContext<OfferBuild | null>(null);

export function useOfferBuild(
  postId: string | null,
  cards: OfferableCard[],
  send?: OfferSend,
): OfferBuild {
  const [picks, setPicks] = useState<Readonly<Record<string, number>>>({});
  const [sends, setSends] = useState<Readonly<Record<string, ZoomSend>>>({});
  const [reviewOpen, setReviewOpen] = useState(false);
  const router = useRouter();

  /*
   * The post's cards read OFFERED on the next paint. Refreshed from an
   * effect once a send has landed in state, which is after the review's
   * transition has settled, so its "Sending…" follows the server's
   * answer and not the page rebuild: the founder's tap took five
   * seconds, and the server answers at once. An empty record refreshes
   * nothing.
   */
  useEffect(() => {
    if (Object.keys(sends).length === 0) return;
    router.refresh();
  }, [sends, router]);

  const capFor = (flareId: string) =>
    Math.max(1, cards.find((card) => card.flareId === flareId)?.max ?? 1);

  /** The server refuses by Flare id; the viewer reads names. */
  const nameOf = (flareId: string) =>
    cards.find((card) => card.flareId === flareId)?.name ?? flareId;

  const lines: OfferLine[] = cards.flatMap((card) => {
    const quantity = picks[card.flareId];
    return quantity
      ? [
          {
            key: card.flareId,
            name: card.name,
            imageUrl: card.imageUrl,
            printingLabel: card.printingLabel,
            quantity,
            max: Math.max(1, card.max),
          },
        ]
      : [];
  });

  const remove = (flareId: string) =>
    setPicks((current) => {
      if (!(flareId in current)) return current;
      const next = { ...current };
      delete next[flareId];
      return next;
    });

  const submit = async (
    message: string,
    give: OfferExtra[] = [],
  ): Promise<OfferOutcome> => {
    /* A binder's offer: its own send, its own outcome. */
    if (send) return send(lines, message, give);
    if (!postId) {
      return { ok: false, message: offerFailureMessage("unknown"), refused: [] };
    }
    const flareIds = lines.map((line) => line.key);
    const result = await safeAction(
      () =>
        offerItemsAction(
          postId,
          lines.map((line) => ({ flareId: line.key, quantity: line.quantity })),
          message,
          give,
        ),
      { ok: false as const, message: DROPPED_LINE, refused: [] },
    );
    if (!result.ok) return result;
    const refused = new Set(result.refused);
    const taken = flareIds.filter((flareId) => !refused.has(flareId));
    const record: ZoomSend = {
      count: result.offered,
      notTaken: result.refused.map(nameOf),
    };
    /* Remembered against every card it covered, so the strip says so
       on whichever of them the viewer swipes back to. */
    setSends((current) => {
      const next = { ...current };
      for (const flareId of taken) next[flareId] = record;
      return next;
    });
    /*
     * OFFERED AT ONCE. The founder: "when an offer is made, immediately
     * visually show that I've made an offer on it without having to
     * refresh the feed." The post's carousel and its full list are
     * other components on the same page, so the send tells the window
     * which cards the server took, and they mark those cards before
     * the refresh above brings the real thing.
     */
    window.dispatchEvent(
      new CustomEvent("cardflare:offered", {
        detail: { postId, flareIds: taken },
      }),
    );
    return result;
  };

  const closeReview = useCallback(() => setReviewOpen(false), []);

  return {
    picks,
    count: Object.keys(picks).length,
    sends,
    toggle: (flareId) =>
      setPicks((current) => {
        if (flareId in current) {
          const next = { ...current };
          delete next[flareId];
          return next;
        }
        return { ...current, [flareId]: 1 };
      }),
    setQuantity: (flareId, value) =>
      setPicks((current) => ({
        ...current,
        [flareId]: Math.max(1, Math.min(capFor(flareId), Math.round(value))),
      })),
    remove,
    clear: () => setPicks({}),
    reviewOpen,
    openReview: () => setReviewOpen(true),
    closeReview,
    lines,
    submit,
  };
}

/**
 * The offer on a Feed post, at the foot of the zoom: the one toggle
 * and the tray. Nothing else. The founder, on the two lines that used
 * to explain the toggle: "It doesn't need to be explained"; and on
 * the link along the shelf: "It doesn't do anything." The one
 * sentence that survives is a fact about the card, that somebody else
 * already offered, and an offer is never gated on it: "ppl should
 * still be able to make offers or say they have something even if
 * someone already did."
 */
function ZoomHaveBlock({
  have,
  offers,
  onViewOffer,
}: {
  have: ZoomHave;
  offers: OfferBuild;
  /** Closes the card and opens the post's comments: "View offer". */
  onViewOffer: () => void;
}) {
  const sent = offers.sends[have.flareId];

  /* The strip: what is already true of this card, if anything. */
  const said =
    have.state === "found" ? (
      <ZoomSaid>
        <p>
          <span className="font-medium text-accent">Found.</span> This one already
          traded.
        </p>
      </ZoomSaid>
    ) : sent ? (
      <ZoomSaid>
        <p>
          <span className="font-medium text-accent">
            {have.posterName ? `${haveItSent(have.posterName)}.` : "Sent."}
          </span>{" "}
          It’s in your messages with them.
          {sent.notTaken.length > 0 && ` Not taken: ${listOf(sent.notTaken)}.`}
        </p>
      </ZoomSaid>
    ) : have.youOffered ? (
      <ZoomSaid>
        <p>
          <span className="font-medium text-accent">
            {have.posterName
              ? `${haveItSent(have.posterName)}.`
              : `${HAVE_IT_COPY.sentTag}.`}
          </span>{" "}
          It’s in your messages with them.
        </p>
      </ZoomSaid>
    ) : null;

  const added = Boolean(offers.picks[have.flareId]);
  const count = offers.count;

  return (
    <div onClick={(event) => event.stopPropagation()} className="flex flex-col gap-2">
      {said ?? (
        <>
          {have.state === "offered" && (
            <p className="text-center text-xs leading-5 text-text-muted">
              Somebody else has it too. You can still say so.
            </p>
          )}
          <Button
            type="button"
            variant={added ? "secondary" : "primary"}
            aria-pressed={added}
            onClick={() => offers.toggle(have.flareId)}
            className="w-full"
          >
            {added && <Check className="size-4 text-accent" aria-hidden="true" />}
            {added ? HAVE_IT_COPY.added : HAVE_IT_COPY.button}
          </Button>
        </>
      )}
      {/*
       * THE NEXT STEP STANDS OUT, AND ITS ROOM IS KEPT. The audit:
       * "'Added to your offer' and 'Review offer' are both dark grey,
       * so the next step doesn't stand out. The panel also jumps about
       * 25px when the review button appears." So the tray wears the
       * accent the moment a card is in the offer, "Added to your
       * offer" stays secondary, and before anything is picked a blank
       * of the same height holds the tray's place, so nothing below
       * the picture moves when it arrives.
       */}
      {count > 0 ? (
        <Button
          type="button"
          variant="primary"
          onClick={offers.openReview}
          className="w-full"
        >
          {reviewLabel(count)}
        </Button>
      ) : sent || have.youOffered ? (
        /* Offered: the way to the thread the offer went to. The founder
           (2026-11-27): "review offer should be changed once it's
           offered." The app's zoom is the same (mobile/src/ui.tsx). */
        <Button
          type="button"
          variant="primary"
          onClick={onViewOffer}
          className="w-full"
        >
          {HAVE_IT_COPY.viewChat}
        </Button>
      ) : (
        <span aria-hidden="true" className="block h-11" />
      )}
    </div>
  );
}

/**
 * The ask on a card in a trade binder, at the foot of the zoom: the
 * Feed's toggle and tray, drawn the same, in the binder's words. A
 * send's outcome sits above them, with the way into the chat. Somebody
 * signed out gets the way in instead of the toggle.
 */
function ZoomAskBlock({ ask, offers }: { ask: ZoomAsk; offers: OfferBuild }) {
  if (ask.mode === "sign-in") {
    return (
      <div onClick={(event) => event.stopPropagation()} className="flex flex-col gap-2">
        <Link href={ask.href} className={cn(buttonStyles("primary", "md"), "w-full")}>
          {ask.label}
        </Link>
      </div>
    );
  }

  const added = Boolean(offers.picks[ask.key]);
  const count = offers.count;
  const full = !added && count >= ask.max;

  return (
    <div onClick={(event) => event.stopPropagation()} className="flex flex-col gap-2">
      {ask.sent && count === 0 && (
        <ZoomSaid>
          <p className="min-w-0 flex-1 basis-40">
            <span className="font-medium text-accent">{ask.sent.message}</span>
          </p>
          <Link
            href={ask.sent.href}
            className="shrink-0 font-semibold text-accent hover:underline focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
          >
            Open the chat
          </Link>
        </ZoomSaid>
      )}
      <Button
        type="button"
        variant={added ? "secondary" : "primary"}
        aria-pressed={added}
        disabled={full}
        onClick={() => offers.toggle(ask.key)}
        className="w-full"
      >
        {added && <Check className="size-4 text-accent" aria-hidden="true" />}
        {added ? ask.picked : ask.want}
      </Button>
      {full && (
        <p className="text-center text-xs leading-5 text-text-muted">
          One offer carries up to {ask.max} cards.
        </p>
      )}
      {/* The tray, as the Feed's: the accent once anything is picked,
          and its room kept before then so nothing below moves. */}
      {count > 0 ? (
        <Button
          type="button"
          variant="primary"
          onClick={offers.openReview}
          className="w-full"
        >
          {reviewLabel(count)}
        </Button>
      ) : (
        <span aria-hidden="true" className="block h-11" />
      )}
    </div>
  );
}

/** Long enough to read as a movement, short enough not to be in the way. */
const OPEN_MS = 220;

/*
 * The close is the open, reversed. It used to run in 140ms, and with an
 * ease-out that front-loads most of the movement it was over before the
 * eye caught it — the founder reported the card as having no closing
 * animation at all, and tracing the panel's transform showed one that
 * was technically running and practically invisible. Same duration now,
 * and the easing is the literal mirror of the opening curve: reversing
 * cubic-bezier(x1,y1,x2,y2) gives cubic-bezier(1-x2,1-y2,1-x1,1-y1), so
 * the card leaves slowly and lands fast, exactly as it arrived.
 */
const CLOSE_MS = OPEN_MS;
const EASE = "cubic-bezier(0.2, 0, 0, 1)";
const EASE_REVERSE = "cubic-bezier(1, 0, 0.8, 1)";

/** How long a pointer must rest on a thumbnail before it counts as intent. */
const DWELL_MS = 120;

/** Matches the thumbnail's own `sizes`, so it reuses that exact cached image. */
const THUMB_SIZES = "56px";

/*
 * Transparent ↔ the same dimmer the stylesheet's `backdrop:` classes
 * declare, blur included — animating only the colour would leave a
 * bare 2px blur on screen for a frame at the end of the close.
 */
const BACKDROP_CLEAR: Keyframe = {
  backgroundColor: "rgb(0 0 0 / 0)",
  backdropFilter: "blur(0px)",
};
/* The page behind blurred, not just dimmed: the founder, "instead of
   this ugly box popping up, the entire background would just blur and
   the cards would show up". The app's zoom is the same. */
const BACKDROP_DIM: Keyframe = {
  backgroundColor: "rgb(0 0 0 / 0.5)",
  backdropFilter: "blur(14px)",
};

export function CardImageZoom({
  imageUrl: ownImageUrl,
  exactName: ownExactName,
  cardNumber: ownCardNumber,
  enabled,
  anyPrinting: ownAnyPrinting = false,
  caption: ownCaption,
  note: ownNote = null,
  lookingFor: ownLookingFor = null,
  direction: ownDirection = "want",
  stillNeeds: ownStillNeeds = null,
  terms: ownTerms = null,
  pledges: ownPledges = [],
  youHave: ownYouHave = null,
  offer: ownOffer = null,
  have: ownHave = null,
  ask: ownAsk = null,
  siblings,
  position = 0,
  thumbClassName,
  thumbSizes,
  thumb,
}: {
  imageUrl: string | null;
  exactName: string;
  cardNumber: string;
  enabled: boolean;
  anyPrinting?: boolean;
  /** The printing, so the large view says which version is being shown. */
  caption?: string | null;
  /** The Flare's note, shown in the large view under the number. */
  note?: string | null;
  /** How many the Flare is for, said in words in the large view. */
  lookingFor?: number | null;
  /**
   * Which way the Flare points, because the same number means opposite
   * things. A player reported opening a card from the "Letting go"
   * section and being told the owner was looking for it.
   */
  direction?: "want" | "showcase";
  /** Copies still unpledged, when hands are already up. */
  stillNeeds?: number | null;
  /**
   * Trade, cash or either, when it is not the assumed plain trade.
   *
   * The carousel tile has a fixed anatomy and no room for it, so the
   * large view is where somebody deciding whether to walk over finds
   * out that they should bring money.
   */
  terms?: string | null;
  /**
   * Who has raised a hand, by name. The tile draws coverage as a count;
   * this is where "checked off by whom?" gets answered — the founder's
   * ask: tap the card, see "Kaito is bringing 3".
   */
  pledges?: { name: string; quantity: number }[];
  /**
   * What the viewer's own binder says about this card, or null.
   *
   * On tap and only on tap — the founder's shape. The board already marks
   * a card you are holding with a green ring, which reads across a table
   * in a way a sentence never will; the sentence is what the tap is FOR.
   * Saying it on every tile as well would be the same fact twice, in the
   * form that costs the most room.
   */
  youHave?: { kind: MatchKind; count: number } | null;
  /** The offer form, for another player's want. See `ZoomCard.offer`. */
  offer?: ZoomOffer | null;
  /** The offer on a Feed post. See `ZoomCard.have`. */
  have?: ZoomHave | null;
  /** The ask on a trade binder's card. See `ZoomCard.ask`. */
  ask?: ZoomAsk | null;
  /** Sizes the thumbnail; the carousel view renders cards art-first. */
  thumbClassName?: string;
  /** The thumbnail's drawn width for the image optimiser, when it is not the 56px default. */
  thumbSizes?: string;
  /**
   * A ready-made thumbnail to open from, replacing the default
   * CardThumbnail. The showcase renders its cards through CosmeticCard
   * so they wear what the player bought, and the founder's ask was that
   * tapping one opens the same viewer with the same animation as
   * everywhere else — one zoom, whatever the card is dressed in.
   */
  thumb?: ReactNode;
  /**
   * The other cards on the shelf this one was opened from, so the viewer
   * can move along it without closing.
   *
   * The founder: "once you click on someone's showcase, or cards they're
   * looking for, you can swipe between them without having to click out to
   * see the next card." A rail is a set, and the viewer treated every card
   * in it as an island - five taps and five dismissals to read five cards
   * somebody is hunting.
   *
   * Passed whole rather than as references, because the panel draws the
   * card: name, number, the ask, who has pledged, what your own binder
   * says. Every tile on a shelf passes the same array and its own index,
   * so whichever one is tapped opens on itself.
   */
  siblings?: ZoomCard[];
  /** Where in `siblings` this thumbnail sits. */
  position?: number;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  /**
   * Whether the full-size image has been asked for yet.
   *
   * Not on page load. A board of thirty rows would pull thirty full-size cards
   * over store wifi to serve the one somebody eventually taps — a hundredfold
   * increase in bytes for the common case, browsing, to save a wait in the
   * rare one. Instead it starts loading on the first sign of intent: a pointer
   * arriving, a finger landing, or keyboard focus. Touch-to-click is a couple
   * of hundred milliseconds, which is a real head start.
   */
  /*
   * Which card of the shelf is on screen.
   *
   * A shelf of one is no shelf: a single card carries no arrows and no
   * counter, so an ordinary tile is exactly what it was.
   */
  const shelf = siblings && siblings.length > 1 ? siblings : null;
  const [at, setAt] = useState(position);
  const shown = shelf ? (shelf[at] ?? shelf[0]) : null;
  /* The status line keeps its place on every card if any card has one. */
  const statusOnShelf = Boolean(
    shelf?.some((card) => card.lookingFor != null || card.youHave),
  );

  /*
   * Everything below reads these, not the props, so the panel draws
   * whichever card the shelf is on. The thumbnail reads them too and is
   * behind a modal backdrop the whole time they differ - `at` returns to
   * this tile's own position when the viewer closes.
   */
  const imageUrl = shown ? shown.imageUrl : ownImageUrl;
  const exactName = shown ? shown.exactName : ownExactName;
  const cardNumber = shown ? shown.cardNumber : ownCardNumber;
  const anyPrinting = shown ? (shown.anyPrinting ?? false) : ownAnyPrinting;
  const caption = shown ? shown.caption : ownCaption;
  const note = shown ? (shown.note ?? null) : ownNote;
  const lookingFor = shown ? (shown.lookingFor ?? null) : ownLookingFor;
  const direction = shown ? (shown.direction ?? "want") : ownDirection;
  const stillNeeds = shown ? (shown.stillNeeds ?? null) : ownStillNeeds;
  const terms = shown ? (shown.terms ?? null) : ownTerms;
  const pledges = shown ? (shown.pledges ?? []) : ownPledges;
  const youHave = shown ? (shown.youHave ?? null) : ownYouHave;
  const offer = shown ? (shown.offer ?? null) : ownOffer;
  const have = shown ? (shown.have ?? null) : ownHave;
  const ask = shown ? (shown.ask ?? null) : ownAsk;
  const noteEdit = shown ? (shown.noteEdit ?? null) : null;
  const slab = shown ? (shown.slab ?? null) : null;
  const slabEdit = shown ? (shown.slabEdit ?? null) : null;
  const copies = shown ? (shown.copies ?? null) : null;
  const manage = shown ? (shown.manage ?? null) : null;
  const cardState = shown ? (shown.state ?? "open") : "open";
  /* Found: black and white, the thumbnail's own rule. Offered, opened:
     the card whole and bright, with no band over its name and type line
     (the founder, 2026-11-27: "see how there's overlap? fix that"); the
     words under it say it was offered. */
  const stateArt = cardState === "found" ? "opacity-60 grayscale" : "";

  const [warm, setWarm] = useState(false);
  const [sharp, setSharp] = useState(false);

  /** The shelf, or the one card this tile is, for everything the offer reads. */
  const cards: ZoomCard[] = shelf ?? [
    {
      imageUrl: ownImageUrl,
      exactName: ownExactName,
      cardNumber: ownCardNumber,
      caption: ownCaption,
      lookingFor: ownLookingFor,
      stillNeeds: ownStillNeeds,
      have: ownHave,
    },
  ];
  const feedPostId = cards.find((card) => card.have)?.have?.postId ?? null;

  /*
   * The offer on a Feed post: the post's, when there is one around this
   * viewer, so the picks outlive the dialog and every tile's viewer
   * reads the same ones; otherwise this viewer's own. The hook is
   * always run, so the fallback is inert rather than conditional.
   */
  const shared = useContext(OfferPicksContext);
  const offerable: OfferableCard[] = shared
    ? []
    : cards.flatMap((card) =>
        card.have
          ? [
              {
                flareId: card.have.flareId,
                name: card.exactName,
                imageUrl: card.imageUrl,
                printingLabel: card.caption ?? null,
                max: card.stillNeeds ?? card.lookingFor ?? 1,
              },
            ]
          : [],
      );
  const local = useOfferBuild(shared ? null : feedPostId, offerable);
  const offers = shared ?? local;
  /* The review is drawn from its first opening on: see the top. */
  const reviewOpened = useOpened(local.reviewOpen);

  /*
   * A swipe ends in a click, and a click anywhere on this dialog closes
   * it. Without this every swipe would dismiss the card it just moved to.
   */
  const swiped = useRef(false);
  const touchFrom = useRef<number | null>(null);

  /** The art the panel can actually draw, or null for a card with none. */
  const large = isRenderableImageUrl(imageUrl) ? imageUrl : null;

  /**
   * A pointer has to settle before it counts as intent.
   *
   * Without this, sweeping a mouse down a board of thirty rows warms thirty
   * full-size images — reintroducing the exact cost the lazy approach exists
   * to avoid, just triggered by a mouse instead of by page load. Dwelling is
   * the difference between passing over a row and considering it. Touch and
   * keyboard focus are unambiguous and warm immediately.
   */
  const dwell = useRef<ReturnType<typeof setTimeout> | null>(null);

  /**
   * The animation currently applied to the panel, so it can be called off.
   *
   * The close animation has to be `fill: "forwards"` or the panel would snap
   * back to full size for a frame before the dialog actually closes. Forwards
   * means it keeps applying after it ends — so on reopening, the panel played
   * the open animation, looked right for its 220ms, and then collapsed to
   * `scale(0.16) opacity(0)` the moment the open animation stopped applying
   * and the stale close animation took back over.
   *
   * It also poisoned the measurement: `getBoundingClientRect` reports the
   * transformed box, so the second open measured a panel that was already
   * scaled to nothing and animated from nonsense.
   */
  const running = useRef<Animation | null>(null);

  /**
   * The backdrop's animation, tracked for the same call-it-off reasons.
   *
   * The panel always animated; the backdrop never did. `showModal()` slams
   * the dimmer on at full strength and `close()` rips it away in one frame,
   * and that one-frame jump back to a bright page is the flash the founder
   * felt on the phone — the panel's own 140ms shrink was already over by
   * then. So the dimmer now fades with the panel, both ways, driven on the
   * `::backdrop` pseudo-element. Close keeps `fill: "forwards"` so the
   * dialog is dismissed from an already-transparent backdrop.
   */
  const backdropRunning = useRef<Animation | null>(null);

  /**
   * Fades the backdrop, tolerating browsers that cannot.
   *
   * Animating a pseudo-element needs the `pseudoElement` option, which older
   * WebKit throws on — there, the backdrop pops exactly as it always did,
   * which is a fallback, not a regression.
   */
  const fadeBackdrop = useCallback(
    (
      element: HTMLDialogElement,
      frames: [Keyframe, Keyframe],
      options: KeyframeAnimationOptions,
    ) => {
      try {
        backdropRunning.current = element.animate(frames, {
          ...options,
          pseudoElement: "::backdrop",
        });
      } catch {
        backdropRunning.current = null;
      }
    },
    [],
  );

  /**
   * Whether the dialog is currently up.
   *
   * Closing a `<dialog>` hands focus back to the button that opened it, which
   * fires the same `focus` that counts as intent — so the image was re-warmed
   * the instant it was dropped and every card ever opened stayed decoded in
   * memory. The refocus happens inside `close()`, before the `close` event, so
   * checking this flag rejects it without depending on the ordering of two
   * state updates from two different event dispatches.
   */
  const isOpen = useRef(false);

  /** Called before measuring, so the panel is measured untransformed. */
  const stopAnimation = useCallback(() => {
    running.current?.cancel();
    running.current = null;
    backdropRunning.current?.cancel();
    backdropRunning.current = null;
  }, []);

  const cancelDwell = useCallback(() => {
    if (dwell.current) clearTimeout(dwell.current);
    dwell.current = null;
  }, []);

  useEffect(() => cancelDwell, [cancelDwell]);

  /**
   * Drops the full-size image once the dialog is closed, however it closed.
   *
   * Otherwise every card opened stays decoded in memory for the life of the
   * page, which on a phone is how a tab gets killed. Re-warming costs nothing:
   * the browser still has the bytes, so it is a cache hit.
   *
   * A native listener rather than React's `onClose`, because `close` does not
   * bubble and so never reaches React's delegated handler. Measured: the
   * element fired `close` while the large image stayed mounted.
   */
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;

    const onClose = () => {
      isOpen.current = false;
      running.current?.cancel();
      running.current = null;
      backdropRunning.current?.cancel();
      backdropRunning.current = null;
      setWarm(false);
      setSharp(false);
      setAt(position);
      /* The picks are the post's and stay: see `useOfferBuild`. */
    };

    element.addEventListener("close", onClose);
    return () => element.removeEventListener("close", onClose);
  }, [position]);

  /*
   * Wraps, deliberately. A shelf is a loop of five or six cards, not a
   * document with a first page and a last one, and running off the end
   * into a dead arrow is a worse answer than coming back round.
   */
  const go = useCallback(
    (delta: number) => {
      if (!shelf) return;
      setSharp(false);
      setAt((current) => (current + delta + shelf.length) % shelf.length);
    },
    [shelf],
  );

  const reducedMotion = useCallback(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    [],
  );

  /**
   * Grows the panel out of the thumbnail that was tapped.
   *
   * Measured rather than approximated with a transform-origin: the thumbnail
   * can be anywhere down a long list, and a panel that springs from the middle
   * of the screen does not connect to the thing that was pressed.
   */
  const open = useCallback(() => {
    const element = dialog.current;
    const box = panel.current;
    const from = opener.current?.getBoundingClientRect();

    if (!element) return;

    stopAnimation();
    cancelDwell();
    isOpen.current = true;
    setWarm(true);
    element.showModal();

    if (!box || !from || reducedMotion()) return;

    fadeBackdrop(element, [BACKDROP_CLEAR, BACKDROP_DIM], {
      duration: OPEN_MS,
      easing: EASE,
    });

    const to = box.getBoundingClientRect();
    const dx = from.left + from.width / 2 - (to.left + to.width / 2);
    const dy = from.top + from.height / 2 - (to.top + to.height / 2);
    const scale = to.width > 0 ? from.width / to.width : 0.2;

    running.current = box.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0 },
        { transform: "translate(0, 0) scale(1)", opacity: 1 },
      ],
      { duration: OPEN_MS, easing: EASE },
    );
  }, [cancelDwell, fadeBackdrop, reducedMotion, stopAnimation]);

  /** Shrinks back towards the thumbnail, then actually closes. */
  const close = useCallback(() => {
    const element = dialog.current;
    const box = panel.current;
    const to = opener.current?.getBoundingClientRect();

    if (!element) return;

    stopAnimation();

    if (!box || !to || reducedMotion()) {
      element.close();
      return;
    }

    const from = box.getBoundingClientRect();
    const dx = to.left + to.width / 2 - (from.left + from.width / 2);
    const dy = to.top + to.height / 2 - (from.top + from.height / 2);
    const scale = from.width > 0 ? to.width / from.width : 0.2;

    fadeBackdrop(element, [BACKDROP_DIM, BACKDROP_CLEAR], {
      duration: CLOSE_MS,
      easing: EASE_REVERSE,
      fill: "forwards",
    });

    const animation = box.animate(
      [
        { transform: "translate(0, 0) scale(1)", opacity: 1 },
        { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0 },
      ],
      { duration: CLOSE_MS, easing: EASE_REVERSE, fill: "forwards" },
    );

    running.current = animation;

    animation.finished
      .then(() => {
        // Only if nothing has taken over since — a cancel means somebody
        // reopened, and closing the dialog they just opened is the bug.
        if (running.current === animation) element.close();
      })
      .catch(() => {});
  }, [fadeBackdrop, reducedMotion, stopAnimation]);

  const thumbnail = thumb ?? (
    <CardThumbnail
      imageUrl={imageUrl}
      exactName={exactName}
      cardNumber={cardNumber}
      enabled={enabled}
      anyPrinting={anyPrinting}
      className={thumbClassName}
      sizes={thumbSizes}
    />
  );

  /*
   * Nothing to open, so nothing to press. Rendering a button over the
   * placeholder would promise a bigger picture that does not exist.
   * Unless there is an offer to make: with no control under the tile,
   * the sheet is the one way to say you have the card, so a card with
   * no art still opens to it.
   */
  if ((!enabled || !isRenderableImageUrl(ownImageUrl)) && !ownOffer && !ownAsk) {
    return thumbnail;
  }

  const intent = () => {
    if (isOpen.current) return;
    cancelDwell();
    setWarm(true);
  };

  /**
   * Intent withdrawn: the pointer moved on, or focus did.
   *
   * Cancelling the pending timer is not enough on its own. A pointer that
   * dwells, warms, opens and closes is still resting on the thumbnail
   * afterwards, so nothing ever drops that image again — measured as three
   * dialogs each holding a full-size card after opening and closing three
   * rows. Leaving has to cool an already-warm image too, not just call off
   * one that had not started.
   */
  const cool = () => {
    cancelDwell();
    if (!isOpen.current) setWarm(false);
  };

  return (
    <>
      <button
        ref={opener}
        type="button"
        onClick={open}
        onPointerEnter={(event) => {
          // Touch fires pointerenter too, and `onTouchStart` already covers it.
          if (event.pointerType === "touch" || isOpen.current) return;
          cancelDwell();
          dwell.current = setTimeout(() => setWarm(true), DWELL_MS);
        }}
        onPointerLeave={cool}
        onTouchStart={intent}
        onFocus={intent}
        onBlur={cool}
        aria-label={`View ${exactName} larger`}
        /* 6px, the radius the thumbnail inside actually clips to. Any
           other number here puts the hover and focus rings on a
           different curve from the picture they are ringing. */
        className={`shrink-0 cursor-zoom-in rounded-[6px] transition-transform duration-[var(--duration-base)] hover:ring-2 hover:ring-accent/60 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none active:scale-95 ${thumbClassName ? "w-full" : ""}`}
      >
        {thumbnail}
      </button>

      <dialog
        ref={dialog}
        aria-label={cardImageAlt(exactName, cardNumber)}
        /* Escape fires `cancel`, which would close without the animation. */
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
        /*
         * ANY click closes — on the backdrop, on the card, on the text.
         * It used to require a click outside the panel, and the founder's
         * correction is right about how this actually gets used: the
         * card is most of the screen, a tap lands where the eye is, and
         * hunting for the margin around a photo is fiddly at a counter.
         * There is nothing interactive inside the panel to protect (the
         * X button just runs the same close), so the whole surface can
         * be the dismissal. The app's zoom already worked this way.
         */
        onClick={() => {
          /* Except the click a swipe leaves behind, and the arrows,
             which stop it themselves. */
          if (swiped.current) {
            swiped.current = false;
            return;
          }
          close();
        }}
        onKeyDown={(event) => {
          if (!shelf) return;
          /* A cursor moving inside the offer's field is not a page turn. */
          if (
            event.target instanceof HTMLInputElement ||
            event.target instanceof HTMLTextAreaElement
          ) {
            return;
          }
          /* Stopped here: the dialog is a DOM descendant of the Feed's
             carousel, whose arrows would otherwise page it too. */
          if (event.key === "ArrowRight") {
            event.preventDefault();
            event.stopPropagation();
            go(1);
          }
          if (event.key === "ArrowLeft") {
            event.preventDefault();
            event.stopPropagation();
            go(-1);
          }
        }}
        onTouchStart={(event) => {
          touchFrom.current = event.touches[0]?.clientX ?? null;
          /* A new finger is new intent. The founder, swiping then
             tapping: "i want to close out of it immediately, but i
             cant until the swipe animation is done." The flag a swipe
             left behind was eating that tap. */
          swiped.current = false;
        }}
        onTouchEnd={(event) => {
          const from = touchFrom.current;
          touchFrom.current = null;
          if (from === null || !shelf) return;

          const travelled = (event.changedTouches[0]?.clientX ?? from) - from;
          /* Forty pixels: far enough that a tap with a shaky thumb is
             still a tap, near enough that a flick counts. */
          if (Math.abs(travelled) < 40) return;

          /* Swallow only the click THIS gesture might leave, which lands
             within the same frame or two; a tap a moment later, while
             the rail is still sliding, closes at once. */
          swiped.current = true;
          window.setTimeout(() => {
            swiped.current = false;
          }, 120);
          go(travelled < 0 ? 1 : -1);
        }}
        className="m-auto max-h-[92dvh] w-[min(92vw,26rem)] cursor-zoom-out overflow-visible border-0 bg-transparent p-0 backdrop:bg-black/50 backdrop:backdrop-blur-[14px]"
      >
        <div
          ref={panel}
          /* No box: the words and the card float on the blur. */
          className="flex flex-col gap-3 p-2 text-text-primary"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col">
              <p className="truncate font-semibold">{exactName}</p>
              {/* One line, never two: a long printing wrapping here made
                  the panel change height from card to card. */}
              <p className="truncate font-mono text-xs text-text-muted">
                {cardNumber}
                {caption && <span className="font-sans"> · {caption}</span>}
              </p>
              {/*
               * THE STATUS LINE: the ask, and your own binder's answer, on
               * one line in the ring's accent, the icon and a dot keeping
               * them apart. Said in words even though the tile draws it,
               * for anyone who cannot read the ring. Coverage is a want's
               * problem only — nobody pledges to take a card off
               * somebody's hands.
               *
               * "You have this" was a pill on a line of its own; the
               * founder, of the app's: "it's not really centered with
               * anything. please make this look cleaner", and of
               * swiping: "the top and bottom of the 'block' can sometimes
               * shift in height". So the line is held on every card of
               * the shelf if any card has one, and what only some cards
               * carry (pledges, terms, a note) sits under the picture.
               */}
              {(lookingFor != null ||
                youHave ||
                statusOnShelf ||
                (have?.accepts &&
                  flareTerms(have.accepts.trade, have.accepts.cash))) && (
                <p className="mt-1 flex min-h-5 min-w-0 items-center gap-1.5 text-sm font-medium text-accent">
                  {lookingFor != null && (
                    <span className="truncate">
                      {direction === "showcase" ? (
                        lookingFor === 1 ? (
                          "Offering this"
                        ) : (
                          `Offering ${lookingFor}`
                        )
                      ) : (
                        <>
                          Looking for {lookingFor}
                          {stillNeeds != null &&
                            stillNeeds !== lookingFor &&
                            (stillNeeds === 0
                              ? " · all spoken for"
                              : ` · still needs ${stillNeeds}`)}
                        </>
                      )}
                    </span>
                  )}
                  {lookingFor != null && youHave && <span aria-hidden="true">·</span>}
                  {youHave && (
                    <span className="flex min-w-0 items-center gap-1">
                      {youHave.kind === "exact" ? (
                        <PackageCheck
                          className="size-3.5 shrink-0"
                          aria-hidden="true"
                        />
                      ) : (
                        <Layers className="size-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span className="truncate">
                        {youHaveLabel(youHave.kind, youHave.count)}
                      </span>
                    </span>
                  )}
                  {/* Cash named where you decide (2026-12-03). */}
                  {have?.accepts &&
                    direction !== "showcase" &&
                    flareTerms(have.accepts.trade, have.accepts.cash) && (
                      <span>
                        {lookingFor != null || youHave ? "· " : ""}
                        {flareTerms(have.accepts.trade, have.accepts.cash)}
                      </span>
                    )}
                </p>
              )}
            </div>

            {manage && (
              <ZoomManageMenu
                key={`manage-${at}`}
                code={manage.code}
                flareId={manage.flareId}
                onDone={close}
              />
            )}
            <button
              type="button"
              onClick={close}
              aria-label="Close"
              className="-m-1 shrink-0 rounded-full p-1 text-text-muted hover:text-text-primary focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>

          {/*
           * Sized to the card's own proportions so nothing jumps when the
           * image arrives.
           */}
          {/*
           * Capped by HEIGHT as well as width. The card is the focus, but
           * on a small phone the lines, the button, the tray and the link
           * under it have to fit on the screen too: a 375x667 window put
           * the tray below the fold. The picture letterboxes inside the
           * shorter box; the blurred copy behind it fills the sides.
           */}
          <div className="relative mx-auto aspect-[60/84] max-h-[calc(92dvh-21rem)] w-full overflow-hidden rounded-[8px] bg-elevated">
            {/*
             * The thumbnail, blown up. Requested at the same size the row
             * already used, so it is a cache hit and paints immediately —
             * there is never an empty box. Blurred on purpose, so it reads as
             * an image arriving rather than as a broken one.
             */}
            {/* A sibling can be a card with no art of its own, so the
                large view checks rather than assuming: the tile that was
                tapped had a picture, the one two swipes along may not. */}
            {large && (
              <Image
                src={large}
                alt=""
                aria-hidden="true"
                fill
                sizes={THUMB_SIZES}
                className={`scale-105 object-contain blur-md ${stateArt}`}
              />
            )}

            {warm && large && (
              <Image
                src={large}
                alt={cardImageAlt(exactName, cardNumber)}
                fill
                sizes="(max-width: 448px) 92vw, 416px"
                /*
                 * Eager, or the warm-up warms nothing. A closed <dialog> is
                 * `display: none`, so a lazily-loaded image inside it never
                 * intersects the viewport and never starts — measuring the
                 * requests showed the head start was imaginary.
                 */
                priority
                onLoad={() => setSharp(true)}
                className={`object-contain transition-opacity duration-200 ${
                  sharp ? stateArt || "opacity-100" : "opacity-0"
                }`}
              />
            )}

            {/* The card's state at its foot, the band every surface uses. */}
            {cardState === "found" && (
              <span
                className={`pointer-events-none absolute inset-x-0 bottom-0 z-10 py-1.5 text-center text-base font-extrabold tracking-[0.2em] uppercase ${
                  cardState === "found"
                    ? "bg-accent text-accent-contrast"
                    : "bg-surface/90 text-text-secondary"
                }`}
              >
                {cardState}
              </span>
            )}

            {/*
             * Something honest to look at while the full-size card is
             * still coming. The blurred thumbnail underneath reads as
             * "an image", not as "an image arriving", and the founder
             * found the switch disorienting: "show a loading icon or
             * something until it fully loads."
             */}
            {/* A binder's card with no art opens for its ask, and has
                nothing coming, so it says nothing is. */}
            {!sharp && (large || !ask) && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 grid place-items-center"
              >
                <Loader2 className="size-7 animate-spin text-white/70 drop-shadow" />
              </span>
            )}

            {/*
             * ON THE CARD, halfway down each side.
             *
             * The founder: "the arrows to sift between the cards in a
             * carousel should be at the right and left middle of the
             * card, not at the very top. this will also allow you to
             * eliminate dead space at the top and bottom as well."
             *
             * They used to be a row of their own above the picture,
             * which cost a band of height on every zoom and put the
             * control furthest from the thing it moves. Overlaid, they
             * sit where a thumb or a cursor already is, and the row they
             * came from is gone rather than emptied.
             *
             * `stopPropagation` because every other click on this dialog
             * closes it.
             */}
            {shelf && shelf.length > 1 && (
              <>
                <button
                  type="button"
                  aria-label="Previous card"
                  onClick={(event) => {
                    event.stopPropagation();
                    go(-1);
                  }}
                  className="absolute top-1/2 left-2 -translate-y-1/2 rounded-full border border-white/20 bg-black/55 p-2 text-white backdrop-blur-sm transition-colors hover:bg-black/75 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
                >
                  <ChevronLeft className="size-5" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  aria-label="Next card"
                  onClick={(event) => {
                    event.stopPropagation();
                    go(1);
                  }}
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full border border-white/20 bg-black/55 p-2 text-white backdrop-blur-sm transition-colors hover:bg-black/75 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
                >
                  <ChevronRight className="size-5" aria-hidden="true" />
                </button>

                {/* Where you are, on the card rather than above it. Still
                    a live region: the swipe is silent otherwise. */}
                <p
                  aria-live="polite"
                  className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-black/55 px-2 py-0.5 text-[11px] text-white/90 tabular-nums backdrop-blur-sm"
                >
                  {at + 1} of {shelf.length}
                </p>
              </>
            )}
          </div>

          {pledges.length > 0 && (
            <ul className="flex flex-col">
              {pledges.map((pledge, index) => (
                <li key={index} className="text-sm text-text-secondary">
                  <span className="font-medium text-text-primary">{pledge.name}</span>{" "}
                  is bringing {pledge.quantity}
                </li>
              ))}
            </ul>
          )}
          {terms && <p className="text-sm font-medium text-accent">{terms}</p>}
          {/* Your binder's copies in this pocket (2026-12-04). */}
          {copies && (
            <ZoomCopiesEditor
              key={`copies-${at}`}
              binderId={copies.binderId}
              entryId={copies.entryId}
              quantity={copies.quantity}
              name={shown?.exactName ?? "this card"}
            />
          )}
          {/* The grade, on a slab: a fact about the card, beside its note. */}
          {slabEdit ? (
            <ZoomSlabEditor key={`slab-${at}`} flareId={slabEdit.flareId} slab={slab} />
          ) : (
            slab && (
              <p className="text-sm font-semibold text-text-primary">{slabTag(slab)}</p>
            )
          )}
          {/* The note travels with the card: the carousel tile has no
              room for it, so the zoom is where it gets read. */}
          {noteEdit ? (
            <ZoomNoteEditor
              key={`note-${at}`}
              flareId={noteEdit.flareId}
              note={note}
              cardName={exactName}
            />
          ) : (
            note && (
              <p className="text-sm text-text-secondary italic">&ldquo;{note}&rdquo;</p>
            )
          )}

          {/* Last, under the picture, where the thumb is. The room's form
              is keyed on the shelf position so a half-typed note does not
              ride along to the next card. */}
          {offer && <ZoomOfferBlock key={`offer-${at}`} offer={offer} />}
          {have && (
            <ZoomHaveBlock
              have={have}
              offers={offers}
              onViewOffer={() => {
                close();
                void viewOffer(have);
              }}
            />
          )}
          {ask && <ZoomAskBlock ask={ask} offers={offers} />}
        </div>
      </dialog>

      {/*
       * The review, where the note is written and the offer goes: the
       * same sheet the full list and the hunt use. Its own modal, so it
       * stacks over the viewer and a press in it never reaches the
       * dialog whose every click closes it. On a send the viewer marks
       * the cards, drops the picks and stays open behind "Done". A post
       * draws the review once for all its tiles (see `PostOffer`), so
       * this one is only for a viewer with no post around it.
       */}
      {!shared && feedPostId && reviewOpened && (
        <OfferReview
          open={local.reviewOpen}
          onClose={local.closeReview}
          lines={local.lines}
          onQuantity={local.setQuantity}
          onRemove={local.remove}
          onSubmit={local.submit}
          onSent={local.clear}
          toName={cards.find((card) => card.have)?.have?.posterName ?? null}
          termsNote={(() => {
            const door = cards.find((card) => card.have)?.have;
            return door?.accepts && door.posterName
              ? flareTermsNote(door.posterName, door.accepts.trade, door.accepts.cash)
              : null;
          })()}
        />
      )}
    </>
  );
}

/**
 * The note under your own card, with the way to change it: the reason
 * other people read when they open it, and on Wanted near you. Saved
 * on its own; the Feed underneath is refreshed so the mark follows.
 */
function ZoomNoteEditor({
  flareId,
  note,
  cardName,
}: {
  flareId: string;
  note: string | null;
  cardName: string;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState(note);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  /* A plain await, then the refresh as its own step: the zoom never
     wraps a server call in a transition (round13-parity). */
  const saveNote = async () => {
    setPending(true);
    setError(null);
    const result = await safeAction(
      () => setCardNoteAction(flareId, text.trim() || null),
      DROPPED,
    );
    setPending(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setSaved(result.note);
    setEditing(false);
    router.refresh();
  };

  if (!editing) {
    return (
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        {saved && (
          <p className="text-sm text-text-secondary italic">&ldquo;{saved}&rdquo;</p>
        )}
        <button
          type="button"
          onClick={() => {
            setText(saved ?? "");
            setEditing(true);
          }}
          className="cursor-pointer text-sm font-semibold text-accent"
        >
          {saved ? "Edit note" : "Add a note"}
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <CardNoteField value={text} onChange={setText} cardName={cardName} />
      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          disabled={pending}
          onClick={() => void saveNote()}
        >
          {pending ? "Saving…" : "Save"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setEditing(false)}
        >
          Cancel
        </Button>
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}

/**
 * "Graded?" under your own card on offer: pick the grader and the grade
 * (or Authentic), or take it back to raw. Saved on its own, the Feed
 * underneath refreshed so the tag follows. The app's is the same
 * (mobile/src/ui.tsx ZoomSlabEditor).
 */
function ZoomSlabEditor({ flareId, slab }: { flareId: string; slab: Slab | null }) {
  const router = useRouter();
  const [saved, setSaved] = useState(slab);
  const [editing, setEditing] = useState(false);
  const [grader, setGrader] = useState<string>(slab?.grader ?? SLAB_GRADERS[0]);
  const [grade, setGrade] = useState<number | null>(slab ? slab.grade : 10);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const save = async (next: Slab | null) => {
    setPending(true);
    setError(null);
    const result = await safeAction(() => setCardSlabAction(flareId, next), DROPPED);
    setPending(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setSaved(result.slab);
    setEditing(false);
    router.refresh();
  };

  if (!editing) {
    return (
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        {saved && (
          <p className="text-sm font-semibold text-text-primary">{slabTag(saved)}</p>
        )}
        <button
          type="button"
          onClick={() => {
            setGrader(saved?.grader ?? SLAB_GRADERS[0]);
            setGrade(saved ? saved.grade : 10);
            setEditing(true);
          }}
          className="cursor-pointer text-sm font-semibold text-accent"
        >
          {saved ? "Edit grade" : "Graded?"}
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Grader">
        {SLAB_GRADERS.map((name) => (
          <button
            key={name}
            type="button"
            role="radio"
            aria-checked={grader === name}
            onClick={() => setGrader(name)}
            className={cn(
              "cursor-pointer rounded-full border px-3 py-1 text-sm font-semibold",
              grader === name
                ? "border-accent bg-accent text-accent-contrast"
                : "border-border text-text-secondary",
            )}
          >
            {name}
          </button>
        ))}
      </div>
      <Select
        aria-label="Grade"
        value={grade === null ? "authentic" : String(grade)}
        onChange={(event) =>
          setGrade(
            event.target.value === "authentic" ? null : Number(event.target.value),
          )
        }
      >
        {SLAB_GRADES.map((value) => (
          <option key={value} value={String(value)}>
            {String(value)}
          </option>
        ))}
        <option value="authentic">Authentic</option>
      </Select>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          disabled={pending}
          onClick={() => void save({ grader, grade })}
        >
          {pending ? "Saving…" : "Save"}
        </Button>
        {saved && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={pending}
            onClick={() => void save(null)}
          >
            Not graded
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setEditing(false)}
        >
          Cancel
        </Button>
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}

/**
 * "View offer": the conversation with the poster, where an offer is a
 * message now (posts.ts offerItems, 2026-11-27). A guest's post has no
 * Messages; its offer is still a line in the post's comments.
 */
async function viewOffer(have: ZoomHave): Promise<void> {
  if (have.posterId) {
    const opened = await openDirectThreadAction(have.posterId).catch(() => null);
    if (opened?.ok) {
      window.location.assign(`/local?thread=${encodeURIComponent(opened.threadId)}`);
      return;
    }
  }
  openCommentsOf(have.postId);
}

/**
 * The copies in one pocket of your own binder (founder, 2026-12-04):
 * "should have a way to lessen quantity inside binders". 1 to 99, saved
 * as it moves, and the binder underneath refreshed so the tag follows.
 * Taking the card out is still Remove. The app's ZoomCopiesEditor.
 */
function ZoomCopiesEditor({
  binderId,
  entryId,
  quantity,
  name,
}: {
  binderId: string;
  entryId: string;
  quantity: number;
  name: string;
}) {
  const router = useRouter();
  const [value, setValue] = useState(quantity);
  const [error, setError] = useState<string | null>(null);
  const change = async (next: number) => {
    const before = value;
    setValue(next);
    setError(null);
    const result = await safeAction(
      () => setBinderCardQuantityAction(entryId, binderId, next),
      DROPPED,
    );
    if (!result.ok) {
      setValue(before);
      setError(result.message);
      return;
    }
    router.refresh();
  };
  return (
    <div className="flex flex-col items-center gap-1.5">
      <p className="text-sm font-semibold text-text-secondary">
        {value === 1 ? "1 copy in this pocket" : `${value} copies in this pocket`}
      </p>
      <Stepper
        value={value}
        min={1}
        max={99}
        label={`copies of ${name}`}
        onChange={(next) => void change(next)}
      />
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}
