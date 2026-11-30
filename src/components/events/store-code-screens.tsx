import { AccountPitch } from "@/components/players/account-pitch";
import Link from "next/link";

import { Card } from "@/components/ui/card";
import type { EarlyBoard } from "@/lib/events/schema";
import { AutoJoin } from "@/components/events/auto-join";
import { JoinEventForm } from "./join-event-form";

/** "Wednesday's board is already taking Flares" — the pinned link's payoff. */
function EarlyBoardCard({ board }: { board: EarlyBoard }) {
  const day = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
  }).format(new Date(board.startsAt));

  return (
    <Card className="flex flex-col gap-1 border-accent/30">
      <h2 className="font-semibold text-text-primary">
        {board.name} is taking Flares early
      </h2>
      <p className="text-sm text-text-secondary">
        The board for {day} is already open. Post what you&rsquo;re looking for now, so
        people know what to bring from home.
      </p>
      <Link
        href={`/e/${board.code}`}
        className="text-sm font-medium text-accent underline-offset-4 hover:underline"
      >
        Open {day}&rsquo;s board →
      </Link>
    </Card>
  );
}

/**
 * What a store's counter code shows when it does not lead straight into a
 * busy room.
 *
 * Neither of these is an error, and neither is a 404. The code on the counter
 * is correct in both cases — telling somebody their store's own printed code
 * does not exist would send them to the counter to complain about a sheet that
 * is fine. The store's name is on both screens for exactly that reason: it is
 * the thing that proves the scan worked.
 */

/** Nothing is running, and joining will start it. */
export function StoreLobby({
  storeName,
  code,
  knownAs,
  accountName,
  here = false,
}: {
  storeName: string;
  code: string;
  knownAs?: string | null;
  /** A signed-in account's name, which wins over the session's. */
  accountName?: string | null;
  /** Arrived from the store banner: the phone is in the store. */
  here?: boolean;
}) {
  /* Arrived from the store banner, signed in: no step, opening it is
     joining (AutoJoin). A guest needs a name for the board. Anyone else
     opened the link away from the counter and gets one tap. */
  if (accountName && here) {
    return (
      <Card className="flex flex-col gap-1">
        <p className="text-sm font-medium text-accent">{storeName}</p>
        <AutoJoin code={code} />
      </Card>
    );
  }
  return (
    <>
      <Card className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium text-accent">{storeName}</p>
          <h1 className="text-2xl font-bold tracking-tight text-text-primary">
            Pick a name to trade here
          </h1>
        </div>
        <JoinEventForm
          code={code}
          knownAs={knownAs ?? undefined}
          accountName={accountName ?? undefined}
        />
      </Card>
      {!accountName && <AccountPitch next={`/e/${code}`} variant="join" />}
    </>
  );
}

/** The store has walk-in trading switched off and has no event running. */
export function StoreQuiet({
  storeName,
  earlyBoard,
}: {
  storeName: string;
  earlyBoard?: EarlyBoard | null;
}) {
  return (
    <>
      <Card className="flex flex-col gap-2">
        <p className="text-sm font-medium text-accent">{storeName}</p>
        <h1 className="text-xl font-bold text-text-primary">Not open yet</h1>
        {/* The same two sentences a scheduled room shows before doors, so
            "not open" reads one way however the code was met. */}
        <p className="text-text-secondary">
          The store has not opened this room yet. Scan the code again when it starts.
        </p>
      </Card>

      {earlyBoard && <EarlyBoardCard board={earlyBoard} />}
    </>
  );
}
