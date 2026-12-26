"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Gift, Heart, Loader2 } from "lucide-react";

import { Button, buttonStyles } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import type { ShopBuyOutcome, ShopItem } from "@/lib/shop/shop";
import {
  buyShopItemAction,
  giftShopItemAction,
  wearShopItemAction,
} from "@/lib/shop/shop-actions";
import {
  ADD_WISH,
  boughtLine,
  CANNOT_GIFT,
  GIFT,
  GIFT_LOCKED,
  GIFT_NOTE,
  giftedLine,
  giftSentLine,
  KIND_SINGULAR,
  lockedLine,
  NOT_ENOUGH,
  NOT_FOR_SALE,
  OWNED,
  PREVIEW_NOTE,
  previewsCardOnly,
  RARITY_LABEL,
  REMOVE_WISH,
  SEND_GIFT,
  TAKE_OFF,
  THEY_OWN_IT,
  TRY_AGAIN,
  TRY_IT_ON,
  WEAR,
  WEARING,
} from "@/lib/shop/shop-rules";
import { safeAction } from "@/lib/safe-action";
import { BuyButtons } from "./buy-buttons";
import { GiftPicker, type GiftPerson } from "./gift-picker";
import { CosmeticZoom } from "@/components/players/cosmetic-zoom";
import { LookPreview, ZoomedLook } from "./look-preview";
import { Price } from "./price";
import { RARITY_TEXT } from "./rarity";
import { bare, onlyThese, type ArtMap, type Look, type ShopOwner } from "./types";

type Note = { tone: "good" | "bad"; text: string } | null;

/** A gift this sheet was opened for: who sent it and what they said. */
export interface GiftShown {
  fromName: string;
  note: string | null;
}

/** What a buy came back with, said plainly. */
function buyNote(outcome: ShopBuyOutcome, item: ShopItem): Note {
  switch (outcome) {
    case "bought":
    case "owned":
      return { tone: "good", text: boughtLine(item.name) };
    case "too-expensive":
      return { tone: "bad", text: NOT_ENOUGH };
    case "locked":
      return { tone: "bad", text: lockedLine(item.requiresEarned ?? 0) };
    case "not-for-sale":
      return { tone: "bad", text: NOT_FOR_SALE };
    default:
      return { tone: "bad", text: TRY_AGAIN };
  }
}

/**
 * One cosmetic, up close: tried on the viewer, with Buy (money or
 * Embers, BuyButtons), Wear, the
 * wishlist heart and Gift. Nothing is worn by looking; the preview is
 * this one piece alone on the viewer's picture, name and card, with
 * nothing else they wear (onlyThese), so it is obvious what it is.
 */
export function ItemSheet({
  item,
  owner,
  look,
  art,
  wished,
  balance,
  onWish,
  canGift = false,
  startWithGift = false,
  gift = null,
  onClose,
}: {
  item: ShopItem | null;
  owner: ShopOwner;
  look: Look;
  art: ArtMap;
  wished: boolean;
  /** The spendable balance, to say when Embers will not cover it. */
  balance: number;
  onWish: (slug: string, wished: boolean) => void;
  /** May send a gift (shop.ts, canGift). Off: the button is, and says why. */
  canGift?: boolean;
  startWithGift?: boolean;
  /**
   * Opened from the gift row (2026-12-25): the sender and their note
   * head the sheet, and the gift is worn from here, never from the
   * shop floor.
   */
  gift?: GiftShown | null;
  onClose: () => void;
}) {
  return (
    <Sheet
      open={item !== null}
      onClose={onClose}
      title={item?.name ?? ""}
      className="w-[min(96vw,32rem)]"
    >
      {item && (
        /* Keyed so a fresh item starts with a fresh sheet. */
        <ItemBody
          key={item.slug}
          item={item}
          owner={owner}
          look={look}
          art={art}
          wished={wished}
          balance={balance}
          onWish={onWish}
          canGift={canGift}
          startWithGift={startWithGift}
          gift={gift}
        />
      )}
    </Sheet>
  );
}

