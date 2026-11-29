/**
 * A graded card on a Flare: which company graded it and what it got.
 *
 * The founder (2026-11-29), on card shows: "card shows have a ton of
 * slabs." Then, weighing it: "i don't want this to be some app for slab
 * ppl who are just collectors." So a slab is one more true fact about a
 * card you have, set from the card itself ("Graded?" under your own
 * card, beside its note), never a step in posting and never a feed of
 * its own. It reads as a small "PSA 10" on the card. No prices.
 *
 * The same shape as a vendor's slab (vendor_inventory, and
 * lib/shows/slab-label.ts): a grader's short name and a 1-10 grade in
 * half steps, or no grade for a case marked Authentic.
 *
 * Free of imports so the app carries a word-for-word twin
 * (mobile/src/slab.ts).
 */

/** The graders offered, most common first. */
export const SLAB_GRADERS = ["PSA", "BGS", "CGC", "SGC", "TAG"] as const;

/** 10 down to 1 in half steps. */
export const SLAB_GRADES: number[] = Array.from(
  { length: 19 },
  (_, index) => 10 - index / 2,
);

export interface Slab {
  grader: string;
  /** Null is a case marked Authentic: real, ungraded. */
  grade: number | null;
}

/** A stored grader and grade as a slab, or null for a raw card. */
export function slabOf(
  grader: string | null | undefined,
  grade: number | string | null | undefined,
): Slab | null {
  if (!grader) return null;
  const value = grade === null || grade === undefined ? null : Number(grade);
  return { grader, grade: value !== null && Number.isFinite(value) ? value : null };
}

/** "PSA 10", "BGS 9.5", "CGC Authentic". */
export function slabTag(slab: Slab | null | undefined): string | null {
  if (!slab) return null;
  return slab.grade === null
    ? `${slab.grader} Authentic`
    : `${slab.grader} ${slab.grade}`;
}

/** A grader and grade the server will store, or null when either is off. */
export function validSlab(grader: unknown, grade: unknown): Slab | null {
  if (typeof grader !== "string") return null;
  if (!(SLAB_GRADERS as readonly string[]).includes(grader)) return null;
  if (grade === null) return { grader, grade: null };
  if (typeof grade !== "number" || !SLAB_GRADES.includes(grade)) return null;
  return { grader, grade };
}
