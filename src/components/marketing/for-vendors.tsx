import { Gem, MapPin, Package, Tent } from "lucide-react";

import type { Point } from "@/components/marketing/ultra-pitch";

/** What Max does for a vendor, as the /max page lists it. */

export const VENDOR_BENEFITS: readonly Point[] = [
  {
    icon: Package,
    title: "Upload before the show",
    body: "List what you're bringing from your dashboard, raw singles and graded slabs alike (PSA, BGS or CGC), so your inventory is searchable the moment the doors open.",
  },
  {
    icon: MapPin,
    title: "The sale finds you",
    body: "Attendees search the show the moment they arrive and get your booth number, instead of asking every vendor in the hall whether they have it.",
  },
  {
    icon: Gem,
    title: "Slabs sell as slabs",
    body: "A PSA 10 and a BGS 9.5 are two different reasons to cross a hall. Buyers see the grader and grade on every result, best grade first.",
  },
  {
    icon: Tent,
    title: "One weekend at a time",
    body: "Claim your booth for each show and move it if the floor plan changes. Leave a show and your stock disappears from it, while your list stays ready for the next one.",
  },
];