function ItemBody({
  item,
  owner,
  look,
  art,
  wished,
  balance,
  onWish,
  canGift,
  startWithGift,
  gift,
}: {
  item: ShopItem;
  owner: ShopOwner;
  look: Look;
  art: ArtMap;
  wished: boolean;
  balance: number;
  onWish: (slug: string, wished: boolean) => void;
  canGift: boolean;
  startWithGift: boolean;
  gift: GiftShown | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [note, setNote] = useState<Note>(null);
  /* Ownership and wearing, ahead of the refreshed page. */
  const [ownedNow, setOwnedNow] = useState(item.owned);
  const [wornNow, setWornNow] = useState(look[item.kind] === item.slug);
  const [gifting, setGifting] = useState(startWithGift && canGift);
  const [to, setTo] = useState<GiftPerson | null>(null);
  const [giftNote, setGiftNote] = useState("");
  const [zoomed, setZoomed] = useState(false);
  const tried = onlyThese([{ kind: item.kind, slug: item.slug }]);

  const buy = () =>
    startTransition(async () => {
      setNote(null);
      const outcome = await safeAction(
        () => buyShopItemAction(item.slug),
        "failed" as const,
      );
      setNote(buyNote(outcome, item));
      if (outcome === "bought" || outcome === "owned") setOwnedNow(true);
      router.refresh();
    });

  const wear = (on: boolean) =>
    startTransition(async () => {
      setNote(null);
      const done = await safeAction(
        () => wearShopItemAction(item.kind, on ? item.slug : null),
        false,
      );
      if (done) setWornNow(on);
      else setNote({ tone: "bad", text: TRY_AGAIN });
      router.refresh();
    });

  const send = () => {
    if (!to) return;
    startTransition(async () => {
      setNote(null);
      const outcome = await safeAction(
        () => giftShopItemAction(item.slug, to.playerId, giftNote.trim() || null),
        "failed" as const,
      );
      if (outcome === "sent") {
        setNote({ tone: "good", text: giftSentLine(to.displayName, item.name) });
        setGifting(false);
        setTo(null);
        setGiftNote("");
        router.refresh();
      } else if (outcome === "they-own-it") setNote({ tone: "bad", text: THEY_OWN_IT });
      else if (outcome === "too-expensive") setNote({ tone: "bad", text: NOT_ENOUGH });
      else if (outcome === "not-allowed") setNote({ tone: "bad", text: CANNOT_GIFT });
      else if (outcome === "not-for-sale") setNote({ tone: "bad", text: NOT_FOR_SALE });
      else if (outcome === "too-new") setNote({ tone: "bad", text: GIFT_LOCKED });
      else setNote({ tone: "bad", text: TRY_AGAIN });
    });
  };

  return (
    <div className="flex flex-col gap-4">
      {gift && (
        <div className="flex items-start gap-3 rounded-[var(--radius-control)] border border-border bg-elevated/50 p-3">
          <Gift
            className="mt-0.5 size-5 shrink-0 text-text-secondary"
            aria-hidden="true"
          />
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="font-semibold text-text-primary">
              {giftedLine(gift.fromName, item.name)}
            </p>
            {gift.note && <p className="text-sm text-text-secondary">“{gift.note}”</p>}
          </div>
        </div>
      )}
      <div className="flex flex-col gap-2">
        <p className="text-xs font-semibold tracking-wide text-text-muted uppercase">
          {TRY_IT_ON}
        </p>
        <LookPreview
          owner={bare(owner)}
          look={onlyThese([{ kind: item.kind, slug: item.slug }])}
          art={art}
          cardOnly={previewsCardOnly(item.kind)}
          onZoom={() => setZoomed(true)}
        />
        <p className="text-xs text-text-muted">{PREVIEW_NOTE}</p>
        <CosmeticZoom open={zoomed} onClose={() => setZoomed(false)} label={item.name}>
          <ZoomedLook owner={bare(owner)} look={tried} art={art} />
        </CosmeticZoom>
      </div>

      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-xl font-bold text-text-primary">{item.name}</h2>
          <p className="text-sm">
            <span className={cn("font-semibold", RARITY_TEXT[item.rarity])}>
              {RARITY_LABEL[item.rarity]}
            </span>
            <span className="text-text-muted"> · {KIND_SINGULAR[item.kind]}</span>
          </p>
        </div>
        {ownedNow ? (
          <span className="shrink-0 text-sm font-semibold text-text-secondary">
            {wornNow ? WEARING : OWNED}
          </span>
        ) : (
          <Price
            price={item.price}
            money={item.money}
            className="shrink-0 justify-end text-right text-lg"
          />
        )}
      </div>

      {item.description && (
        <p className="text-sm text-text-secondary">{item.description}</p>
      )}

      {note && (
        <p
          role="status"
          className={cn(
            "rounded-[var(--radius-control)] border px-3 py-2 text-sm font-semibold",
            note.tone === "good"
              ? "border-success/40 bg-success/10 text-success"
              : "border-warning/40 bg-warning/10 text-warning",
          )}
        >
          {note.text}
        </p>
      )}

      <div className="flex flex-wrap items-start gap-2">
        {ownedNow ? (
          <Button
            type="button"
            className="flex-1"
            disabled={pending}
            onClick={() => wear(!wornNow)}
            variant={wornNow ? "secondary" : "primary"}
          >
            {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            {wornNow ? TAKE_OFF : WEAR}
          </Button>
        ) : (
          <BuyButtons
            target={{ slug: item.slug }}
            money={item.money}
            price={item.price}
            balance={balance}
            pending={pending}
            onEmbers={buy}
          />
        )}
        <button
          type="button"
          aria-pressed={wished}
          aria-label={wished ? REMOVE_WISH : ADD_WISH}
          onClick={() => onWish(item.slug, !wished)}
          className={cn(buttonStyles("secondary", "md"), "px-3.5")}
        >
          <Heart
            className={cn(
              "size-5",
              wished ? "fill-rose text-rose" : "text-text-secondary",
            )}
            aria-hidden="true"
          />
        </button>
        <button
          type="button"
          aria-expanded={gifting}
          aria-describedby={canGift ? undefined : "gift-locked"}
          disabled={!canGift}
          onClick={() => setGifting((open) => !open)}
          className={cn(
            buttonStyles("secondary", "md"),
            !canGift && "cursor-not-allowed opacity-50",
          )}
        >
          <Gift className="size-4" aria-hidden="true" />
          {GIFT}
        </button>
      </div>

      {/* Gifting's door (ember-rules.ts, mayGift): off until two weeks
          and a trade, said under the button. The app says the same. */}
      {!canGift && (
        <p id="gift-locked" className="text-xs text-text-muted">
          {GIFT_LOCKED}
        </p>
      )}

      {gifting && (
        <div className="flex flex-col gap-3 rounded-[var(--radius-control)] border border-border bg-elevated/50 p-3">
          <GiftPicker picked={to} onPick={setTo} />
          <label className="flex flex-col gap-1 text-sm text-text-secondary">
            <span className="sr-only">{GIFT_NOTE}</span>
            <input
              value={giftNote}
              maxLength={140}
              onChange={(event) => setGiftNote(event.target.value)}
              placeholder={GIFT_NOTE}
              className="h-10 rounded-[var(--radius-control)] border border-border bg-surface px-3 text-text-primary placeholder:text-text-muted"
            />
          </label>
          <Button type="button" disabled={!to || pending} onClick={send}>
            <Gift className="size-4" aria-hidden="true" />
            {SEND_GIFT} · {item.price.toLocaleString("en-US")}
          </Button>
        </div>
      )}
    </div>
  );
}
