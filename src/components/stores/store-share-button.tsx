"use client";

import { Check, Share } from "lucide-react";
import { useState } from "react";

import { HEADER_BUTTON, HEADER_ICON } from "@/components/ui/header-button";
import { SHARE_PROFILE } from "@/lib/stores/store-page-copy";

/**
 * Share a store's page: the phone's share sheet, else the link copied.
 * An icon in the page's top row (the minimal pass, 2026-12-24), where
 * the app keeps share-outline in its bar.
 */
export function StoreShareButton({ name, path }: { name: string; path: string }) {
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
      aria-label={copied ? "Link copied" : SHARE_PROFILE}
      title={copied ? "Link copied" : SHARE_PROFILE}
      className={HEADER_BUTTON}
    >
      {copied ? (
        <Check className={HEADER_ICON} aria-hidden="true" />
      ) : (
        <Share className={HEADER_ICON} aria-hidden="true" />
      )}
    </button>
  );
}
