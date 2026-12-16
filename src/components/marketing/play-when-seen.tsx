"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Mounts its child the first time it scrolls into view.
 *
 * The intro's scenes play once, as they arrive, then hold. On the
 * homepage five of them sit down the page, and mounted at load they
 * would all have finished playing before anybody scrolled to them. So
 * each waits for its own moment. The box keeps its height before and
 * after, so nothing below it moves when a scene draws in.
 */
export function PlayWhenSeen({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const node = box.current;
    /* Every browser the site supports has IntersectionObserver; one
       without it keeps the empty box, which is only a picture. */
    if (!node || seen || typeof IntersectionObserver === "undefined") return;
    const watcher = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setSeen(true);
          watcher.disconnect();
        }
      },
      { rootMargin: "0px 0px -15% 0px" },
    );
    watcher.observe(node);
    return () => watcher.disconnect();
  }, [seen]);

  return (
    <div ref={box} className={className}>
      {seen ? children : null}
    </div>
  );
}
