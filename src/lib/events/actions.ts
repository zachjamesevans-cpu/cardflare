"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getViewer } from "@/lib/auth/session";
import { text } from "@/lib/form-value";
import { isSupabaseConfigured } from "@/lib/supabase/admin";
import { isValidTimeZone } from "@/lib/time/zone";
import { afterResponse } from "@/lib/after-response";
import { notifyNightChanged } from "@/lib/notifications/notify";
import { eventWindowIn, formatEventMoment } from "./format";
import { cancelNoShowFlares } from "@/lib/lists/repository";
import {
  cancelEvent,
  createEvent,
  findEventById,
  findStoreById,
  findOpenWalkInRoom,
  setEarlyBoardHours,
  setEventStatus,
  setStoreTimeZone,
  setWalkInEnabled,
  updateEvent,
} from "./repository";
import { endWalkInRoomWhenLastUsed, settleClosedOccurrences } from "./rooms";
import { saveStoreLocation } from "./store-days";
import {
  createEventSchema,
  editEventSchema,
  NO_TIMEZONE,
  type CreateEventFieldErrors,
  type CreateEventState,
  type CreateEventValues,
  type EventStatus,
} from "./schema";

const GENERIC_ERROR = "Something went wrong on our end. Please try again in a moment.";

const VALID_STATUSES: readonly EventStatus[] = ["draft", "open", "closed"];

function valuesFrom(formData: FormData): CreateEventValues {
  return {
    name: text(formData, "name"),
    startsAt: text(formData, "startsAt"),
    endsAt: text(formData, "endsAt"),
    repeatWeekly: text(formData, "repeatWeekly") === "on",
  };
}

function failure(
  message: string,
  fieldErrors: CreateEventFieldErrors,
  values: CreateEventValues,
): CreateEventState {
  return { status: "error", message, fieldErrors, values };
}

/**
 * Whether the current viewer may act on `storeId`.
 *
 * Admins may act on any store. A store member may act only on a store they
 * belong to — checked against the membership the server resolved, never
 * against an id the form supplied, so submitting someone else's store id
 * fails here rather than creating an event in their room.
 */
async function authorizeStore(storeId: string) {
  const viewer = await getViewer();

  if (viewer.kind === "anonymous") redirect("/login?next=/store");
  if (viewer.kind === "admin") return { userId: viewer.user.id };
  if (viewer.kind === "store" && viewer.storeIds.includes(storeId)) {
    return { userId: viewer.user.id };
  }
  /* An organizer runs the nights, and a night is an event: the
     stores that named them are on the player viewer. */
  if (viewer.kind === "player" && viewer.organizerStoreIds.includes(storeId)) {
    return { userId: viewer.user.id };
  }

  return null;
}

/**
 * What the in-place door reports back: the form's usual state, or the
 * night it made. A type only, so this "use server" module still
 * exports nothing but async functions.
 */
export type CreateEventResult =
  CreateEventState | { status: "created"; eventId: string; name: string };

/**
 * Everything both doors share: the schema, the store check, the zone
 * rule and the insert. Reports the state to show or the row it made,
 * and leaves what happens next (a redirect, or a card under the form)
 * to the caller.
 */
async function createEventFrom(
  formData: FormData,
): Promise<
  | { ok: false; state: CreateEventState }
  | { ok: true; event: { id: string; name: string } }
> {
  const values = valuesFrom(formData);
  const parsed = createEventSchema.safeParse({
    storeId: text(formData, "storeId"),
    ...values,
  });

  if (!parsed.success) {
    const fieldErrors: CreateEventFieldErrors = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as keyof CreateEventFieldErrors;
      if (field && !fieldErrors[field]) fieldErrors[field] = issue.message;
    }

    return {
      ok: false,
      state: failure("Please fix the highlighted fields.", fieldErrors, values),
    };
  }

  const actor = await authorizeStore(parsed.data.storeId);
  if (!actor) {
    // Same message whether the store does not exist or is someone else's, so
    // this cannot be used to discover which store ids are real.
    return {
      ok: false,
      state: failure("You cannot create an event for that store.", {}, values),
    };
  }

  if (!isSupabaseConfigured()) {
    console.error("Event creation rejected: Supabase is not configured.");
    return { ok: false, state: failure(GENERIC_ERROR, {}, values) };
  }

  /*
   * The zone comes from the store row, never from the form.
   *
   * The typed times are a wall clock with no zone attached, and this is what
   * attaches one. Taking it from a hidden field would let a submission decide
   * what "6pm" meant — and, more prosaically, would break the moment a form
   * was cached with a stale value.
   */
  const store = await findStoreById(parsed.data.storeId);
  if (!store) {
    console.error("Event creation rejected: the store could not be loaded.");
    return { ok: false, state: failure(GENERIC_ERROR, {}, values) };
  }

  /*
   * No zone, no night. The audit typed "6 PM" into a store still on the
   * UTC default and got an event at 11 AM Pacific. A store has to say
   * where it is before it can say when; the events page offers the
   * browser's zone in one tap, so this is a sentence, not a chore.
   */
  if (store.timezone === "UTC") {
    return { ok: false, state: failure(NO_TIMEZONE, {}, values) };
  }

  const window = eventWindowIn(
    parsed.data.startsAt,
    parsed.data.endsAt,
    store.timezone,
  );

  if (!window.ok) {
    return {
      ok: false,
      state: failure(
        "Please fix the highlighted fields.",
        { [window.problem.field]: window.problem.message },
        values,
      ),
    };
  }

  try {
    const event = await createEvent(
      {
        storeId: parsed.data.storeId,
        name: parsed.data.name,
        startsAt: window.startsAt,
        endsAt: window.endsAt,
        repeatWeekly: parsed.data.repeatWeekly,
      },
      actor.userId,
    );
    return { ok: true, event: { id: event.id, name: parsed.data.name } };
  } catch (error) {
    console.error("Could not create the event", error);
    return { ok: false, state: failure(GENERIC_ERROR, {}, values) };
  }
}

