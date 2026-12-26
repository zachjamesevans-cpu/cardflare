"use client";

import { useLayoutEffect, useRef, useState } from "react";

import { MORE } from "@/lib/stores/store-page-copy";

/**
 * The store's own words in its bio, Instagram's way (the minimal pass,
 * 2026-12-24): two lines since 2026-12-25, then "… More" at the end of
 * the second, and a tap opens the rest in place. The app's StoreBio
 * clamps the same two lines with the same word.
 */
export function StoreDescription({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [clipped, setClipped] = useState(false);

  /* Whether two lines hold it, measured once laid out and again
     whenever the width changes. */
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || expanded) return;
    const measure = () => setClipped(node.scrollHeight > node.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [expanded, text]);

  return (
    <div className="relative">
      <p
        ref={ref}
        className={
          expanded
            ? "text-sm leading-[19px] whitespace-pre-line text-text-primary"
            : "line-clamp-2 text-sm leading-[19px] whitespace-pre-line text-text-primary"
        }
      >
        {text}
      </p>
      {clipped && !expanded && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="absolute right-0 bottom-0 cursor-pointer bg-canvas pl-1 text-sm leading-[19px] text-text-secondary before:absolute before:inset-y-0 before:right-full before:w-6 before:bg-gradient-to-r before:from-transparent before:to-canvas hover:text-text-primary focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
        >
          {"… "}
          {MORE}
        </button>
      )}
    </div>
  );
}
