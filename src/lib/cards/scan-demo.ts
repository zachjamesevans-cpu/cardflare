import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { readCrops } from "@/lib/cards/page-reader";
import { readPagePhoto } from "@/lib/cards/page-vision";
import type { PocketOutcome } from "@/lib/cards/scan";
import { visionConfigured } from "@/lib/cards/scrydex-vision";

import { SCAN_DEMO_PHOTO, SCAN_DEMO_READY } from "./scan-rules";

/**
 * The sample binder page: one real photo of a real page, shipped with
 * the site, read by the real page scanner, so anyone can watch it work
 * before scanning their own cards (the founder, 2026-11-28: "we need a
 * way for them to demo it, once").
 *
 * It costs Scrydex credits once. The same photo cuts into the same nine
 * pockets every time, and each pocket's answer is kept by its picture's
 * hash (scrydex-vision.ts), so every later run is answered from what was
 * kept. The result is also held here for the life of the server and at
 * the edge for a day.
 *
 * Until SCAN_DEMO_READY (scan-rules.ts), no demo: the scanner does not offer it.
 */

const FILE = join(process.cwd(), "public", SCAN_DEMO_PHOTO);

export function demoAvailable(): boolean {
  return SCAN_DEMO_READY && visionConfigured();
}

export interface DemoScan {
  /** The photo, as the site serves it. */
  photo: string;
  pockets: PocketOutcome[];
}

let held: Promise<DemoScan | null> | null = null;

export function demoScan(): Promise<DemoScan | null> {
  if (!demoAvailable()) return Promise.resolve(null);
  held ??= read().then((result) => {
    /* A failed read is not kept: the next ask tries again. */
    if (!result) held = null;
    return result;
  });
  return held;
}

async function read(): Promise<DemoScan | null> {
  try {
    const bytes = new Uint8Array(await readFile(FILE));
    const vision = await readPagePhoto(bytes);
    if (vision.needsAlignment) {
      console.error("The sample page's pockets were not found");
      return null;
    }
    const outcome = await readCrops(
      vision.pockets.map((pocket) => ({
        slot: pocket.slot,
        bytes: pocket.jpeg,
        mediaType: "image/jpeg" as const,
        looksEmpty: pocket.looksEmpty,
        cardSeen: pocket.cardSeen,
        glare: pocket.glare,
      })),
      { games: [] },
    );
    if (!outcome.ok) return null;
    return { photo: `/${SCAN_DEMO_PHOTO}`, pockets: outcome.pockets };
  } catch (error) {
    console.error(
      "Could not read the sample page",
      error instanceof Error ? error.name : error,
    );
    return null;
  }
}