/**
 * Changes a night's name and window, from its own page. Same zone
 * rule as creating one: the wall-clock times are read in the store's
 * zone, never the server's.
 */
export async function updateEventAction(
  _previous: CreateEventState,
  formData: FormData,
): Promise<CreateEventState> {
  const values = valuesFrom(formData);
  const parsed = editEventSchema.safeParse({
    eventId: text(formData, "eventId"),
    ...values,
  });

  if (!parsed.success) {
    const fieldErrors: CreateEventFieldErrors = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as keyof CreateEventFieldErrors;
      if (field && !fieldErrors[field]) fieldErrors[field] = issue.message;
    }
    return failure("Please fix the highlighted fields.", fieldErrors, values);
  }

  const event = await findEventById(parsed.data.eventId);
  if (!event || event.kind !== "scheduled") {
    return failure("That night could not be found.", {}, values);
  }

  const actor = await authorizeStore(event.store_id);
  if (!actor) return failure("You cannot change that night.", {}, values);

  const store = await findStoreById(event.store_id);
  if (!store) return failure(GENERIC_ERROR, {}, values);
  if (store.timezone === "UTC") return failure(NO_TIMEZONE, {}, values);

  const window = eventWindowIn(
    parsed.data.startsAt,
    parsed.data.endsAt,
    store.timezone,
  );
  if (!window.ok) {
    return failure(
      "Please fix the highlighted fields.",
      { [window.problem.field]: window.problem.message },
      values,
    );
  }

  /* A new start time, to the minute the form deals in. A rename, a later
     finish or the weekly switch is not worth anybody's phone. */
  const minute = (at: string | Date) => Math.floor(new Date(at).getTime() / 60_000);
  const newStart = minute(event.starts_at) !== minute(window.startsAt);

  let moved: boolean;
  try {
    ({ moved } = await updateEvent(
      event.id,
      {
        name: parsed.data.name,
        startsAt: window.startsAt,
        endsAt: window.endsAt,
        repeatWeekly: parsed.data.repeatWeekly,
      },
      newStart ? event.starts_at : null,
    ));
  } catch (error) {
    console.error("Could not update the event", error);
    return failure(GENERIC_ERROR, {}, values);
  }

  /* Correcting last week's start time is bookkeeping, not news. */
  if (moved && nightAhead(event) && window.startsAt.getTime() > Date.now()) {
    afterResponse(() =>
      notifyNightChanged({
        eventId: event.id,
        eventName: parsed.data.name,
        storeId: store.id,
        storeName: store.name,
        code: event.join_code ?? store.join_code,
        was: formatEventMoment(event.starts_at, store.timezone),
        now: formatEventMoment(window.startsAt.toISOString(), store.timezone),
      }),
    );
  }

  revalidatePath(`/store/events/${event.id}`);
  revalidatePath("/store/events");
  revalidatePath("/store");
  revalidatePath("/admin");
  revalidatePath(`/s/${event.store_id}`);
  return { status: "idle" };
}

/** Whether a night is still to come or running, so its people care. */
function nightAhead(event: {
  status: EventStatus;
  cancelled_at: string | null;
  starts_at: string;
  ends_at: string | null;
}): boolean {
  return (
    event.status !== "closed" &&
    !event.cancelled_at &&
    Date.parse(event.ends_at ?? event.starts_at) > Date.now()
  );
}

/**
 * Cancels a night from its own page. A draft nobody touched is deleted
 * outright; anything else is closed and marked cancelled. Either way
 * you land back on the Events tab.
 */
