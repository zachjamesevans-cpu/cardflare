"use client";

import { useState } from "react";
import { LocateFixed, Loader2 } from "lucide-react";

import { setFound, useFound } from "@/components/stores/store-here-state";
import { buttonStyles } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { storeHereAction } from "@/lib/events/store-day-actions";
import {
  FIND_MY_STORE,
  LOCATION_DENIED,
  NO_STORE_HERE,
} from "@/lib/events/store-day-rules";

/**
 * Find the store I'm in: the website's half of "you're here".
 *
 * The app offers the room when it opens at a store, if the phone has
 * already said it may know where it is. A browser cannot be asked
 * without a prompt, so on the website it is a button, and the position
 * is read only on the tap, sent once, and never kept. A store found is
 * the banner at the top of Rooms (StoreBanner), the same one the app
 * shows, its Open trade room going to the counter's own door. Joining
 * is always a tap.
 */
export function FindMyStore() {
  const [looking, setLooking] = useState(false);
  const found = useFound();
  const [line, setLine] = useState<string | null>(null);

  const find = () => {
    if (looking) return;
    setLine(null);
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setLine(LOCATION_DENIED);
      return;
    }
    setLooking(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        storeHereAction(position.coords.latitude, position.coords.longitude)
          .then((store) => {
            if (store)
              setFound({
                store,
                latitude: position.coords.latitude,
                longitude: position.coords.longitude,
              });
            else setLine(NO_STORE_HERE);
          })
          .catch(() => setLine(NO_STORE_HERE))
          .finally(() => setLooking(false));
      },
      () => {
        setLooking(false);
        setLine(LOCATION_DENIED);
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
    );
  };

  /* The banner at the top of Rooms has it now. */
  if (found) return null;

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={find}
        disabled={looking}
        className={cn(buttonStyles("ghost", "sm"), "self-start")}
      >
        {looking ? (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <LocateFixed className="size-4" aria-hidden="true" />
        )}
        {FIND_MY_STORE}
      </button>
      {line && (
        <p role="status" className="text-xs text-text-secondary">
          {line}
        </p>
      )}
    </div>
  );
}
