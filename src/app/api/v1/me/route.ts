import { apiPlayer, apiStaffStores, unauthorized } from "@/lib/api/auth";
import { autoPostFor } from "@/lib/events/auto-post";
import { showInRoomsFor } from "@/lib/stores/room-presence";
import { feedViewFor } from "@/lib/feed/view-settings";
import { collectionSyncFor } from "@/lib/players/collection";
import { listLocals } from "@/lib/players/locals";
import { welcomeNotesFor } from "@/lib/players/welcome-notes";
import { referralPopupFor, touchReferrals } from "@/lib/players/referrals";
import {
  foundCardsFor,
  listOfferings,
  listWants,
  postedCardStores,
} from "@/lib/players/wants";
import type { GiftBar } from "@/lib/stores/gift-shared";
import { giftBarFor } from "@/lib/stores/gifts";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { postedLabel } from "@/lib/players/wants";

export const dynamic = "force-dynamic";

/**
 * The stores an account runs, named, for the remote's picker. An owner's
 * row carries the green bar too (a beta gift's days, or the trial's),
 * so the app says what the console says.
 */
async function staffedStores(userId: string): Promise<
  {
    storeId: string;
    name: string;
    code: string;
    role: "owner" | "staff";
    gift: GiftBar | null;
  }[]
> {
  const memberships = await apiStaffStores(userId);
  if (memberships.length === 0) return [];
  const { data } = await getSupabaseAdmin()
    .from("stores")
    .select("id, name, join_code")
    .in(
      "id",
      memberships.map((m) => m.storeId),
    );
  const byId = new Map((data ?? []).map((row) => [row.id, row]));
  const rows = memberships.flatMap((m) => {
    const store = byId.get(m.storeId);
    return store ? [{ m, store }] : [];
  });
  return Promise.all(
    rows.map(async ({ m, store }) => ({
      storeId: m.storeId,
      name: store.name,
      code: store.join_code,
      role: m.role,
      gift: m.role === "owner" ? await giftBarFor(m.storeId).catch(() => null) : null,
    })),
  );
}

/**
 * The signed-in player's account snapshot: who they are, what they are
 * hunting, and whether a collection is along. The app's home screen in
 * one request — the same lib calls the website's account page makes, so
 * the two clients can never disagree about what an account contains.
 */
export async function GET(request: Request): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();

  const [
    asked,
    offering,
    sync,
    locals,
    account,
    posted,
    feedView,
    autoPost,
    showInRooms,
    staff,
    foundCards,
    email,
    isAdmin,
    welcome,
    referralPopup,
  ] = await Promise.all([
    listWants(player.playerId),
    /* Both directions on one list: see the Flare tab. */
    listOfferings(player.playerId),
    collectionSyncFor(player.playerId),
    listLocals(player.playerId),
    /*
     * The picture and the balance, for the app's home header.
     *
     * Two columns off one indexed row rather than the whole profile: the
     * home screen is the most-opened screen in the product and it needs a
     * face and a number, not a wardrobe. The dressed avatar - rings,
     * auras, worn files - stays on the Profile tab, which is the screen
     * that already pays for it.
     */
    getSupabaseAdmin()
      .from("players")
      .select("avatar_url, embers_balance")
      .eq("id", player.playerId)
      .maybeSingle(),
    /* Which of those cards are live on a board right now - the second of
       the list's two states. See postedCardStores. */
    postedCardStores(player.playerId),
    feedViewFor(player.playerId),
    autoPostFor(player.playerId),
    showInRoomsFor(player.playerId),
    /* The stores this account may RUN, for the remote: owners and
       organizers alike. Empty for nearly everybody. */
    staffedStores(player.userId),
    /* Cards with every copy in hand, which say "Found" instead of "Live". */
    foundCardsFor(player.playerId),
    /* The sign-in email, for the app's Settings: it never showed it. A
       failed read costs the line, not the endpoint. */
    (async () => {
      try {
        const { data } = await getSupabaseAdmin().auth.admin.getUserById(player.userId);
        return data.user?.email ?? null;
      } catch {
        return null;
      }
    })(),
    /* An admin may run demo mode on their own phone (2026-11-30): "i
       should be able to show off our app in person on my phone". A
       failed read is "no". */
    (async () => {
      const { data, error } = await getSupabaseAdmin()
        .from("admin_users")
        .select("user_id")
        .eq("user_id", player.userId)
        .maybeSingle();
      if (error) console.error("Could not read the admin list", error);
      return Boolean(data);
    })(),
    /* The founder's note, owed once to a new player (welcome-notes.ts). */
    welcomeNotesFor(player.playerId),
    /* "Know other collectors?", owed once after 3 active days (referrals.ts). */
    referralPopupFor(player.playerId),
  ]);

  /* The app opening is a day they used cardflare, and their own
     referral is checked on it (referrals.ts). After the response. */
  touchReferrals(player.playerId);

  return Response.json({
    player: {
      id: player.playerId,
      displayName: player.displayName,
      handle: player.handle,
      avatarUrl: account.data?.avatar_url ?? null,
      isAdmin,
      /* The founder's note, still to be shown on the Feed. */
      founderNote: welcome.founderNote,
      /* The Feed's invite card, still to be shown. */
      referralPopup,
      embersBalance: account.data?.embers_balance ?? 0,
      /*
       * How they want the Feed drawn. Here as well as on the profile
       * because the Feed asks this endpoint and nothing else.
       *
       * READ ON ITS OWN, deliberately. Folded into the select above it
       * would take the whole of /me down on any deploy that landed
       * before the migration - and /me is the endpoint the app opens
       * with. `feedViewFor` logs and falls back to the original card,
       * so a missing column costs a setting rather than a session.
       */
      feedView,
      /* Joining a room posts their Flares to it, unless they said no. */
      autoPostFlares: autoPost,
      /* "Show me in rooms when I'm at a store" (room-presence.ts). */
      showInRooms,
      email,
    },
    wants: [...asked, ...offering].map((want) => ({
      id: want.id,
      cardId: want.cardId,
      direction: want.direction ?? "want",
      cardName: want.cardName,
      cardNumber: want.cardNumber,
      printingId: want.printingId,
      printingLabel: want.printingLabel,
      quantity: want.quantity,
      note: want.note,
      deckLabel: want.deckLabel,
      imageUrl: want.imageUrl,
      /*
       * Where it is live. Both shapes on purpose: `postedAt` is the old
       * one-line label, kept because the app ships on TestFlight's clock
       * and a build that predates the tappable version must not lose the
       * line entirely; `postedBoards` carries the room codes so a newer
       * build can walk in.
       */
      postedAt: postedLabel(posted.get(want.cardId) ?? []),
      postedBoards: posted.get(want.cardId) ?? [],
      found: foundCards.has(want.cardId),
    })),
    collection: sync
      ? { cardsMatched: sync.cards_matched, syncedAt: sync.synced_at }
      : null,
    locals: locals.map((local) => ({
      storeId: local.storeId,
      name: local.name,
      city: local.city,
      region: local.region,
      code: local.joinCode,
      liveNow: local.liveNow,
      nextEventAt: local.nextEventAt,
      nextEventName: local.nextEventName,
      nextEventCode: local.nextEventCode,
      earlyOpen: local.earlyOpen,
    })),
    staff,
  });
}
