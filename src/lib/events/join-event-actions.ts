"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { text } from "@/lib/form-value";
import { getViewer } from "@/lib/auth/session";
import { postFlaresOnJoin, type JoinPosting } from "@/lib/events/auto-post";
import { linkSessionToPlayer } from "@/lib/players/accounts";
import { accountIdentity } from "@/lib/players/account-identity";
import {
  accountRoomIdentity,
  nameSessionAfterAccount,
} from "@/lib/players/room-identity";
import { awardRoomCheckIn } from "@/lib/players/embers";
import { saveLocal } from "@/lib/players/locals";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  createPlayerSession,
  deletePlayerSession,
  renamePlayerSession,
} from "@/lib/players/repository";
import { joinAsPlayerSchema, type JoinPlayerState } from "@/lib/players/schema";
import {
  createSessionToken,
  getPlayerSession,
  hashSessionToken,
  setPlayerCookie,
} from "@/lib/players/session";
import { clientKey } from "@/lib/request-context";
import { isSupabaseConfigured } from "@/lib/supabase/admin";
import { isValidJoinCode, normalizeJoinCode } from "./join-code";
import {
  findParticipation,
  joinEvent,
  leaveEvent,
  setOpenToTrades,
} from "./participants";
import { enterRoomByCode, resolveCode } from "./rooms";
import { boardWritable, roomPhase } from "./schema";

const JOIN_MAX = 20;
const JOIN_WINDOW_MS = 10 * 60 * 1000;

const GENERIC_ERROR = "Something went wrong on our end. Please try again in a moment.";

function invalid(message: string, displayName: string): JoinPlayerState {
  return { status: "error", message, displayName };
}

/**
 * Joins an event room, creating the player's identity if they do not have one.
 *
 * This is the whole point of the QR code, so it is one submission: a player at
 * a counter types a name and is in the room. Splitting identity and joining
 * into two steps would put a second screen between scanning and trading, which
 * is exactly where the core loop cannot afford friction.
 *
 * The event is resolved from the code in the request, but the *player* always
 * comes from the cookie — a session id in the form would let anyone add
 * someone else to a room.
 */
