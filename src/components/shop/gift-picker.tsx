"use client";

import { useRef, useState } from "react";
import { Search } from "lucide-react";

import { PlayerAvatar } from "@/components/players/player-avatar";
import { TextInput } from "@/components/ui/controls";
import { cn } from "@/lib/cn";
import { formatHandle } from "@/lib/players/handle";
import { GIFT_TO } from "@/lib/shop/shop-rules";

/**
 * Choosing who a gift is for. The same search the People page runs
 * (/api/players/search, as players/player-search.tsx calls it), but a
 * row here PICKS the person instead of opening their profile.
 */

export interface GiftPerson {
  playerId: string;
  displayName: string;
  handle: string;
  avatarUrl: string | null;
  frame: string | null;
  ring: string | null;
  aura: string | null;
}

export function GiftPicker({
  picked,
  onPick,
}: {
  picked: GiftPerson | null;
  onPick: (person: GiftPerson | null) => void;
}) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<GiftPerson[] | null>(null);
  const [failed, setFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(0);

  const search = (value: string) => {
    setQuery(value);
    if (timer.current) clearTimeout(timer.current);
    const trimmed = value.trim();
    if (trimmed.length < 2) {
      setFound(null);
      setFailed(false);
      return;
    }
    const request = ++latest.current;
    timer.current = setTimeout(() => {
      void fetch(`/api/players/search?q=${encodeURIComponent(trimmed)}`, {
        cache: "no-store",
      })
        .then(async (response) => {
          if (!response.ok) throw new Error(`${response.status}`);
          const body = (await response.json()) as { players: GiftPerson[] };
          if (latest.current === request) {
            setFound(body.players);
            setFailed(false);
          }
        })
        .catch(() => {
          if (latest.current === request) setFailed(true);
        });
    }, 300);
  };

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-semibold text-text-primary">{GIFT_TO}</p>
      <label className="relative block">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-text-muted"
          aria-hidden="true"
        />
        <TextInput
          value={query}
          onChange={(event) => search(event.target.value)}
          placeholder="Find a player by name or @handle"
          aria-label="Find a player by name or handle"
          className="w-full pl-9"
        />
      </label>
      {failed && (
        <p className="text-sm text-text-muted">
          The search did not go through. Try again in a moment.
        </p>
      )}
      {found && found.length === 0 && !failed && (
        <p className="text-sm text-text-muted">
          Nobody yet. Try their handle instead, or part of either.
        </p>
      )}
      {found && found.length > 0 && (
        <ul className="flex max-h-52 flex-col overflow-y-auto">
          {found.map((person) => {
            const on = picked?.playerId === person.playerId;
            return (
              <li key={person.playerId}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => onPick(on ? null : person)}
                  className={cn(
                    "flex w-full cursor-pointer items-center gap-3 rounded-[var(--radius-control)] px-2 py-2 text-left transition-colors",
                    on ? "bg-accent/10 ring-1 ring-accent" : "hover:bg-elevated",
                  )}
                >
                  <PlayerAvatar
                    displayName={person.displayName}
                    seed={person.playerId}
                    avatarUrl={person.avatarUrl}
                    frame={person.frame}
                    ring={person.ring}
                    aura={person.aura}
                    size="sm"
                  />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-semibold text-text-primary">
                      {person.displayName}
                    </span>
                    <span className="truncate text-xs text-text-muted">
                      {formatHandle(person.handle)}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
