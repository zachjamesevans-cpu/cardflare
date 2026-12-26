import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { eventUpdateTitle, eventUpdateWhen } from "@/lib/feed/event-update-copy";
import {
  binderPhrase,
  lookingForLine,
  pickupBinderName,
  pickupLine,
} from "@/lib/feed/pickup-copy";

/**
 * The Feed's pickups and store nights (2026-11-29). The founder: "i want
 * people to be able to comment on their friends pickups. like 'chunc
 * added eb05 manga shirahoshi (wont actually say this text itll have a
 * pic of the card) to their PC binder'. then friends can comment like
 * 'omg he finally got it'", and "the feed should show stores events
 * updated (stores can attach a post to it)".
 */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");
const migration = read(
  "supabase/migrations/20261129140000_pickups_and_event_changes.sql",
);

describe("a pickup's words", () => {
  /* 2026-12-25: "Added to PC", the cards are in the row under it. */
  it("names only the binder: Added to PC", () => {
    expect(pickupLine("PC")).toBe("Added to PC");
    expect(pickupLine("Trade binder")).toBe("Added to Trade binder");
    expect(pickupLine("  ")).toBe("Added to a binder");
    expect(pickupBinderName(null)).toBe("a binder");
    expect(binderPhrase(undefined)).toBe("their binder");
    expect(lookingForLine(2)).toBe("2 you're looking for");
  });

  it("is word for word the same in the app", () => {
    expect(read("mobile/src/pickup-copy.ts")).toBe(read("src/lib/feed/pickup-copy.ts"));
    expect(read("mobile/src/event-update-copy.ts")).toBe(
      read("src/lib/feed/event-update-copy.ts"),
    );
  });
});

describe("a pickup is a post", () => {
  it("is one row per player, binder and day, written by the database itself", () => {
    expect(migration).toContain("create table if not exists public.binder_pickups");
    expect(migration).toContain("binder_pickups_one_a_day");
    expect(migration).toContain("after insert on public.binder_cards");
    expect(migration).toContain("after insert on public.player_cards");
    /* A binder write never fails because the Feed could not note it. */
    expect(migration).toMatch(/exception when others then\s*return;/);
    expect(migration).not.toMatch(/\b(drop table|delete from|truncate)\b/i);
  });

  it("only ever shows a public binder's pickup", () => {
    const feed = read("src/lib/feed/pickups.ts");
    expect(feed).toContain("if (!isPublic) return [];");
    const post = read("src/lib/feed/posts.ts");
    expect(post).toContain("if (!isPublic) return null;");
  });

  it("takes hearts and comments by its own id, and the owner hears about it", () => {
    const post = read("src/lib/feed/posts.ts");
    expect(post).toContain(
      "(await storePostContext(postId)) ?? pickupPostContext(postId)",
    );
    expect(post).toContain('context.pickup ? "pickup" : "Flare"');
    expect(read("src/lib/notifications/notify.ts")).toContain(
      "commented on your ${noun}",
    );
  });

  it("is drawn with its art and its thread, on both platforms", () => {
    const web = read("src/components/feed/feed-items.tsx");
    /* The binder leads the row and its name is a link (2026-11-29). */
    expect(web).toContain("{`${PICKUP_LEAD} `}");
    expect(web).toContain("{pickupBinderName(item.binderName)} ›");
    expect(web).not.toMatch(/cards to/);
    expect(web).toContain('size="fill"');
    expect(web).toContain("/binders/${item.binderId}?fresh=");
    expect(web).toMatch(/item\.postId && \(\s*<PostSocial/);
    const app = read("mobile/src/screens/home.tsx");
    expect(app).toContain("<PickupLine");
    expect(app).toContain("onOpenBinder={openPickupBinder(item)}");
    expect(read("mobile/src/pickup-card.tsx")).toContain("<BinderCover");
    expect(app).toContain("<PickupCards");
    expect(read("mobile/src/screens/flare-post.tsx")).toContain(") : post.pickup ? (");
  });

  it("sits in the Following stream by when it happened", () => {
    const feed = read("src/lib/feed/repository.ts");
    expect(feed).toContain(
      "...added.filter((item): item is Timed<AddedItem> => Boolean(item.postedAt)),",
    );
    expect(feed).toContain("...eventUpdates,");
  });
});

describe("store nights", () => {
  it("note their own changes, scheduled nights only", () => {
    expect(migration).toContain("add column if not exists changed_at timestamptz");
    expect(migration).toContain("before update on public.events");
    expect(migration).toContain("new.kind = 'scheduled'");
  });

  it("say what is true now", () => {
    expect(eventUpdateTitle(true, "OP-12 Prerelease")).toBe(
      "Cancelled: OP-12 Prerelease",
    );
    expect(eventUpdateTitle(false, "OP-12 Prerelease")).toBe(
      "Updated: OP-12 Prerelease",
    );
    expect(eventUpdateWhen(true, "2026-12-06T01:00:00Z", "America/Chicago")).toBeNull();
    /* The phone's and the server's date formatters differ on "at" and
       the space before PM, so the words are pinned, not the glue. */
    expect(eventUpdateWhen(false, "2026-12-06T01:00:00Z", "America/Chicago")).toMatch(
      /^Now Saturday, Dec 5(,| at) 7:00\s?PM$/,
    );
  });

  it("are one card each: the store's newest post carries its night", () => {
    const feed = read("src/lib/feed/repository.ts");
    expect(feed).toContain("if (nights.has(post.event.id)) return false;");
    expect(feed).toContain(
      "!(item.nextEventCode && postedNights.has(item.nextEventCode)),",
    );
  });
});

/* "if someone is adding cards to their binder, their really isn't a point
   for it to say they have something im looking for, as that binder is not
   up for trade anyways" (2026-11-29). */
describe("you're looking for, on a pickup", () => {
  it("only on a binder up for trade, and it opens the binder", () => {
    const feed = read("src/lib/feed/pickups.ts");
    expect(feed).toContain(
      "const forTrade = row.binder_id ? Boolean(binder?.for_trade) : true;",
    );
    expect(feed).toContain(
      "const yours = (cardId: string) => forTrade && wanted.has(cardId);",
    );
    expect(read("mobile/src/pickup-card.tsx")).toContain(
      "`${lookingForLine(onYourListCount)} ›`",
    );
    expect(read("src/components/feed/feed-items.tsx")).toContain(
      "{lookingForLine(item.onYourListCount)} ›",
    );
  });
});
