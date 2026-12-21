import { unstable_rethrow } from "next/navigation";

/**
 * Calls a Server Action so that a dropped request is an answer, not a crash.
 *
 * A Server Action is a fetch, and a fetch rejects when the phone loses
 * signal, the server times out or the site was deployed mid-tap. Inside
 * `startTransition` that rejection is rethrown while React renders, which
 * swaps the whole page for the error screen: a like in a shop with bad wifi
 * took the Feed with it. This hands back `fallback` instead, so the caller
 * walks the failure path it already has: undo the guess, say "try again".
 *
 * An action that calls `redirect()` also rejects, on purpose: the rejection
 * is how the browser learns it is leaving. Those, and Next's other control
 * errors, are thrown on untouched.
 *
 * Errors thrown on the server are already reported there (instrumentation.ts),
 * so nothing is reported from here.
 */
export async function safeAction<T, F>(
  call: () => Promise<T>,
  fallback: F,
): Promise<T | F> {
  try {
    return await call();
  } catch (error) {
    unstable_rethrow(error);
    return fallback;
  }
}

/** What to say when a request never came back, where nothing better fits. */
export const DROPPED_LINE = "That did not go through. Try again.";
