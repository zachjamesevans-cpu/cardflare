"use client";

import { CalendarDays, GalleryVerticalEnd, Info, Megaphone } from "lucide-react";
import type { ReactNode } from "react";

import { ProfileTabs, type CustomTab } from "@/components/players/profile-tabs";
import { STORE_TABS, type StoreTab } from "@/lib/stores/store-page-copy";

const ICONS: Record<StoreTab, CustomTab["icon"]> = {
  posts: Megaphone,
  events: CalendarDays,
  showcase: GalleryVerticalEnd,
  about: Info,
};

/**
 * A store's Posts · Events · Showcase · About on the profile's own strip, swiped or
 * tapped between (2026-12-01): "should be the exact same style as the
 * tabs are in profiles and can be swiped between". The app's store page
 * uses the app's ProfileTabs the same way.
 */
export function StorePageTabs({
  initial,
  first,
  panes,
}: {
  initial: StoreTab;
  /** The tab that leaves the address clean: Posts, or Events with none. */
  first: StoreTab;
  panes: Record<StoreTab, ReactNode>;
}) {
  return (
    <ProfileTabs
      yours={false}
      initial={initial}
      panes={panes}
      custom={STORE_TABS.map((tab) => ({
        key: tab.id,
        label: tab.label,
        icon: ICONS[tab.id],
      }))}
      defaultTab={first}
      listLabel="This store"
    />
  );
}
