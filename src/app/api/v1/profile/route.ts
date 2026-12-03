import { forOldBuild } from "@/app/api/v1/binders/_shared";
import { absoluteImageUrls } from "@/lib/api/absolute";
import { z } from "zod";

import { apiPlayer, badRequest, forgetApiPlayer, unauthorized } from "@/lib/api/auth";
import { readJsonPayload } from "@/lib/api/payload";
import { resolveEquipped, wardrobeFor } from "@/lib/players/cosmetics";
import { checkMilestones } from "@/lib/players/milestones";
import {
  addToShowcase,
  dressAllShowcase,
  dressShowcaseCard,
  dressShowcaseKind,
  dressWholeShowcase,
  moveShowcaseCard,
  markOnboarded,
  needsSetup,
  ownProfile,
  removeFromShowcase,
  SHOWCASE_LIMIT,
  setAbout,
  setDisplayName,
  setHandle,
  setIdentity,
  setShowcaseNote,
  SHOWCASE_NOTE_MAX,
} from "@/lib/players/profile";
import { handleSeedFrom } from "@/lib/players/handle";
import { CARD_DRESS_KINDS } from "@/lib/players/showcase-dress";
import { handleSchema } from "@/lib/players/handle-schema";
import { buyCosmetic } from "@/lib/players/cosmetics";
import { avatarWearFor, dressedEquipsFor } from "@/lib/players/equips";
import type { CosmeticArtFile } from "@/lib/players/art-files";
import { aboutSchema, displayNameSchema } from "@/lib/players/profile-schema";
import { profileStats } from "@/lib/players/stats";
import { siteUrl } from "@/lib/site";
import { tierAllows } from "@/lib/tiers";
import { subscriptionForPlayer } from "@/lib/billing/repository";
import { huntLimitFor } from "@/lib/players/hunts";
import { autoPostFor, setAutoPost } from "@/lib/events/auto-post";
import { setShowInRooms } from "@/lib/stores/room-presence";
import { feedViewFor, setFeedView } from "@/lib/feed/view-settings";
import { feedViewFrom } from "@/lib/feed/views";

export const dynamic = "force-dynamic";

/**
 * Art the phone can actually fetch.
 *
 * Seeded art ships in the repo and is stored as "/cosmetics/x.svg",
 * which resolves for a browser sitting on the site and to nothing at
 * all for a native client. The same rule the avatars follow.
 */
function absoluteArt(art: CosmeticArtFile | null): CosmeticArtFile | null {
  if (!art) return null;
  return art.url.startsWith("/") ? { ...art, url: `${siteUrl()}${art.url}` } : art;
}

/**
 * The app's Profile tab, in one request each way.
 *
 * The same lib calls the website's `/profile` page makes, so the two
 * clients can never disagree about what a profile contains — the rule
 * `/me` already follows.
 *
 * The balance is in the GET response, and safely so: this endpoint only
 * ever answers for the authenticated player, resolved from the bearer
 * token. There is deliberately no way to ask it about anybody else —
 * looking at another player's profile is a website surface for now
 * (`/p/<id>`, which reads through `publicProfile` and therefore returns
 * a shape with no balance field in it at all), and the app will get its
 * own screen rather than a query parameter bolted onto this one.
 *
 * Avatars are deliberately NOT uploadable here. A multipart upload from
 * a native client is a different transport with a different failure mode,
 * and the app's writes already ride in a header rather than a body
 * because of what the proxy does to POST payloads. Picture changes go
 * through the website for now, and the app says so rather than offering
 * a button that fails.
 */
