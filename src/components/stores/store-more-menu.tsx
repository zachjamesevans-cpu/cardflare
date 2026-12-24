"use client";

import { Home } from "lucide-react";
import { useState, useTransition } from "react";

import { DotsMenu, type MenuItem } from "@/components/ui/menu";
import { homeStoreAction } from "@/lib/players/home-store-actions";
import {
  MAKE_HOME_STORE,
  MORE_ACTIONS,
  REMOVE_HOME_STORE,
} from "@/lib/stores/store-page-copy";

/**
 * The three dots in a store page's top row (the minimal pass,
 * 2026-12-24): only what this viewer can do here. Today that is your
 * home store, apart from following and yours alone, for a signed-in
 * player on a claimed store. With nothing to offer there are no dots
 * (DotsMenu draws nothing for an empty list). The app's ActionSheet
 * behind its bar's ellipsis holds the same item with the same words.
 */
export function StoreMoreMenu({
  storeId,
  homeable,
  initialHome,
}: {
  storeId: string;
  /** Signed in, on a claimed store: home store is offered. */
  homeable: boolean;
  /** Whether this is already your home store. */
  initialHome: boolean;
}) {
  const [home, setHome] = useState(initialHome);
  const [pending, startTransition] = useTransition();

  /* Flipped on the tap and settled on the server's answer. */
  const toggleHome = () => {
    if (pending) return;
    const next = !home;
    setHome(next);
    startTransition(async () => {
      try {
        const answer = await homeStoreAction(storeId, next);
        setHome(answer.home);
      } catch {
        setHome(!next);
      }
    });
  };

  const items: MenuItem[] = [];
  if (homeable) {
    items.push({
      key: "home",
      label: home ? REMOVE_HOME_STORE : MAKE_HOME_STORE,
      icon: <Home className={home ? "fill-current" : undefined} />,
      onSelect: toggleHome,
    });
  }

  return <DotsMenu items={items} label={MORE_ACTIONS} header />;
}
