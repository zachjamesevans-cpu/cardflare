import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { SLAB_GRADES, slabOf, slabTag, validSlab } from "@/lib/flares/slab";

/**
 * A graded card on a Flare (2026-11-29). The founder: "card shows have a
 * ton of slabs", then "i don't want this to be some app for slab ppl who
 * are just collectors." So these pin a small thing staying small: a
 * grade on a card you have, set from the card itself, shown as "PSA 10",
 * the same on the website and the app.
 */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

describe("the slab itself", () => {
  it("reads as the label on the case", () => {
    expect(slabTag({ grader: "PSA", grade: 10 })).toBe("PSA 10");
    expect(slabTag({ grader: "BGS", grade: 9.5 })).toBe("BGS 9.5");
    expect(slabTag({ grader: "CGC", grade: null })).toBe("CGC Authentic");
    expect(slabTag(null)).toBeNull();
  });

  it("turns stored columns into a slab, and a raw card into nothing", () => {
    expect(slabOf("PSA", 10)).toEqual({ grader: "PSA", grade: 10 });
    /* numeric can arrive as text. */
    expect(slabOf("BGS", "9.5")).toEqual({ grader: "BGS", grade: 9.5 });
    expect(slabOf("CGC", null)).toEqual({ grader: "CGC", grade: null });
    expect(slabOf(null, null)).toBeNull();
  });

  it("offers 10 down to 1 in half steps", () => {
    expect(SLAB_GRADES[0]).toBe(10);
    expect(SLAB_GRADES.at(-1)).toBe(1);
    expect(SLAB_GRADES).toHaveLength(19);
  });

  it("stores only a listed grader and a real grade", () => {
    expect(validSlab("PSA", 10)).toEqual({ grader: "PSA", grade: 10 });
    expect(validSlab("TAG", null)).toEqual({ grader: "TAG", grade: null });
    expect(validSlab("psa", 10)).toBeNull();
    expect(validSlab("ACME", 10)).toBeNull();
    expect(validSlab("PSA", 9.3)).toBeNull();
    expect(validSlab("PSA", 11)).toBeNull();
    expect(validSlab("PSA", "10")).toBeNull();
  });

  it("is word for word the same module in the app", () => {
    expect(read("mobile/src/slab.ts")).toBe(read("src/lib/flares/slab.ts"));
  });
});

describe("where it lives", () => {
  it("is two quiet columns, on a card you have only", () => {
    const sql = read("supabase/migrations/20261129100000_flare_slabs.sql");
    expect(sql).toContain("add column if not exists grader text");
    expect(sql).toContain("add column if not exists grade numeric(3, 1)");
    expect(sql).toContain("check (grader is null or intent = 'showcase')");
    expect(sql).toContain("check (grade is null or grader is not null)");
    expect(sql).not.toMatch(/\b(drop|delete|update)\b/i);
  });

  it("is set from the card, by its owner, and never on a want", () => {
    const server = read("src/lib/flares/slab-server.ts");
    expect(server).toContain(
      'if (owner !== playerId) return { ok: false, reason: "not-yours" }',
    );
    expect(server).toContain('if (flare.intent !== "showcase")');
    expect(read("src/app/api/v1/posts/[postId]/route.ts")).toContain(
      'action: z.literal("set-card-slab")',
    );
  });

  it("never touches posting: the composer and publish know nothing of it", () => {
    for (const path of [
      "src/lib/flares/publish.ts",
      "src/app/api/v1/flares/publish/route.ts",
      "src/components/flares/flare-composer.tsx",
      "mobile/src/screens/flare-composer.tsx",
    ]) {
      expect(read(path), path).not.toMatch(/\bslab|grader\b/i);
    }
  });

  it("is read by the Feed wherever a card's note is", () => {
    const feed = read("src/lib/feed/repository.ts");
    expect(feed.match(/card_note, grader, grade/g)?.length).toBe(4);
    expect(read("src/lib/feed/posts.ts")).toContain("card_note, grader, grade");
  });
});

describe("both platforms say it the same way", () => {
  const web = read("src/components/cards/card-image-zoom.tsx");
  const app = read("mobile/src/ui.tsx");

  it("opens with Graded? and changes with Edit grade", () => {
    for (const source of [web, app]) {
      expect(source).toContain('"Graded?"');
      expect(source).toContain('"Edit grade"');
      expect(source).toContain("Not graded");
      expect(source).toContain("Authentic");
    }
  });

  it("offers the editor only on your own card on offer", () => {
    expect(read("src/components/feed/flare-feed-card.tsx")).toMatch(
      /slabEdit:\s*!preview && item\.yours && direction === "showcase"/,
    );
    expect(read("src/components/feed/flare-feed-card-compact.tsx")).toContain(
      "slabEdit: item.yours && offering",
    );
    expect(read("mobile/src/flare-deck-pager.tsx")).toContain(
      "offering && post?.yours && card.flareId",
    );
  });

  it("tags the tile in the corner the copies count leaves free", () => {
    expect(read("src/components/feed/feed-tile.tsx")).toContain(
      "absolute top-1 right-1",
    );
    expect(read("mobile/src/slab-tag.tsx")).toMatch(/top: 4,\s*right: 4/);
    for (const path of [
      "mobile/src/card-rail.tsx",
      "mobile/src/flare-feed-card-compact.tsx",
      "mobile/src/flare-deck-pager.tsx",
    ]) {
      expect(read(path), path).toContain("<SlabTag slab={card.slab} />");
    }
  });
});