export async function GET(request: Request): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();

  /* Milestones newly reached are paid when the profile is opened, so a
     reward arrives without a trip to the shop; before the profile is
     read, so the balance below includes it. */
  await checkMilestones(player.playerId).catch(() => null);

  const profile = await ownProfile(player.playerId);
  if (!profile) return Response.json({ error: "not-found" }, { status: 404 });

  const [wardrobe, worn, wearing, equips, stats, subscription] = await Promise.all([
    wardrobeFor(
      player.playerId,
      { earned: profile.embersEarned, balance: profile.embersBalance },
      profile.equipped,
    ),
    resolveEquipped(profile.equipped),
    avatarWearFor([player.playerId]),
    dressedEquipsFor(player.playerId),
    profileStats(player.playerId),
    subscriptionForPlayer(player.playerId),
  ]);

  const wear = wearing.get(player.playerId);

  return Response.json({
    profile: {
      playerId: profile.playerId,
      displayName: profile.displayName,
      handle: profile.handle,
      bio: profile.bio,
      pronouns: profile.pronouns,
      /*
       * Absolute, because a native client has no origin to resolve
       * "/api/avatars/..." against. The website gets the relative form
       * from the same lib call; only the envelope differs.
       */
      avatarUrl: profile.avatarUrl?.startsWith("/")
        ? `${siteUrl()}${profile.avatarUrl}`
        : profile.avatarUrl,
      coverUrl: profile.coverUrl?.startsWith("/")
        ? `${siteUrl()}${profile.coverUrl}`
        : profile.coverUrl,
      embersEarned: profile.embersEarned,
      embersBalance: profile.embersBalance,
      /*
       * The tier, so the app can draw locks and the Pro screen honestly.
       * Public on the website's profiles already; not a secret here.
       */
      tier: profile.tier,
      pro: tierAllows(profile.tier, "cosmetics"),
      /* GIF pictures, separate from cosmetics: open to everyone while
         Pro is not on sale (src/lib/billing/pro-enabled.ts). */
      animatedAvatar: tierAllows(profile.tier, "animatedAvatar"),
      /*
       * The Pro screen's "Renews 12 Nov" (or "Ends", once cancelled) and
       * where it is managed: Apple's subscription page for an app
       * purchase, the website's billing for a Stripe one. Only this
       * player's own row, on their own profile; null with no
       * subscription, and absent from an older server.
       */
      subscription: subscription
        ? {
            source: subscription.source,
            renewsAt: subscription.current_period_end,
            cancelAtPeriodEnd: subscription.cancel_at_period_end,
          }
        : null,
      /* The stores that named them an organizer: the TO chip. */
      organizerAt: profile.organizerAt,
      binders: absoluteImageUrls(profile.binders.map(forOldBuild)),
      flares: absoluteImageUrls(profile.flares),
      /* How they want the Feed drawn. Sent with the profile because the
         settings screen lives here and the Feed asks the same answer. */
      feedView: await feedViewFor(player.playerId),
      autoPostFlares: await autoPostFor(player.playerId),
      equipped: worn,
      /*
       * The worn profile border and avatar effect, and the files
       * behind them. The app draws these itself now rather than
       * carrying them unused: one WebView with scripting off is the
       * native answer to the website's `<img>` and sandboxed frame.
       */
      wear: {
        ring: wear?.ring ?? null,
        aura: wear?.aura ?? null,
        ringArt: absoluteArt(wear?.ringArt ?? null),
        auraArt: absoluteArt(wear?.auraArt ?? null),
      },
      /*
       * EVERY CATALOGUE SLOT, not just the two the avatar draws.
       *
       * The app was sent `frame`, `holo` and `effect` - the nine legacy
       * frames and four legacy holos - plus the worn ring and aura, and
       * nothing else. So a player who had bought one of the 43 card
       * borders, or a nameplate, or a showcase background, wore it on
       * the website and wore nothing in the app, and no amount of
       * drawing code in the app could have fixed that: the slug never
       * left the server.
       *
       * Sent whole rather than slot by slot as each one learns to draw,
       * so the app side of a family is one round of work instead of two
       * and a deploy in between.
       */
      equips,
      showcase: profile.showcase,
      showcaseLimit: SHOWCASE_LIMIT,
      /* The named sets they are looking for, and how many their tier
         lets them keep. Both read off the profile the server already
         built, so this costs no extra round trip. */
      hunts: profile.hunts,
      huntLimit: huntLimitFor(profile.tier),
      stats,
    },
    wardrobe,
    /* An account that never chose a username finishes that first - the
       same screen the website runs at /welcome. */
    needsSetup: await needsSetup(player.playerId),
  });
}

/**
 * Everything the tab can change, as one discriminated action.
 *
 * One endpoint rather than four, because the app's transport puts its
 * payload in a header and every additional route is another thing to get
 * wrong in the proxy. The player is re-derived from the bearer token on
 * every call; nothing in the payload identifies who is acting.
 */
