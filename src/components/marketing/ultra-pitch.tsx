import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

/**
 * The pieces the two tier pitches, /ultra and /max, are built from.
 *
 * Headings match the homepage's scale (text-3xl up to text-5xl, tight,
 * balanced) so a store owner who arrives from the Ultra band does not
 * feel they changed sites.
 */

export function PitchHeading({
  id,
  eyebrow,
  title,
  description,
  align = "center",
  className,
}: {
  id: string;
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  align?: "center" | "left";
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-4",
        align === "center" ? "items-center text-center" : "items-start text-left",
        className,
      )}
    >
      {eyebrow && (
        <p className="text-xs font-semibold tracking-[0.18em] text-accent uppercase">
          {eyebrow}
        </p>
      )}
      <h2
        id={id}
        className="max-w-3xl text-3xl font-bold tracking-tight text-balance text-text-primary sm:text-4xl lg:text-5xl"
      >
        {title}
      </h2>
      {description && (
        <p className="max-w-2xl text-base leading-relaxed text-pretty text-text-secondary sm:text-lg">
          {description}
        </p>
      )}
    </div>
  );
}

export interface Point {
  icon: LucideIcon;
  title: string;
  body: string;
}

/**
 * A row of short points: icon beside the words, a rule above each.
 * Lighter than a grid of cards, so a section reads in one pass and a
 * phone does not scroll through three boxes to get past it.
 */
export function PointRow({
  items,
  columns = 3,
  className,
}: {
  items: readonly Point[];
  columns?: 2 | 3;
  className?: string;
}) {
  return (
    <ul
      className={cn(
        "grid gap-x-8 gap-y-6",
        columns === 3 ? "md:grid-cols-3" : "md:grid-cols-2",
        className,
      )}
    >
      {items.map((item) => (
        <li key={item.title} className="flex gap-4 border-t border-border pt-5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-accent/30 bg-accent/10">
            <item.icon className="size-5 text-accent" aria-hidden="true" />
          </span>
          <div className="flex min-w-0 flex-col gap-1.5">
            <h3 className="text-lg leading-snug font-semibold text-text-primary">
              {item.title}
            </h3>
            <p className="leading-relaxed text-text-secondary">{item.body}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function FaqList({ items }: { items: readonly { q: string; a: string }[] }) {
  return (
    <dl className="mx-auto mt-10 grid w-full max-w-4xl gap-x-10 gap-y-8 sm:grid-cols-2">
      {items.map((item) => (
        <div key={item.q} className="flex flex-col gap-2">
          <dt className="font-semibold text-text-primary">{item.q}</dt>
          <dd className="text-sm leading-relaxed text-text-secondary">{item.a}</dd>
        </div>
      ))}
    </dl>
  );
}
