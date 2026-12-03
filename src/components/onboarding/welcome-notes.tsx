"use client";

import { ChevronRight, Flame, Heart } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { SPARKS, useCountUp } from "@/components/trades/ember-burst";
import { Button } from "@/components/ui/button";
import {
  FOUNDER_NOTE_BODY,
  FOUNDER_NOTE_GO,
  FOUNDER_NOTE_LEAD,
  FOUNDER_NOTE_ROLE,
  FOUNDER_NOTE_SIGN,
  FOUNDER_NOTE_TITLE,
} from "@/lib/onboarding/intro";
import { markWelcomeNoteSeenAction } from "@/lib/players/welcome-notes-actions";
import {
  WELCOME_START,
  WELCOME_TITLE,
  welcomeAmountLine,
  welcomeBody,
} from "@/lib/shop/shop-rules";

/**
 * A new player's two once-only notes (2026-12-05, welcome-notes.ts):
 * the shop's welcome popup and the Feed's founder note. Both are one
 * centred card on the blur every overlay floats on, one button, and
 * Escape or a tap outside closes them the same as the button. The app
 * draws the same two (mobile/src/welcome-notes.tsx), same words.
 */

function NoteDialog({
  label,
  onClose,
  children,
}: {
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) onClose();
      }}
      className="m-auto w-[min(92vw,24rem)] overflow-visible border-0 bg-transparent p-0 backdrop:bg-black/50 backdrop:backdrop-blur-[14px] motion-safe:animate-[cf-sheet-in_var(--duration-base)_var(--ease-out-soft)] motion-safe:backdrop:animate-[cf-sheet-in_var(--duration-base)_var(--ease-out-soft)]"
    >
      <div className="flex flex-col items-center gap-4 rounded-[var(--radius-card)] border border-border bg-surface px-6 pt-7 pb-6 text-center text-text-primary shadow-[var(--shadow-panel)]">
        {children}
      </div>
    </dialog>
  );
}

/**
 * The shop's welcome popup: the first time a player the welcome gift
 * was paid to opens the shop. The flame pops with its sparks, as a
 * trade's burst does, and the Embers count up to the gift.
 */
export function WelcomeShopPopup({ amount }: { amount: number }) {
  const [open, setOpen] = useState(true);
  const shown = useCountUp(open ? amount : 0);
  if (!open) return null;
  const close = () => {
    setOpen(false);
    void markWelcomeNoteSeenAction("shop");
  };
  return (
    <NoteDialog label={WELCOME_TITLE} onClose={close}>
      <h2 className="text-xl font-bold">{WELCOME_TITLE}</h2>
      <div className="relative my-1 flex size-24 items-center justify-center">
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-full border-2 border-ember opacity-0 motion-safe:animate-[cf-burst-ring_900ms_var(--ease-out-soft)_120ms_both]"
        />
        {Array.from({ length: SPARKS }, (_, index) => (
          <span
            key={index}
            aria-hidden="true"
            style={
              {
                "--cf-angle": `${(360 / SPARKS) * index}deg`,
                "--cf-reach": `${-50 - (index % 3) * 12}px`,
                animationDelay: `${140 + (index % 4) * 30}ms`,
              } as React.CSSProperties
            }
            className="absolute top-1/2 left-1/2 -ml-[3px] h-3 w-1.5 origin-[50%_0] rounded-full bg-ember opacity-0 motion-safe:animate-[cf-burst-spark_800ms_var(--ease-out-soft)_both]"
          />
        ))}
        <span className="flex size-20 items-center justify-center rounded-full bg-ember/15 shadow-[0_0_48px_-6px_var(--color-ember)] ring-1 ring-ember/50 motion-safe:animate-[cf-burst-pop_520ms_var(--ease-out-soft)_both]">
          <Flame
            className="size-10 text-ember"
            fill="currentColor"
            aria-hidden="true"
          />
        </span>
      </div>
      <p
        aria-label={welcomeAmountLine(amount)}
        className="text-4xl font-extrabold tabular-nums motion-safe:animate-[cf-burst-rise_420ms_var(--ease-out-soft)_220ms_both]"
      >
        +{shown}
        <span className="ml-2 text-2xl font-bold text-ember">Embers</span>
      </p>
      <p className="text-sm text-text-secondary">{welcomeBody(amount)}</p>
      <Button type="button" className="mt-1 w-full" onClick={close} autoFocus>
        {WELCOME_START}
      </Button>
    </NoteDialog>
  );
}

/** The founder's note itself: his words, signed, one button. */
export function FounderNote({ onClose }: { onClose: () => void }) {
  return (
    <NoteDialog label={FOUNDER_NOTE_TITLE} onClose={onClose}>
      <span
        aria-hidden="true"
        className="grid size-16 place-items-center rounded-full border border-accent/40 bg-accent/10 shadow-[0_0_28px_-4px] shadow-accent/50"
      >
        <Heart className="size-7 fill-accent text-accent" />
      </span>
      <h2 className="text-2xl font-bold">{FOUNDER_NOTE_TITLE}</h2>
      <div className="flex flex-col gap-3 text-center">
        <p className="text-[1.05rem] leading-relaxed font-semibold text-text-primary">
          {FOUNDER_NOTE_LEAD}
        </p>
        <p className="leading-relaxed text-text-secondary">
          {FOUNDER_NOTE_BODY}{" "}
          <Heart
            aria-label="love"
            className="inline size-4 -translate-y-px fill-accent align-middle text-accent"
          />
        </p>
      </div>
      <div className="flex w-full flex-col items-center gap-1 border-t border-border pt-3 text-center">
        <p className="text-lg font-bold italic">{FOUNDER_NOTE_SIGN}</p>
        <p className="text-[0.7rem] font-bold tracking-[0.12em] text-text-muted uppercase">
          {FOUNDER_NOTE_ROLE}
        </p>
      </div>
      <Button type="button" className="mt-1 w-full" onClick={onClose} autoFocus>
        {FOUNDER_NOTE_GO}
      </Button>
    </NoteDialog>
  );
}

/**
 * On the Feed, once: the founder's note for a new player, and only then
 * whatever else was waiting (`after`, the intro's spotlight on the +),
 * so the two never stack. Closing it is remembered on the account.
 */
export function FounderNoteOnFeed({ after }: { after?: ReactNode }) {
  const [open, setOpen] = useState(true);
  if (!open) return <>{after}</>;
  return (
    <FounderNote
      onClose={() => {
        setOpen(false);
        void markWelcomeNoteSeenAction("founder-note");
      }}
    />
  );
}

/** Settings -> Help, "A note from Zach": the same note, any time. */
export function FounderNoteAgain({ label }: { label: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full cursor-pointer items-center justify-between py-3 text-left text-sm font-medium text-text-primary hover:text-accent"
      >
        {label}
        <ChevronRight className="size-4 text-text-muted" aria-hidden="true" />
      </button>
      {open && <FounderNote onClose={() => setOpen(false)} />}
    </>
  );
}