export async function cancelEventAction(formData: FormData): Promise<void> {
  const id = text(formData, "eventId");
  const event = await findEventById(id);
  if (!event || event.kind !== "scheduled") return;

  const actor = await authorizeStore(event.store_id);
  if (!actor) {
    console.error("Rejected an event cancellation from an unauthorised viewer.");
    return;
  }

  let outcome: "deleted" | "cancelled" | null = null;
  try {
    outcome = await cancelEvent(event.id);
  } catch (error) {
    console.error("Could not cancel the event", error);
    return;
  }

  /* A cancelled night with people on it owes what a closed one owes:
     no-show Flares expire. It does NOT spawn next week; the store
     cancelled it, and the series resumes from the next one they make. */
  if (outcome === "cancelled") {
    await cancelNoShowFlares(event.id, event.starts_at);

    const store = nightAhead(event) ? await findStoreById(event.store_id) : null;
    if (store) {
      afterResponse(() =>
        notifyNightChanged({
          eventId: event.id,
          eventName: event.name,
          storeId: store.id,
          storeName: store.name,
          code: event.join_code ?? store.join_code,
          was: formatEventMoment(event.starts_at, store.timezone),
          now: null,
        }),
      );
    }
  }

  revalidatePath("/store/events");
  revalidatePath("/store");
  revalidatePath("/admin");
  revalidatePath(`/s/${event.store_id}`);
  redirect(`/store/events?cancelled=${encodeURIComponent(event.name)}`);
}

/** The Events tab's door: the new night's page is where you land. */
export async function createEventAction(
  _previous: CreateEventState,
  formData: FormData,
): Promise<CreateEventState> {
  const made = await createEventFrom(formData);
  if (!made.ok) return made.state;

  revalidatePath("/store");
  revalidatePath("/admin");
  redirect(`/store/events/${made.event.id}`);
}

/**
 * The same door without the redirect, for a form that has somewhere
 * else to be afterwards: the setup wizard has two steps left after
 * the first night, so it shows the night under the form instead of
 * going to it. The wizard is repainted along with the console.
 */
export async function createEventInPlaceAction(
  _previous: CreateEventResult,
  formData: FormData,
): Promise<CreateEventResult> {
  const made = await createEventFrom(formData);
  if (!made.ok) return made.state;

  revalidatePath("/store");
  revalidatePath("/store/events");
  revalidatePath("/store/setup");
  revalidatePath("/admin");
  return { status: "created", eventId: made.event.id, name: made.event.name };
}

/**
 * Turns walk-in trading on or off for a store.
 *
 * Switching it off ends the walk-in room immediately rather than letting the
 * current one run out its idle window. A store that flips this switch has
 * decided it is done for now, and leaving a room open behind a switch that
 * says "off" is the kind of disagreement between a control and reality that
 * makes people stop trusting the control.
 *
 * Scheduled events are untouched either way: this governs only what the
 * counter code does when nothing is scheduled.
 */
/**
 * Sets how long before doors a store's boards take Flares.
 *
 * The value arrives from a `<select>`, which is to say from a form, which
 * is to say it is not to be trusted: clamped to the same 0–168 range the
 * database constraint enforces, and whole hours only.
 */
export async function setEarlyBoardAction(formData: FormData): Promise<void> {
  const storeId = text(formData, "storeId");
  const parsed = Number.parseInt(text(formData, "earlyBoardHours"), 10);

  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 168) {
    console.error(`Rejected an early-board window: ${parsed}`);
    return;
  }

  const actor = await authorizeStore(storeId);
  if (!actor) {
    console.error("Rejected an early-board change from an unauthorised viewer.");
    return;
  }

  try {
    await setEarlyBoardHours(storeId, parsed);
  } catch (error) {
    console.error("Could not change the early-board window", error);
    return;
  }

  revalidatePath("/store");
  revalidatePath("/admin");
}

export async function setWalkInAction(formData: FormData): Promise<void> {
  const storeId = text(formData, "storeId");
  const enabled = text(formData, "enabled") === "on";

  const actor = await authorizeStore(storeId);
  if (!actor) {
    console.error("Rejected a walk-in change from an unauthorised viewer.");
    return;
  }

  try {
    await setWalkInEnabled(storeId, enabled);

    if (!enabled) {
      const room = await findOpenWalkInRoom(storeId);
      if (room) await endWalkInRoomWhenLastUsed(room);
    }
  } catch (error) {
    console.error("Could not change walk-in trading", error);
    return;
  }

  revalidatePath("/store");
  revalidatePath("/admin");
}

/**
 * The store's pin, set by someone standing in it: the console's "Use my
 * current location". It is what tells a player who opens cardflare in
 * the store which room to offer them (store-days.ts `storeHere`), and a
 * store imported without coordinates has no other way to get one. Staff
 * only, like every setting here.
 */
