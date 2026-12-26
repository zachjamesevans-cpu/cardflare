import type { ReactNode } from "react";
import { Pressable, View } from "react-native";

import type { ArtFile } from "./cosmetic-film";
import { CosmeticCard } from "./cosmetic-card";
import { WornBackground, WornScene } from "./cosmetic-paint";
import { PlayerAvatar } from "./player-avatar";
import { ZOOM_CARD, type Rarity, type ShopKind } from "./shop-rules";
import { colors, radius, spacing } from "./theme";
import { WornBadge, WornName, WornTitle } from "./worn-name";

/**
 * The shop's drawings (2026-12-03), all made of the parts the profile
 * already draws with - PlayerAvatar's ring and aura, CosmeticCard's
 * border, holo and animation, WornScene, WornBackground, WornName - so
 * what a tile shows is exactly what the profile shows. No art of its
 * own: the art lives in cosmetic-*.tsx and is drawn here, never redrawn.
 *
 * Everything is drawn ON THE VIEWER: their picture in the ring, their
 * name in the name style, their showcase card in the border. The
 * founder wanted to "see cosmetics for cool things", and a ring around
 * a grey dot is not a cool thing.
 */

/** Who the art is drawn on: the viewer, from their own profile. */
export interface ShopOwner {
  playerId: string;
  displayName: string;
  avatarUrl: string | null;
  /** The older avatar frame, drawn as the profile draws it. */
  frame: string | null;
  /** A card of theirs to dress, if they have one on show. */
  cardImage: string | null;
  /** A dropped-in ring or aura file they wear, by slug. */
  ringArt?: { slug: string; art: ArtFile } | null;
  auraArt?: { slug: string; art: ArtFile } | null;
  /**
   * The drawing behind any shop item that has one, by slug (ShopItem's
   * `art`): Inferno and Frozen, and anything dropped in. Without it a
   * tile draws catalogue art by slug, and a drawn ring would show as
   * the old band it replaced.
   */
  art?: Record<string, ArtFile>;
  /**
   * The profile has not loaded yet (a first visit): the art is drawn on
   * a plain dark face, never an initial, and the picture and the card
   * swap in when they come, in the same boxes.
   */
  standIn?: boolean;
}

/** The file to wear for `slug` in this slot: the shop's, else the one worn. */
function fileFor(
  owner: ShopOwner,
  slot: "ringArt" | "auraArt",
  slug: string | null,
): ArtFile | null {
  if (!slug) return null;
  const worn = owner[slot];
  return owner.art?.[slug] ?? (worn && worn.slug === slug ? worn.art : null);
}

/** Every slot, as the slug worn in it or null. */
export type Look = Partial<Record<ShopKind, string | null>>;

/** One accent per rarity, from the theme. */
export const RARITY_COLOR: Record<Rarity, string> = {
  common: colors.textSecondary,
  uncommon: colors.success,
  rare: colors.frost,
  epic: colors.rose,
  legendary: colors.gold,
};

const slot = (look: Look, kind: ShopKind) => look[kind] ?? null;

/**
 * A shop preview's look: these pieces and nothing else. The founder
 * (2026-12-02): "everytime i test a cosmetic, it shows my hearts
 * animated card thing... in this screen it should only show the actual
 * thing it's trying to show off". So Try it on, a bundle and every tile
 * start from nothing, never from what the viewer wears; only the Locker
 * shows the whole worn look. The website's twin is
 * src/components/shop/types.ts onlyThese.
 */
export function onlyThese(pieces: { kind: ShopKind; slug: string }[]): Look {
  const look: Look = {};
  for (const piece of pieces) look[piece.kind] = piece.slug;
  return look;
}

/** The viewer undressed for a shop preview: no old-style frame either. */
export function bare(owner: ShopOwner): ShopOwner {
  return { ...owner, frame: null };
}

/**
 * The whole look, as it will be seen: the scene behind everything, the
 * avatar wearing its ring and aura, the name in its style with the badge
 * and the title, and a showcase card on its background wearing its
 * border, holo and animation. The Try it on preview, the bundle preview
 * and the locker's pinned preview are all this one drawing.
 */
