"use client";

import { useSyncExternalStore } from "react";

import type { StoreHere } from "@/lib/events/store-days";

/**
 * The store this browser is standing in, shared between the banner at
 * the top of Rooms and "Find the store I'm in" lower down, so a found
 * store is one banner wherever the finding happened. With the position
 * that found it, which the check-in sends once and nothing keeps.
 */
export type Found = {
  store: StoreHere;
  latitude: number;
  longitude: number;
};

let found: Found | null = null;
const listeners = new Set<() => void>();

export function setFound(next: Found | null): void {
  found = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useFound(): Found | null {
  return useSyncExternalStore(
    subscribe,
    () => found,
    () => null,
  );
}

/** storeId -> the day it was waved off, as the app keeps it. */
const DISMISSED_KEY = "cf_store_here_dismissed";

function today(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function dismissedToday(storeId: string): boolean {
  try {
    const raw = window.localStorage.getItem(DISMISSED_KEY);
    const kept = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    return kept[storeId] === today();
  } catch {
    return false;
  }
}

export function dismissForToday(storeId: string): void {
  try {
    window.localStorage.setItem(DISMISSED_KEY, JSON.stringify({ [storeId]: today() }));
  } catch {
    /* Gone for this visit; a reload may offer it once more. */
  }
}
