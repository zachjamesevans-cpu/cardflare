"use client";

import { Check, Share2 } from "lucide-react";
import { useState } from "react";

import {
  STORE_ACTION_BASE,
  STORE_ACTION_QUIET,
} from "@/components/stores/store-action-class";
import { buttonStyles } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { SHARE } from "@/lib/stores/store-page-copy";

/** Share a store's page: the phone's share sheet, else the link copied. */
export function StoreShareButton({
  name,
  path,
  size = "default",
}: {
  name: string;
  path: string;
  /** "action": one of the store page's row of three. */
  size?: "default" | "action";
}) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = `${window.location.origin}${path}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: name, text: `${name} on cardflare`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* Dismissed the sheet, or no clipboard: nothing to say. */
    }
  };
  return (
    <button
      type="button"
      onClick={() => void share()}
      className={
        size === "action"
          ? cn(STORE_ACTION_BASE, STORE_ACTION_QUIET)
          : cn(buttonStyles("secondary", "sm"), "cursor-pointer gap-1.5")
      }
    >
      {copied ? (
        <Check className="size-4" aria-hidden />
      ) : (
        <Share2 className="size-4" aria-hidden />
      )}
      {copied ? "Link copied" : SHARE}
    </button>
  );
}
