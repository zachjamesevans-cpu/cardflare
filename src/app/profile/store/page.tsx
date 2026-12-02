import { redirect } from "next/navigation";

/**
 * The old Embers store. The shop has its own page now (2026-12-03),
 * rebuilt like Discord's: /shop.
 */
export default function EmberStorePage() {
  redirect("/shop");
}