const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("rename"), displayName: z.string() }),
  /* Pronouns and bio together: one screen, and an empty field clears. */
  z.object({
    action: z.literal("set-about"),
    pronouns: z.string().max(200),
    bio: z.string().max(2000),
  }),
  /* How the Feed is drawn. Narrowed again server-side by `setFeedView`,
     so a client that sends a view nothing can draw stores the original
     rather than an unreadable Feed. */
  z.object({ action: z.literal("set-feed-view"), view: z.string().max(20) }),
  /* Whether joining a room posts the player's Flares to it. */
  z.object({ action: z.literal("set-auto-post"), on: z.boolean() }),
  z.object({ action: z.literal("set-show-in-rooms"), on: z.boolean() }),
  /* The handle is its own action for the same reason it is its own form
     on the website: only one of the two can come back "taken". */
  z.object({ action: z.literal("set-handle"), handle: z.string() }),
  z.object({
    action: z.literal("choose-username"),
    displayName: z.string(),
    /* Optional so an app build that predates handles still finishes
       setup; the server derives one from the name in that case. */
    handle: z.string().optional(),
  }),
  z.object({
    action: z.literal("buy"),
    slug: z.string().max(40),
    /*
     * Which slot a frame lands in, since the profile/card border split.
     * Optional: an app that predates the split omits it and gets the
     * card slot, which is what the old single slot became.
     */
    slot: z.enum(["avatarFrame", "cardFrame", "holo", "effect"]).optional(),
  }),
  z.object({
    action: z.literal("showcase-add"),
    cardId: z.string().uuid(),
    printingId: z.string().uuid().nullable().optional(),
    /* The dressing chosen at add time. Unowned slugs resolve to the
       default server-side, same as the website's add flow. */
    frame: z.string().max(40).nullable().optional(),
    holo: z.string().max(40).nullable().optional(),
  }),
  z.object({ action: z.literal("showcase-remove"), entryId: z.string().uuid() }),
  z.object({
    action: z.literal("showcase-dress"),
    entryId: z.string().uuid(),
    frame: z.string().max(40).nullable(),
    holo: z.string().max(40).nullable(),
  }),
  /* The Dress view (showcase-dress.ts): one row on one card, the whole
     look on every card, and a card one place along. */
  z.object({
    action: z.literal("showcase-dress-kind"),
    entryId: z.string().uuid(),
    kind: z.enum(CARD_DRESS_KINDS),
    slug: z
      .string()
      .regex(/^[a-z0-9-]{1,40}$/)
      .nullable(),
  }),
  z.object({
    action: z.literal("showcase-dress-whole"),
    border: z
      .string()
      .regex(/^[a-z0-9-]{1,40}$/)
      .nullable(),
    pattern: z
      .string()
      .regex(/^[a-z0-9-]{1,40}$/)
      .nullable(),
    animation: z
      .string()
      .regex(/^[a-z0-9-]{1,40}$/)
      .nullable(),
  }),
  z.object({
    action: z.literal("showcase-move"),
    entryId: z.string().uuid(),
    step: z.union([z.literal(-1), z.literal(1)]),
  }),
  z.object({
    action: z.literal("showcase-dress-all"),
    frame: z.string().max(40).nullable(),
    holo: z.string().max(40).nullable(),
  }),
  z.object({
    action: z.literal("showcase-note"),
    entryId: z.string().uuid(),
    /* Trimmed and capped server-side too; the cap here only refuses
       something no phone keyboard would send. */
    note: z
      .string()
      .max(SHOWCASE_NOTE_MAX * 4)
      .nullable(),
  }),
]);

