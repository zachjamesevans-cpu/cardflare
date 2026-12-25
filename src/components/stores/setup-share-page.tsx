"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Share } from "lucide-react";

import { buttonStyles } from "@/components/ui/button";

/**
 * The finish line's "Share your page": the phone's share sheet where
 * there is one, else the link copied, with the address printed under
 * it so it can be read out or typed. The same order StoreShareButton
 * uses in the page's top row, as a full button.
 */
export function SetupSharePage({
  name,
  url,
  label,
}: {
  name: string;
  /** The page's full address, `<site>/s/<handle>`. */
  url: string;
  label: string;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const share = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: name, text: `${name} on cardflare`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      /* Dismissed the sheet, or no clipboard: the address is on screen. */
    }
  };

  const shown = url.replace(/^https?:\/\//, "");

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <button
        type="button"
        onClick={() => void share()}
        className={buttonStyles("secondary", "md")}
      >
        {copied ? (
          <Check className="size-4 text-accent" aria-hidden="true" />
        ) : (
          <Share className="size-4" aria-hidden="true" />
        )}
        {label}
      </button>
      <p
        aria-live="polite"
        className="truncate font-mono text-xs text-text-muted"
        title={shown}
      >
        {copied ? "Link copied" : shown}
      </p>
    </div>
  );
}
