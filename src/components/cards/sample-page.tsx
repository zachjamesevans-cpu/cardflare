"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { isRenderableImageUrl } from "@/lib/cards/images";
import type { PocketOutcome } from "@/lib/cards/scan";
import {
  SAMPLE_LINE,
  SAMPLE_PAGE,
  SAMPLE_READING,
  sampleMatchedLine,
  SCAN_AGAIN,
  SCAN_REFUSALS,
} from "@/lib/cards/scan-rules";
import { cn } from "@/lib/cn";

/**
 * "Try a sample page": a real binder page, read by the real scanner
 * (src/lib/cards/scan-demo.ts), its nine pockets shown as the check
 * shows them. Costs nothing: the answer is the same for everybody and
 * kept. The app draws the same (mobile/src/sample-page.tsx).
 */
type Demo = { photo: string; pockets: PocketOutcome[] };

const RING: Record<string, string> = {
  matched: "ring-accent",
  ambiguous: "ring-warning",
  unrecognized: "ring-danger",
  empty: "ring-border",
};

export function SamplePage({
  imagesEnabled,
  action,
}: {
  imagesEnabled: boolean;
  /** "Scan your own card", or nothing when the free scans are gone. */
  action: { label: string; onPress: () => void } | null;
}) {
  const [demo, setDemo] = useState<Demo | null | "failed">(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    fetch("/api/v1/cards/scan/demo")
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { demo?: Demo } | null) => {
        if (live) setDemo(body?.demo ?? "failed");
      })
      .catch(() => {
        if (live) setDemo("failed");
      });
    return () => {
      live = false;
    };
  }, [attempt]);

  if (demo === null) {
    return (
      <div
        role="status"
        className="flex flex-1 flex-col items-center justify-center gap-3"
      >
        <Spinner size="lg" />
        <p className="text-sm text-text-secondary">{SAMPLE_READING}</p>
      </div>
    );
  }
  if (demo === "failed") {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4">
        <p role="alert" className="max-w-xs text-base text-text-primary">
          {SCAN_REFUSALS.unavailable}
        </p>
        <Button
          type="button"
          variant="secondary"
          onClick={() => setAttempt((n) => n + 1)}
        >
          {SCAN_AGAIN}
        </Button>
      </div>
    );
  }

  const cards = demo.pockets.filter((pocket) => pocket.status !== "empty");
  const matched = cards.filter((pocket) => pocket.status === "matched").length;
  return (
    <div className="flex w-full flex-col items-center gap-4">
      <h2 className="text-xl font-bold text-text-primary">{SAMPLE_PAGE}</h2>
      {/* eslint-disable-next-line @next/next/no-img-element -- our own static photo, shown as taken */}
      <img
        src={demo.photo}
        alt="A binder page of nine cards"
        className="w-full max-w-60 rounded-[var(--radius-card)]"
      />
      <p className="text-sm font-semibold text-text-primary">
        {sampleMatchedLine(matched, cards.length)}
      </p>
      <ol className="grid w-full grid-cols-3 gap-2.5">
        {demo.pockets.map((pocket) => {
          const match = pocket.state === "found" ? pocket.matches[0] : null;
          const printing =
            match?.card.printings.find((p) => p.id === match.printingId) ??
            match?.card.printings[0];
          const image =
            imagesEnabled && isRenderableImageUrl(printing?.imageUrl)
              ? printing?.imageUrl
              : null;
          return (
            <li key={pocket.slot} className="flex flex-col items-center gap-1">
              <div
                className={cn(
                  "flex aspect-[5/7] w-full items-center justify-center overflow-hidden rounded-md bg-elevated ring-2",
                  RING[pocket.status ?? "empty"],
                )}
              >
                {image ? (
                  // eslint-disable-next-line @next/next/no-img-element -- card art from the catalogue's hosts
                  <img src={image} alt="" className="size-full object-cover" />
                ) : (
                  <span className="px-1 text-xs text-text-muted">
                    {pocket.position}
                  </span>
                )}
              </div>
              <span className="line-clamp-1 text-xs text-text-secondary">
                {match ? match.card.exactName : "—"}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="max-w-xs text-xs text-text-muted">{SAMPLE_LINE}</p>
      {action && (
        <Button type="button" onClick={action.onPress}>
          {action.label}
        </Button>
      )}
    </div>
  );
}