export async function joinEventAction(
  _previous: JoinPlayerState,
  formData: FormData,
): Promise<JoinPlayerState> {
  const code = normalizeJoinCode(text(formData, "code"));
  const submitted = text(formData, "displayName");

  if (!isValidJoinCode(code)) {
    // The page they are on was reached by a valid code, so this means a
    // tampered form rather than a mistyped one.
    return invalid("That event code is not valid.", submitted);
  }

  const rate = checkRateLimit(
    `event-join:${await clientKey()}`,
    JOIN_MAX,
    JOIN_WINDOW_MS,
  );

  if (!rate.allowed) {
    return invalid(
      "Too many players joined from this network just now. Please wait a moment.",
      submitted,
    );
  }

  if (!isSupabaseConfigured()) {
    console.error("Event join rejected: Supabase is not configured.");
    return invalid(GENERIC_ERROR, submitted);
  }

  /*
   * The only place a walk-in room is ever opened.
   *
   * A store's permanent code resolves to whatever is running — a scheduled
   * event if there is one, so that tonight's tournament does not end up with
   * half its players in a separate room. If nothing is running and the store
   * allows walk-in trading, this tap is what starts it.
   */
  const event = await enterRoomByCode(code);
  if (!event) return invalid("That room could not be found.", submitted);

  // Checked at the moment of joining, not when the page rendered: a store can
  // close the room between a player loading it and tapping the button. An
  // early board is a real door — joining days ahead is the whole feature,
  // and a posted night is a door from the moment it is posted.
  const phase = roomPhase(event, Date.now());
  if (!boardWritable(phase)) {
    return invalid("This room is not open right now.", submitted);
  }

  /*
   * A signed-in player joins as themselves, full stop.
   *
   * The founder's report was that signing in still dropped them into a
   * room as a guest with whatever name the form had lying around. It
   * did: the name came from the form, and nothing consulted the
   * account. Now the account's name wins over anything submitted — a
   * name is a property of the account, changed in profile settings and
   * nowhere else, because it has to be unique and a room is not the
   * place to negotiate that.
   *
   * Guests are untouched. Nothing below this line knows the difference
   * until it has to.
   */
  const account = await accountIdentity(await getViewer());

  let session = await getPlayerSession();
  let freshToken: string | null = null;
  /* Only a session this action created may be rolled back on a failed join.
     Adopting one the account already had must never delete it. */
  let created = false;
  let resumed = false;

  if (account) {
    /*
     * One identity per account, whichever device is asking. Joining from a
     * second client picks up the seat the account already has instead of
     * putting the same person on the board twice.
     */
    try {
      const identity = await accountRoomIdentity(
        account.playerId,
        account.displayName,
        session,
      );
      session = await nameSessionAfterAccount(identity.session, account.displayName);
      freshToken = identity.freshToken;
      created = identity.created;
      resumed = identity.resumed;
    } catch (error) {
      console.error("Could not resolve the account's room identity", error);
      return invalid(GENERIC_ERROR, submitted);
    }
  } else if (session) {
    /*
     * A returning player can edit the name the form filled in for them.
     *
     * Renamed in place, never replaced: `player_cards`, `flares` and room
     * membership all hang off the session id, so creating a new session to
     * carry a new name would silently abandon the player's binder. Editing a
     * name must not cost anybody their cards.
     */
    const wants = submitted.trim();

    if (wants && wants !== session.display_name) {
      const parsed = joinAsPlayerSchema.safeParse({ displayName: wants });

      if (!parsed.success) {
        const issue = parsed.error.issues.find((i) => i.path[0] === "displayName");
        return invalid(issue?.message ?? "Please choose a display name.", submitted);
      }

      try {
        await renamePlayerSession(session.id, parsed.data.displayName);
        session = { ...session, display_name: parsed.data.displayName };
      } catch (error) {
        console.error("Could not rename the player session", error);
        return invalid(GENERIC_ERROR, submitted);
      }
    }
    /*
     * An empty field keeps the existing name rather than blocking the join.
     * The input is pre-filled, so blank means the field never arrived — and an
     * empty name was never going to be stored anyway.
     */
  } else {
    const parsed = joinAsPlayerSchema.safeParse({ displayName: submitted });

    if (!parsed.success) {
      const issue = parsed.error.issues.find((i) => i.path[0] === "displayName");
      return invalid(issue?.message ?? "Please choose a display name.", submitted);
    }

    freshToken = createSessionToken();
    created = true;

    try {
      session = await createPlayerSession(
        parsed.data.displayName,
        hashSessionToken(freshToken),
      );
    } catch (error) {
      console.error("Could not create the player session", error);
      return invalid(GENERIC_ERROR, submitted);
    }
  }

  /* Already here counts as joined, and is worth saying so. Asked before the
     write, because the insert cannot tell the two apart afterwards. */
  const wasAlreadyHere = Boolean(await findParticipation(event.id, session.id));

  const joined = await joinEvent(event.id, session.id);

  if (!joined) {
    // The identity was created but the room write failed. Roll it back rather
    // than leaving an orphaned session and a cookie pointing at nothing.
    // Only one this action created: an adopted session belongs to the account.
    if (created) await deletePlayerSession(session.id);
    return invalid(GENERIC_ERROR, submitted);
  }

  /*
   * The session becomes the account's — the whole difference an account
   * makes at the door. Resolved above rather than here now, because the
   * name had to come from it before the session was even created.
   */
  let accountPlayerId = session.player_id;
  let posting: JoinPosting = { posted: 0, skipped: 0 };
  /* Falsy rather than `=== null`: "has no account" is the question, and
     a row that arrives without the column at all is still an answer. */
  if (!accountPlayerId && account) {
    await linkSessionToPlayer(session.id, account.playerId);
    accountPlayerId = account.playerId;
  }

  // A signed-in join is what makes a store a local — saved silently here,
  // never in the way: the join has already succeeded whatever this does.
  if (accountPlayerId) {
    /* Attendance pays before the save, so tonight's first join at a NEW
       store saves it and pays nothing; the next night pays. */
    void awardRoomCheckIn(accountPlayerId, event.storeId);
    await saveLocal(accountPlayerId, event.storeId);
    /* And the player's Flares go up on the board, which is the whole
       point of walking in. See auto-post.ts. */
    posting = await postFlaresOnJoin(event.id, session, accountPlayerId);
  }

  if (freshToken) await setPlayerCookie(freshToken);

  revalidatePath(`/e/${code}`);
  /* The two things the room page says once on arrival: that the seat
     was already yours, and how many of your Flares did not fit. */
  const query = new URLSearchParams();
  if (resumed || wasAlreadyHere) query.set("resumed", "1");
  if (posting.skipped > 0) query.set("skipped", String(posting.skipped));
  const suffix = query.size > 0 ? `?${query.toString()}` : "";
  redirect(`/e/${code}${suffix}`);
}

/**
 * Says whether the player will consider any trade.
 *
 * Re-establishes the whole chain rather than trusting the page that rendered
 * the form: a valid session, a room this code actually resolves to, and
 * membership of it. A Server Action is a public POST endpoint, and the player
 * always comes from the cookie — a session id in the form would let anyone
 * advertise somebody else.
 *
 * Resolved, never entered: announcing you are open to trades is not a way into
 * a room.
 */
export async function setOpenToTradesAction(formData: FormData): Promise<void> {
  const code = normalizeJoinCode(text(formData, "code"));
  if (!isValidJoinCode(code)) return;

  const open = text(formData, "open") === "on";

  const session = await getPlayerSession();
  if (!session) redirect(`/e/${code}`);

  const resolved = await resolveCode(code);
  if (resolved.outcome !== "room") redirect(`/e/${code}`);

  const participation = await findParticipation(resolved.room.id, session.id);
  if (!participation) redirect(`/e/${code}`);

  /* Nobody is open to trades at a night that has ended. */
  if (roomPhase(resolved.room) === "finished") redirect(`/e/${code}`);

  try {
    await setOpenToTrades(resolved.room.id, session.id, open);
  } catch (error) {
    // Nothing actionable to show: the page re-renders with the old state,
    // which is honest about what happened.
    console.error("Could not change the trade status", error);
  }

  revalidatePath(`/e/${code}`);
  redirect(`/e/${code}`);
}

/** Leaves the room without ending the player's session. */
export async function leaveEventAction(formData: FormData): Promise<void> {
  const code = normalizeJoinCode(text(formData, "code"));
  if (!isValidJoinCode(code)) return;

  const session = await getPlayerSession();
  if (!session) redirect(`/e/${code}`);

  // Resolved rather than entered: leaving a room must never open one.
  const resolved = await resolveCode(code);
  if (resolved.outcome === "room") await leaveEvent(resolved.room.id, session.id);

  revalidatePath(`/e/${code}`);
  redirect(`/e/${code}`);
}