export function LookPreview({
  owner,
  look,
  width,
  height = 230,
  cardOnly = false,
  onZoom,
}: {
  owner: ShopOwner;
  look: Look;
  width: number;
  height?: number;
  /**
   * A card border's try-on (previewsCardOnly): the card alone, bigger,
   * in the middle - no picture, no name.
   */
  cardOnly?: boolean;
  /** Makes the card a button that opens it full screen (CosmeticZoom). */
  onZoom?: () => void;
}) {
  if (cardOnly) {
    const tall = Math.max(height, 300);
    const big = Math.round(Math.min(((tall - spacing(10)) * 63) / 88, width * 0.6));
    return (
      <View
        style={{
          width,
          height: tall,
          borderRadius: radius.card,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface,
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <ZoomTap onZoom={onZoom}>
          <LookCard owner={owner} look={look} width={big} />
        </ZoomTap>
      </View>
    );
  }

  const card = Math.round(Math.min(height * 0.46, width * 0.24));
  const swatch = { w: Math.round(card * 1.6), h: Math.round((card * 84) / 60) + spacing(5) };
  const avatar = Math.round(Math.min(height * 0.36, 96));
  const ring = slot(look, "ring");
  const aura = slot(look, "aura");
  const background = slot(look, "background");

  return (
    <View
      style={{
        width,
        height,
        borderRadius: radius.card,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
        overflow: "hidden",
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-around",
        paddingHorizontal: spacing(3),
      }}
    >
      {/* The scene plays across the whole panel, behind you. */}
      <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0 }}>
        <WornScene scene={slot(look, "scene")} width={width} height={height} radius={radius.card} />
      </View>

      <View style={{ alignItems: "center", gap: spacing(1.5), flexShrink: 1 }}>
        <PlayerAvatar
          displayName={owner.displayName}
          seed={owner.playerId}
          standIn={owner.standIn}
          avatarUrl={owner.avatarUrl}
          frame={owner.frame}
          ring={ring}
          aura={aura}
          ringArt={fileFor(owner, "ringArt", ring)}
          auraArt={fileFor(owner, "auraArt", aura)}
          size={avatar}
        />
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(1) }}>
          <WornName
            name={owner.displayName}
            nameplate={slot(look, "nameplate")}
            fontSize={17}
            baseStyle={{ fontSize: 17, fontWeight: "800", color: colors.textPrimary }}
          />
          <WornBadge badge={slot(look, "badge")} />
        </View>
        <WornTitle title={slot(look, "title")} />
      </View>

      {/* The showcase: a card of yours on its background. */}
      <View
        style={{
          width: swatch.w,
          height: swatch.h,
          borderRadius: radius.control,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.canvas,
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {background ? (
          <View style={{ position: "absolute", left: 0, top: 0 }}>
            <WornBackground background={background} width={swatch.w} height={swatch.h} radius={0} />
          </View>
        ) : null}
        <ZoomTap onZoom={onZoom}>
          <LookCard owner={owner} look={{ ...look, background: null }} width={card} />
        </ZoomTap>
      </View>
    </View>
  );
}

/** A card that opens full screen when tapped, or just the card. */
function ZoomTap({ onZoom, children }: { onZoom?: () => void; children: ReactNode }) {
  if (!onZoom) return <>{children}</>;
  return (
    <Pressable
      onPress={onZoom}
      accessibilityRole="button"
      accessibilityLabel={ZOOM_CARD}
      style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.97 : 1 }] })}
    >
      {children}
    </Pressable>
  );
}

/**
 * One of the viewer's cards wearing the look's border, pattern and
 * animation at `width` - on its showcase background when the look has
 * one. What a preview shows and what the full-screen zoom draws.
 */
