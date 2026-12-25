"use client";

import { useState, useTransition } from "react";
import { Check, Loader2, Plus } from "lucide-react";

import { followButtonClass } from "@/components/players/follow-styles";
import {
  STORE_ACTION_BASE,
  STORE_ACTION_FILLED,
  STORE_ACTION_QUIET,
} from "@/components/stores/store-action-class";
import { cn } from "@/lib/cn";
import { followStoreAction, unfollowStoreAction } from "@/lib/players/local-actions";

/**
 * Follow, or Following: one button, the same words on both platforms.
 *
 * Flips the moment it is tapped and settles on what the server says,
 * so a tap at a counter on bad wifi reads as done rather than stuck.
 * If the write fails the label goes back to the truth. Rendered only
 * for a signed-in player; everyone else gets a Follow link to sign-up
 * from the page instead, because a button that cannot work is a lie.
 *
 * It wears the player Follow button's class, because following a shop
 * and following a person are the same act with a different row behind
 * it, and two looks for one word read as two features.
 */
export function FollowStoreButton({
  storeId,
  initial,
  code,
  size = "default",
  className,
}: {
  storeId: string;
  /** Whether the player already follows this store. */
  initial: boolean;
  /** The room this sits in, when it does, so the room repaints too. */
  code?: string;
  /**
   * "action": the store page's action row (2026-12-24), filled lime
   * while you do not follow, a quiet Following with a check after it once
   * you do. The app's FollowStoreButton size="action" is the same.
   */
  size?: "default" | "action";
  className?: string;
}) {
  const [following, setFollowing] = useState(initial);
  const [pending, startTransition] = useTransition();

  const toggle = () => {
    if (pending) return;
    const next = !following;
    setFollowing(next);
    startTransition(async () => {
      try {
        const result = next
          ? await followStoreAction(storeId, code)
          : await unfollowStoreAction(storeId, code);
        setFollowing(result.following);
      } catch {
        setFollowing(!next);
      }
    });
  };

  const Icon = pending ? Loader2 : following ? Check : Plus;

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={following}
      className={
        size === "action"
          ? cn(
              STORE_ACTION_BASE,
              following ? STORE_ACTION_QUIET : STORE_ACTION_FILLED,
              className,
            )
          : followButtonClass(following, className)
      }
    >
      {size === "action" ? (
        <>
          {/* A word alone, then a check once you follow: it flips on the
              tap, with no spinner while the server agrees (the app's). */}
          {following ? "Following" : "Follow"}
          {following && <Check className="size-[15px]" aria-hidden="true" />}
        </>
      ) : (
        <>
          <Icon
            className={cn("size-4", pending && "animate-spin")}
            aria-hidden="true"
          />
          {following ? "Following" : "Follow"}
        </>
      )}
    </button>
  );
}