export async function POST(request: Request): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();

  const parsed = actionSchema.safeParse(await readJsonPayload(request));
  if (!parsed.success) return badRequest("Unrecognised profile action");

  const body = parsed.data;

  /* A name or handle change must not be answered from the two-minute
     memory of who this token is; forget it before the write. */
  if ("displayName" in body || "handle" in body) forgetApiPlayer(request);

  if (body.action === "set-auto-post") {
    const result = await setAutoPost(player.playerId, body.on);
    return result.ok
      ? Response.json({ ok: true, autoPostFlares: body.on })
      : Response.json({ error: "unavailable" }, { status: 503 });
  }

  if (body.action === "set-show-in-rooms") {
    const result = await setShowInRooms(player.playerId, body.on);
    return result.ok
      ? Response.json({ ok: true, showInRooms: body.on })
      : Response.json({ error: "unavailable" }, { status: 503 });
  }

  if (body.action === "set-feed-view") {
    const result = await setFeedView(player.playerId, body.view);
    if (!result.ok) return badRequest("Could not save that view.");
    return Response.json({ ok: true, feedView: feedViewFrom(body.view) });
  }

  if (body.action === "choose-username") {
    const name = displayNameSchema.safeParse({ displayName: body.displayName });
    if (!name.success) {
      return badRequest(name.error.issues[0]?.message ?? "That name will not work.");
    }

    const wanted = handleSchema.safeParse({
      handle: body.handle ?? handleSeedFrom(name.data.displayName),
    });
    if (!wanted.success) {
      return badRequest(
        wanted.error.issues[0]?.message ?? "That handle will not work.",
      );
    }

    const outcome = await setIdentity(
      player.playerId,
      name.data.displayName,
      wanted.data.handle,
    );

    /* Only the handle can be taken. Two people called Zach is fine. */
    if (outcome === "taken") {
      return badRequest("That handle is taken. Pick another one.");
    }
    if (outcome !== "renamed") {
      return Response.json({ error: "unavailable" }, { status: 503 });
    }

    /* The name is the gate, same as the website: setup counts as done
       the moment one is chosen. */
    await markOnboarded(player.playerId);
    return Response.json({ ok: true });
  }

  if (body.action === "set-handle") {
    const wanted = handleSchema.safeParse({ handle: body.handle });
    if (!wanted.success) {
      return badRequest(
        wanted.error.issues[0]?.message ?? "That handle will not work.",
      );
    }

    const outcome = await setHandle(player.playerId, wanted.data.handle);

    if (outcome === "taken") {
      return badRequest("That handle is taken. Pick another one.");
    }

    return outcome === "renamed"
      ? Response.json({ ok: true, handle: wanted.data.handle })
      : Response.json({ error: "unavailable" }, { status: 503 });
  }

  if (body.action === "set-about") {
    const about = aboutSchema.safeParse({ pronouns: body.pronouns, bio: body.bio });
    if (!about.success) {
      return badRequest(about.error.issues[0]?.message ?? "That will not fit.");
    }
    const outcome = await setAbout(player.playerId, about.data);
    return outcome === "saved"
      ? Response.json({ ok: true, ...about.data })
      : Response.json({ error: "unavailable" }, { status: 503 });
  }

  if (body.action === "rename") {
    const name = displayNameSchema.safeParse({ displayName: body.displayName });
    if (!name.success) {
      return badRequest(name.error.issues[0]?.message ?? "That name will not work.");
    }

    const outcome = await setDisplayName(player.playerId, name.data.displayName);

    return outcome === "renamed"
      ? Response.json({ ok: true })
      : Response.json({ error: "unavailable" }, { status: 503 });
  }

  if (body.action === "buy") {
    const outcome = await buyCosmetic(player.playerId, body.slug, body.slot);
    return outcome.ok
      ? Response.json({ ok: true, slug: outcome.slug })
      : Response.json({ error: outcome.reason }, { status: 400 });
  }

  if (body.action === "showcase-add") {
    const outcome = await addToShowcase(
      player.playerId,
      body.cardId,
      body.printingId ?? null,
      { frame: body.frame ?? null, holo: body.holo ?? null },
    );
    return outcome.ok
      ? Response.json({ ok: true, id: outcome.id })
      : Response.json({ error: outcome.reason }, { status: 400 });
  }

  if (body.action === "showcase-dress") {
    const done = await dressShowcaseCard(
      player.playerId,
      body.entryId,
      body.frame,
      body.holo,
    );
    return done
      ? Response.json({ ok: true })
      : Response.json({ error: "unavailable" }, { status: 503 });
  }

  if (body.action === "showcase-dress-kind") {
    const done = await dressShowcaseKind(
      player.playerId,
      body.entryId,
      body.kind,
      body.slug,
    );
    return done
      ? Response.json({ ok: true })
      : Response.json({ error: "not-saved" }, { status: 400 });
  }

  if (body.action === "showcase-dress-whole") {
    const done = await dressWholeShowcase(player.playerId, {
      border: body.border,
      pattern: body.pattern,
      animation: body.animation,
    });
    return done
      ? Response.json({ ok: true })
      : Response.json({ error: "not-saved" }, { status: 400 });
  }

  if (body.action === "showcase-move") {
    const done = await moveShowcaseCard(player.playerId, body.entryId, body.step);
    return done
      ? Response.json({ ok: true })
      : Response.json({ error: "unavailable" }, { status: 503 });
  }

  if (body.action === "showcase-dress-all") {
    const done = await dressAllShowcase(player.playerId, body.frame, body.holo);
    return done
      ? Response.json({ ok: true })
      : Response.json({ error: "unavailable" }, { status: 503 });
  }

  if (body.action === "showcase-note") {
    const done = await setShowcaseNote(player.playerId, body.entryId, body.note);
    return done
      ? Response.json({ ok: true })
      : Response.json({ error: "unavailable" }, { status: 503 });
  }

  const removed = await removeFromShowcase(player.playerId, body.entryId);
  return removed
    ? Response.json({ ok: true })
    : Response.json({ error: "unavailable" }, { status: 503 });
}