export function LookCard({ owner, look, width }: { owner: ShopOwner; look: Look; width: number }) {
  const background = slot(look, "background");
  const drawn = (
    <CosmeticCard
      imageUrl={owner.cardImage}
      width={background ? Math.round(width * 0.82) : width}
      frame={null}
      holo={null}
      effect={null}
      border={slot(look, "border")}
      pattern={slot(look, "pattern")}
      animation={slot(look, "animation")}
    />
  );
  if (!background) return drawn;
  const height = Math.round((width * 88) / 63);
  return (
    <View
      style={{
        width,
        height,
        borderRadius: radius.card,
        overflow: "hidden",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <View style={{ position: "absolute", left: 0, top: 0 }}>
        <WornBackground background={background} width={width} height={height} radius={0} />
      </View>
      {drawn}
    </View>
  );
}

/**
 * One cosmetic, drawn where it goes, filling a tile of `width` by
 * `height`: a ring or aura on your picture, a border, holo or animation
 * on your card, a scene behind a mini you, a background behind a card,
 * a name style on your name, a title or badge under it.
 */
export function ItemArt({
  owner,
  kind,
  slug,
  width,
  height,
}: {
  owner: ShopOwner;
  kind: ShopKind;
  slug: string;
  width: number;
  height: number;
}) {
  const box = {
    width,
    height,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    overflow: "hidden" as const,
  };

  if (kind === "ring" || kind === "aura") {
    const size = Math.round(Math.min(width, height) * 0.58);
    return (
      <View style={box}>
        <PlayerAvatar
          displayName={owner.displayName}
          seed={owner.playerId}
          standIn={owner.standIn}
          avatarUrl={owner.avatarUrl}
          ring={kind === "ring" ? slug : null}
          aura={kind === "aura" ? slug : null}
          /* A dropped-in ring or aura is a file, not catalogue art. */
          ringArt={kind === "ring" ? fileFor(owner, "ringArt", slug) : null}
          auraArt={kind === "aura" ? fileFor(owner, "auraArt", slug) : null}
          size={size}
        />
      </View>
    );
  }

  if (kind === "border" || kind === "pattern" || kind === "animation") {
    const card = Math.round(Math.min(width * 0.5, ((height - spacing(3)) * 60) / 84));
    return (
      <View style={box}>
        <CosmeticCard
          imageUrl={owner.cardImage}
          width={card}
          frame={null}
          holo={null}
          effect={null}
          border={kind === "border" ? slug : null}
          pattern={kind === "pattern" ? slug : null}
          animation={kind === "animation" ? slug : null}
        />
      </View>
    );
  }

  if (kind === "background") {
    const card = Math.round(((height * 0.62) * 60) / 84);
    return (
      <View style={box}>
        <View style={{ position: "absolute", left: 0, top: 0 }}>
          <WornBackground background={slug} width={width} height={height} radius={0} />
        </View>
        <CosmeticCard imageUrl={owner.cardImage} width={card} frame={null} holo={null} effect={null} />
      </View>
    );
  }

  if (kind === "scene") {
    const size = Math.round(Math.min(width, height) * 0.4);
    return (
      <View style={box}>
        <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0 }}>
          <WornScene scene={slug} width={width} height={height} radius={0} />
        </View>
        <PlayerAvatar
          displayName={owner.displayName}
          seed={owner.playerId}
          standIn={owner.standIn}
          avatarUrl={owner.avatarUrl}
          size={size}
        />
      </View>
    );
  }

  /* Name styles, titles and badges: on your name, as the profile has them. */
  return (
    <View style={[box, { gap: spacing(1.5), paddingHorizontal: spacing(2) }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(1) }}>
        <WornName
          name={owner.displayName}
          nameplate={kind === "nameplate" ? slug : null}
          fontSize={kind === "nameplate" ? 22 : 16}
          baseStyle={{
            fontSize: kind === "nameplate" ? 22 : 16,
            fontWeight: "800",
            color: kind === "nameplate" ? colors.textPrimary : colors.textSecondary,
          }}
        />
        {kind === "badge" ? <WornBadge badge={slug} /> : null}
      </View>
      {kind === "title" ? <WornTitle title={slug} /> : null}
    </View>
  );
}

/**
 * A bundle's art, layered: its scene behind everything, a card of yours
 * wearing its border leaning in at the back, and you in front wearing
 * its ring and aura. Discord's bundle tile, made of the real pieces.
 */
export function BundleArt({
  owner,
  pieces,
  width,
  height,
}: {
  owner: ShopOwner;
  pieces: { kind: ShopKind; slug: string }[];
  width: number;
  height: number;
}) {
  const of = (kind: ShopKind) => pieces.find((piece) => piece.kind === kind)?.slug ?? null;
  const card = Math.round(height * 0.5 * (60 / 84));
  const avatar = Math.round(Math.min(width, height) * 0.4);
  return (
    <View
      style={{
        width,
        height,
        overflow: "hidden",
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-evenly",
      }}
    >
      {of("background") ? (
        <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0 }}>
          <WornBackground background={of("background")} width={width} height={height} radius={0} />
        </View>
      ) : null}
      <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0 }}>
        <WornScene scene={of("scene")} width={width} height={height} radius={0} />
      </View>
      <View style={{ marginTop: height * 0.18 }}>
        <PlayerAvatar
          displayName={owner.displayName}
          seed={owner.playerId}
          standIn={owner.standIn}
          avatarUrl={owner.avatarUrl}
          ring={of("ring")}
          aura={of("aura")}
          ringArt={fileFor(owner, "ringArt", of("ring"))}
          auraArt={fileFor(owner, "auraArt", of("aura"))}
          size={avatar}
        />
      </View>
      <View style={{ marginBottom: height * 0.12, transform: [{ rotate: "8deg" }] }}>
        <CosmeticCard
          imageUrl={owner.cardImage}
          width={card}
          frame={null}
          holo={null}
          effect={null}
          border={of("border")}
          pattern={of("pattern")}
          animation={of("animation")}
        />
      </View>
    </View>
  );
}
