import { useEffect, useState } from "react";

import { checkHandle, type HandleAvailability } from "./api";
import { HANDLE_MIN } from "./handle";

/**
 * "Is @zach free?", asked live while a sign-up form is typed: shared by
 * the welcome's form and the sign-up redesign (lab/sign-up-v2.tsx).
 * Debounced 400ms, asked only of handles long enough to be one, and a
 * stale answer can never show under a newer handle. The server still
 * decides at sign-up; this is advice. A failed ask is "unknown", never
 * "available".
 */
export type HandleStatus = "idle" | "checking" | HandleAvailability;

export function useHandleAvailability(handle: string): HandleStatus {
  const tooShort = handle.length < HANDLE_MIN;

  /* The last answer, held WITH the handle that produced it, so "still
     checking" is derived rather than tracked — the website's exact
     shape, and the reason a stale answer can never be pinned under a
     fresher handle than the one it was asked about. */
  const [settled, setSettled] = useState<{
    handle: string;
    verdict: HandleAvailability;
  } | null>(null);

  useEffect(() => {
    if (tooShort) return;

    let current = true;
    const timer = setTimeout(() => {
      void checkHandle(handle).then((verdict) => {
        if (current) setSettled({ handle, verdict });
      });
    }, 400);

    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [handle, tooShort]);

  return tooShort ? "idle" : settled?.handle === handle ? settled.verdict : "checking";
}