export async function saveStoreLocationAction(
  storeId: string,
  latitude: number,
  longitude: number,
): Promise<{ ok: boolean }> {
  const actor = await authorizeStore(storeId);
  if (!actor) return { ok: false };
  const saved = await saveStoreLocation(storeId, latitude, longitude);
  if (saved) {
    revalidatePath("/store");
    revalidatePath("/store/settings");
  }
  return { ok: saved };
}

/**
 * Sets where the store is.
 *
 * Validated against `Intl` rather than a list kept here: the IANA database
 * changes, and the set that matters is the one the runtime will actually
 * format with. The value arrives from a `<select>`, which is to say from a
 * form, which is to say it is not to be trusted.
 *
 * Nothing already stored moves. Events hold instants, and an instant does not
 * depend on the zone it was typed in — only what is typed from now on, and how
 * all of it is displayed, changes.
 */
export async function setStoreTimeZoneAction(formData: FormData): Promise<void> {
  const storeId = text(formData, "storeId");
  const timeZone = text(formData, "timezone");

  const actor = await authorizeStore(storeId);
  if (!actor) {
    console.error("Rejected a timezone change from an unauthorised viewer.");
    return;
  }

  if (!isValidTimeZone(timeZone)) {
    console.error(`Rejected an unknown timezone: ${timeZone}`);
    return;
  }

  try {
    await setStoreTimeZone(storeId, timeZone);
  } catch (error) {
    console.error("Could not change the store timezone", error);
    return;
  }

  revalidatePath("/store");
  revalidatePath("/store/events");
  revalidatePath("/store/setup");
  revalidatePath("/admin");
}

/**
 * Ends the current walk-in session by hand.
 *
 * Not the same as switching walk-in trading off: this clears the board and
 * lets the next person who scans start a fresh room, which is what a store
 * wants when one crowd leaves and another arrives. The switch is what stops
 * rooms opening at all.
 */
export async function endWalkInSessionAction(formData: FormData): Promise<void> {
  const event = await findEventById(text(formData, "eventId"));
  if (!event) return;

  if (event.kind !== "walk_in") {
    console.error("Rejected an attempt to end a scheduled event as a walk-in room.");
    return;
  }

  const actor = await authorizeStore(event.store_id);
  if (!actor) {
    console.error("Rejected a walk-in session end from an unauthorised viewer.");
    return;
  }

  try {
    await endWalkInRoomWhenLastUsed({ id: event.id, startsAt: event.starts_at });
  } catch (error) {
    console.error("Could not end the walk-in session", error);
    return;
  }

  revalidatePath(`/store/events/${event.id}`);
  revalidatePath("/store");
  revalidatePath("/admin");
}

/**
 * Moves an event between draft, open and closed.
 *
 * The event is loaded first so the store it belongs to comes from the
 * database, not the request — otherwise a member of any store could close
 * another store's event by posting its id.
 */
export async function setEventStatusAction(formData: FormData): Promise<void> {
  const id = text(formData, "eventId");
  const status = text(formData, "status") as EventStatus;

  if (!VALID_STATUSES.includes(status)) {
    console.error(`Rejected an unknown event status: ${status}`);
    return;
  }

  const event = await findEventById(id);
  if (!event) return;

  /*
   * The draft/open/closed controls belong to scheduled events only. A walk-in
   * room reopened through this path would have a stale `ends_at` behind it and
   * could collide with the room the resolver has since opened, so a crafted
   * post is refused here rather than relying on the UI not to offer it.
   */
  if (event.kind !== "scheduled") {
    console.error("Rejected a status change on a walk-in room.");
    return;
  }

  /* A cancelled night stays cancelled. The page offers no reopen; a
     crafted post gets the same answer. */
  if (event.cancelled_at) {
    console.error("Rejected a status change on a cancelled night.");
    return;
  }

  const actor = await authorizeStore(event.store_id);
  if (!actor) {
    console.error("Rejected an event status change from an unauthorised viewer.");
    return;
  }

  try {
    await setEventStatus(event.id, status);
  } catch (error) {
    console.error("Could not change the event status", error);
    return;
  }

  // Closing by hand owes the same debts closing by clock pays: no-show
  // Flares expire, and a recurring event creates next week's occurrence.
  if (status === "closed") {
    await settleClosedOccurrences([
      {
        id: event.id,
        storeId: event.store_id,
        name: event.name,
        startsAt: event.starts_at,
        endsAt: event.ends_at,
        repeatWeekly: event.repeat_weekly,
      },
    ]);
  }

  revalidatePath(`/store/events/${event.id}`);
  revalidatePath("/store");
  revalidatePath("/admin");
}
