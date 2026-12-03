"use client";

import { Check, Copy, Share2, UserPlus, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";

import { Button, buttonStyles } from "@/components/ui/button";
import { TextInput } from "@/components/ui/controls";
import { HANDLE_MAX, handleWhileTyping } from "@/lib/players/handle";
import {
  addInviterAction,
  markReferralPopupSeenAction,
} from "@/lib/players/referral-actions";
import {
  ADD_INVITER_BUTTON,
  POPUP_BODY,
  POPUP_GO,
  POPUP_LATER,
  POPUP_TITLE,
  REFERRALS_COPIED,
  REFERRALS_COPY,
  REFERRALS_PATH,
  REFERRALS_SHARE,
  SIGNUP_INVITE_PLACEHOLDER,
  inviteAddButton,
  inviteAddedLine,
  inviteShareMessage,
} from "@/lib/players/referral-rules";

/**
 * The interactive pieces of referrals on the website: share and copy
 * the link, add an inviter, and the Feed's card. The app draws the same
 * controls in the same words (mobile/src/referrals.tsx).
 */

const noSubscription = () => () => {};

/** Share (the system sheet, where the browser has one) and Copy link. */
export function InviteShareButtons({ link, handle }: { link: string; handle: string }) {
  const [copied, setCopied] = useState(false);
  /* Known only in the browser; the server draws Copy alone. */
  const canShare = useSyncExternalStore(
    noSubscription,
    () => "share" in navigator,
    () => false,
  );
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      /* Clipboard refused: the link is on the page to select by hand. */
    }
  };

  const share = async () => {
    try {
      await navigator.share({ text: inviteShareMessage(handle), url: link });
    } catch {
      /* Dismissed, or refused: nothing to undo. */
    }
  };

  return (
    <div className="flex flex-wrap gap-2">
      {canShare && (
        <Button type="button" onClick={() => void share()}>
          <Share2 className="size-4" aria-hidden="true" />
          {REFERRALS_SHARE}
        </Button>
      )}
      <Button
        type="button"
        variant={canShare ? "secondary" : "primary"}
        onClick={() => void copy()}
        aria-live="polite"
      >
        {copied ? (
          <Check className="size-4" aria-hidden="true" />
        ) : (
          <Copy className="size-4" aria-hidden="true" />
        )}
        {copied ? REFERRALS_COPIED : REFERRALS_COPY}
      </Button>
    </div>
  );
}

/** Settings' "Were you invited?": type the friend's @handle. */
export function AddInviterForm() {
  const router = useRouter();
  const [handle, setHandle] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        setMessage(null);
        start(async () => {
          const result = await addInviterAction(handle);
          setMessage(
            result.ok
              ? { ok: true, text: inviteAddedLine(result.name) }
              : { ok: false, text: result.message },
          );
          if (result.ok) router.refresh();
        });
      }}
    >
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-text-muted"
          >
            @
          </span>
          <TextInput
            aria-label="Your friend's handle"
            className="w-full pl-7"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={HANDLE_MAX + 1}
            placeholder={SIGNUP_INVITE_PLACEHOLDER}
            value={handle}
            onChange={(event) => setHandle(handleWhileTyping(event.target.value))}
          />
        </div>
        <Button type="submit" disabled={pending || handle.length < 3}>
          {ADD_INVITER_BUTTON}
        </Button>
      </div>
      <p
        aria-live="polite"
        className={
          message
            ? message.ok
              ? "text-sm text-success"
              : "text-sm text-danger"
            : "sr-only"
        }
      >
        {message?.text ?? ""}
      </p>
    </form>
  );
}

/** The invite page, signed in and eligible: one button. */
export function AddInviterButton({ handle, name }: { handle: string; name: string }) {
  const router = useRouter();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  if (message?.ok) {
    return (
      <p aria-live="polite" className="text-center text-sm font-medium text-success">
        {message.text}
      </p>
    );
  }

  return (
    <div className="flex w-full flex-col gap-2">
      <Button
        type="button"
        size="lg"
        className="w-full"
        disabled={pending}
        onClick={() => {
          setMessage(null);
          start(async () => {
            const result = await addInviterAction(handle);
            setMessage(
              result.ok
                ? { ok: true, text: inviteAddedLine(name) }
                : { ok: false, text: result.message },
            );
            if (result.ok) router.refresh();
          });
        }}
      >
        <UserPlus className="size-5" aria-hidden="true" />
        {inviteAddButton(name)}
      </Button>
      <p
        aria-live="polite"
        className={message ? "text-center text-sm text-danger" : "sr-only"}
      >
        {message?.text ?? ""}
      </p>
    </div>
  );
}

/**
 * The Feed's "Know other collectors?" card, once: shown to a player
 * active on 3 different days who never closed it, and never over the
 * founder's note or the + spotlight (the Feed decides that). Closing it
 * either way is remembered on the account.
 */
export function ReferralPopup() {
  const router = useRouter();
  const [open, setOpen] = useState(true);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (open && element && !element.open) element.showModal();
  }, [open]);

  if (!open) return null;

  const close = () => {
    setOpen(false);
    void markReferralPopupSeenAction();
  };

  return (
    <dialog
      ref={dialog}
      aria-label={POPUP_TITLE}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) close();
      }}
      className="m-auto w-[min(92vw,24rem)] overflow-visible border-0 bg-transparent p-0 backdrop:bg-black/50 backdrop:backdrop-blur-[14px] motion-safe:animate-[cf-sheet-in_var(--duration-base)_var(--ease-out-soft)]"
    >
      <div className="flex flex-col items-center gap-4 rounded-[var(--radius-card)] border border-border bg-surface px-6 pt-7 pb-6 text-center text-text-primary shadow-[var(--shadow-panel)]">
        <span
          aria-hidden="true"
          className="grid size-16 place-items-center rounded-full border border-accent/40 bg-accent/10 shadow-[0_0_28px_-4px] shadow-accent/50"
        >
          <Users className="size-7 text-accent" />
        </span>
        <h2 className="text-xl font-bold">{POPUP_TITLE}</h2>
        <p className="text-sm text-text-secondary">{POPUP_BODY}</p>
        <button
          type="button"
          autoFocus
          className={`${buttonStyles("primary")} mt-1 w-full cursor-pointer`}
          onClick={() => {
            close();
            router.push(REFERRALS_PATH);
          }}
        >
          {POPUP_GO}
        </button>
        <button
          type="button"
          onClick={close}
          className="cursor-pointer text-sm font-medium text-text-muted hover:text-text-secondary"
        >
          {POPUP_LATER}
        </button>
      </div>
    </dialog>
  );
}
