"use client";

import { MapPin } from "lucide-react";
import { useState } from "react";

import { EmberBurst, checkInBurst, type Burst } from "@/components/trades/ember-burst";
import { Spinner } from "@/components/ui/spinner";
import {
  CHECK_IN_AT_STORE,
  CHECK_IN_HINT,
  CHECK_IN_LOCATION_OFF,
  NO_STORE_FOR_CHECK_IN,
} from "@/lib/stores/check-in-copy";
import { checkInAction } from "@/lib/trades/handshake-actions";

/**
 * "Check in at a store" on the website's Rooms page: the browser's own
 * location prompt, from this tap and nowhere else, then the store the
 * position falls inside, and the burst with what it paid. The app
 * checks in from its "You're at ..." banner (mobile/src/youre-here.tsx).
 */
export function CheckInButton() {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [burst, setBurst] = useState<Burst | null>(null);

  const checkIn = () => {
    if (busy) return;
    if (!navigator.geolocation) {
      setNote(CHECK_IN_LOCATION_OFF);
      return;
    }
    setBusy(true);
    setNote(null);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const result = await checkInAction(
          position.coords.latitude,
          position.coords.longitude,
        ).catch(() => null);
        setBusy(false);
        if (!result) {
          setNote("Could not reach cardflare. Try again.");
          return;
        }
        if (!result.ok) {
          setNote(result.message);
          return;
        }
        if (!result.checkIn.store) {
          setNote(NO_STORE_FOR_CHECK_IN);
          return;
        }
        setBurst(
          checkInBurst({
            storeName: result.checkIn.store.name,
            earned: result.checkIn.earned,
            alreadyToday: result.checkIn.alreadyToday,
            ultra: result.checkIn.ultra,
          }),
        );
      },
      () => {
        setBusy(false);
        setNote(CHECK_IN_LOCATION_OFF);
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  };

  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        onClick={checkIn}
        disabled={busy}
        className="inline-flex min-h-10 cursor-pointer items-center gap-2 self-start rounded-full border border-ember/50 bg-ember/10 px-4 text-sm font-semibold text-ember hover:border-ember disabled:cursor-default disabled:opacity-70"
      >
        {busy ? <Spinner /> : <MapPin className="size-4" aria-hidden="true" />}
        {CHECK_IN_AT_STORE}
      </button>
      <p className="text-xs text-text-muted">{note ?? CHECK_IN_HINT}</p>
      {burst && <EmberBurst burst={burst} onDone={() => setBurst(null)} />}
    </div>
  );
}
