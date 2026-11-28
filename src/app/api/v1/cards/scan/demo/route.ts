import { LIMITS, tooMany } from "@/lib/api/throttle";
import { demoScan } from "@/lib/cards/scan-demo";
import { clientKey } from "@/lib/request-context";

export const dynamic = "force-dynamic";

/**
 * The sample binder page, read (src/lib/cards/scan-demo.ts): the same
 * answer for everybody, so it is public, kept at the edge a day, and
 * costs no Scrydex credits after its first read. 404 when there is no
 * sample photo on this deploy.
 */
export async function GET(): Promise<Response> {
  const limited = tooMany(
    `scan-demo:${await clientKey()}`,
    LIMITS.search.limit,
    LIMITS.search.windowMs,
  );
  if (limited) return limited;

  const demo = await demoScan();
  if (!demo) return Response.json({ error: "no-demo" }, { status: 404 });
  return Response.json(
    { demo },
    {
      headers: {
        "cache-control": "public, s-maxage=86400, stale-while-revalidate=86400",
      },
    },
  );
}
