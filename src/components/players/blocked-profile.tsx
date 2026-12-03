"use client";

import { useEffect } from "react";

import { PlayerAvatar } from "@/components/players/player-avatar";
import { BlockProvider, UnblockButton } from "@/components/players/block-controls";
import type { BlockState } from "@/lib/players/safety";

/** The muted line under "You blocked …". The app says the same words. */
export const BLOCKED_LINE = "You won't see each other's posts or messages.";

/**
 * A profile you blocked: nothing of it but who it was and the way back.
 *
 * Build 120 kept the rest of the page around the block, slivers of it
 * past the screen's edges with Unblock underneath. Now it is one
 * centred column read from the top: their picture dimmed, "You blocked
 * <name>", one muted line, Unblock. `min-w-0` and `max-w-full` keep a
 * long name inside the screen rather than widening it. The app's
 * PlayerProfileScreen draws the same block.
 */
export function BlockedProfile({
  playerId,
  displayName,
  avatarUrl,
  initial,
}: {
  playerId: string;
  displayName: string;
  avatarUrl: string | null;
  initial: BlockState;
}) {
  /* From the top: a block taken from the menu re-renders this page in
     place, and the scroll it had would leave the column off-screen. */
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, []);

  return (
    <BlockProvider initial={initial}>
      <div className="flex w-full max-w-full min-w-0 flex-col items-center gap-3 overflow-hidden px-4 py-16 text-center">
        <span className="opacity-40">
          <PlayerAvatar
            displayName={displayName}
            seed={playerId}
            avatarUrl={avatarUrl}
            className="size-20 text-2xl"
          />
        </span>
        <p className="max-w-full text-lg font-bold break-words text-text-primary">
          You blocked {displayName}
        </p>
        <p className="text-sm text-text-muted">{BLOCKED_LINE}</p>
        <UnblockButton playerId={playerId} className="w-full max-w-xs" />
      </div>
    </BlockProvider>
  );
}
