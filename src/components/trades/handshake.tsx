"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { Sheet } from "@/components/ui/sheet";
import { HANDSHAKE_SECONDS, readHandshake } from "@/lib/trades/handshake-link";
import { handshakeAction, redeemHandshakeAction } from "@/lib/trades/handshake-actions";
import type { TradeConfirmed } from "@/lib/trades/thread-trades";

import { EmberBurst, tradeBurst } from "./ember-burst";

/**
 * The trade handshake on the website: the code the side who said "We
 * traded" shows, and the scanner the other side points at it. The
 * founder (2026-11-29): "when the qr code opens, it should show a
 * countdown of 30 seconds before the qr code changes." Scanning it
 * confirms the trade face to face, which pays the full Embers; the app
 * draws the same two screens (mobile/src/handshake.tsx).
 */

/** How often the open code asks whether it has been scanned. */
const POLL_MS = 2000;

type Shown = { rows: string[]; expiresAt: number; url: string };

/** The code, its countdown, and the burst when the other side scans it. */
export function HandshakeCodeSheet({
  tradeId,
  withName,
  open,
  onClose,
  onConfirmed,
}: {
  tradeId: string;
  withName: string | null;
  open: boolean;
  onClose: () => void;
  onConfirmed: () => void;
}) {
  const [shown, setShown] = useState<Shown | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<TradeConfirmed | null>(null);
  const now = useNow(open && !done);

  const poll = useCallback(async () => {
    const result = await handshakeAction(tradeId).catch(() => null);
    if (!result) return;
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setError(null);
    if (result.state.status === "confirmed") {
      setDone(result.state);
      return;
    }
    const { rows, expiresInMs, url } = result.state;
    setShown({ rows, url, expiresAt: Date.now() + expiresInMs });
  }, [tradeId]);

  useEffect(() => {
    if (!open || done) return;
    const first = setTimeout(() => void poll(), 0);
    const timer = setInterval(() => void poll(), POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [open, done, poll]);

  /* A fresh code the moment the countdown runs out, not up to a poll later. */
  const left = shown ? Math.max(0, shown.expiresAt - now) : 0;
  useEffect(() => {
    if (!open || !shown || left > 0) return;
    const timer = setTimeout(() => void poll(), 0);
    return () => clearTimeout(timer);
  }, [open, shown, left, poll]);

  if (done) {
    return (
      <EmberBurst
        burst={tradeBurst(done)}
        onDone={() => {
          setDone(null);
          onConfirmed();
        }}
      />
    );
  }

  const seconds = Math.ceil(left / 1000);

  return (
    <Sheet float open={open} onClose={onClose} title="Your trade code">
      <div className="flex flex-col items-center gap-5 text-center">
        <div className="flex flex-col gap-1">
          <p className="text-lg font-extrabold text-text-primary">
            {withName ? `Show this to ${withName}` : "Show this to them"}
          </p>
          <p className="text-sm text-text-secondary">
            They scan it with cardflare and the trade is confirmed in person.
          </p>
        </div>

        <div className="rounded-[20px] bg-white p-4 shadow-[var(--shadow-glow)]">
          {shown ? (
            <QrSvg rows={shown.rows} size={240} label={shown.url} />
          ) : (
            <div className="size-[240px] animate-pulse rounded-[8px] bg-black/10" />
          )}
        </div>

        <Countdown left={left} seconds={seconds} />

        {error && <p className="text-sm text-danger">{error}</p>}
      </div>
    </Sheet>
  );
}

/** "New code in 24s" around a ring that drains over thirty seconds. */
function Countdown({ left, seconds }: { left: number; seconds: number }) {
  const r = 20;
  const circumference = 2 * Math.PI * r;
  const fraction = Math.min(1, left / (HANDSHAKE_SECONDS * 1000));
  return (
    <div className="flex items-center gap-3" aria-live="off">
      <svg width="48" height="48" viewBox="0 0 48 48" aria-hidden="true">
        <circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          strokeWidth="4"
          className="stroke-border"
        />
        <circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          strokeWidth="4"
          strokeLinecap="round"
          className={seconds <= 5 ? "stroke-ember" : "stroke-accent"}
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - fraction)}
          transform="rotate(-90 24 24)"
        />
        <text
          x="24"
          y="24"
          textAnchor="middle"
          dominantBaseline="central"
          className="fill-text-primary text-[15px] font-bold tabular-nums"
        >
          {seconds}
        </text>
      </svg>
      <p className="text-sm text-text-secondary tabular-nums">New code in {seconds}s</p>
    </div>
  );
}

/** A QR code's modules as one SVG path, black on the white card. */
export function QrSvg({
  rows,
  size,
  label,
}: {
  rows: string[];
  size: number;
  label: string;
}) {
  const n = rows.length;
  let d = "";
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) {
      if (row[x] === "1") d += `M${x} ${y}h1v1h-1z`;
    }
  });
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${n} ${n}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={`Trade code ${label}`}
    >
      {/* Black on the white card whatever the theme: a QR code is read by contrast. */}
      <path d={d} fill="black" />
    </svg>
  );
}

/** A clock that ticks four times a second while it is wanted. */
function useNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [running]);
  return now;
}

/* ---------------------------------------------------------------- */

interface DetectorLike {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}

/**
 * Scanning the other side's code. The browser's own barcode reader
 * where it has one (Chrome, Edge, Android); elsewhere, the plain way
 * that always works: their code is a cardflare.gg link, so a phone's
 * own camera opens it, and this says so.
 */
export function HandshakeScanSheet({
  open,
  onClose,
  onConfirmed,
}: {
  open: boolean;
  onClose: () => void;
  onConfirmed: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  /* Read when the sheet opens, which is always in a browser. */
  const supported =
    typeof window !== "undefined" &&
    "BarcodeDetector" in window &&
    Boolean(navigator.mediaDevices?.getUserMedia);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<TradeConfirmed | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    if (!open || done || !supported) return;
    const Detector = (
      window as unknown as { BarcodeDetector: new (o: object) => DetectorLike }
    ).BarcodeDetector;
    const detector = new Detector({ formats: ["qr_code"] });
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const tick = async () => {
      if (stopped) return;
      const element = video.current;
      if (element && element.readyState >= 2 && !busy.current) {
        const found = await detector.detect(element).catch(() => []);
        const token = found.map((code) => readHandshake(code.rawValue)).find(Boolean);
        if (token) {
          busy.current = true;
          const result = await redeemHandshakeAction(token).catch(() => null);
          busy.current = false;
          if (result?.ok) {
            setDone(result.trade);
            return;
          }
          setError(result ? result.message : "Could not reach cardflare. Try again.");
        }
      }
      timer = setTimeout(() => void tick(), 250);
    };

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment" } })
      .then((media) => {
        stream = media;
        if (stopped) {
          media.getTracks().forEach((track) => track.stop());
          return;
        }
        if (video.current) {
          video.current.srcObject = media;
          void video.current.play().catch(() => {});
        }
        void tick();
      })
      .catch(() =>
        setError("The camera is off for this site. Use your phone's camera instead."),
      );

    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [open, done, supported]);

  if (done) {
    return (
      <EmberBurst
        burst={tradeBurst(done)}
        onDone={() => {
          setDone(null);
          onConfirmed();
        }}
      />
    );
  }

  return (
    <Sheet float open={open} onClose={onClose} title="Scan their code">
      <div className="flex flex-col items-center gap-4 text-center">
        <p className="text-lg font-extrabold text-text-primary">Scan their code</p>
        {!supported ? (
          <p className="max-w-xs text-sm text-text-secondary">
            Open your phone&rsquo;s camera and point it at the code on their screen. It
            opens cardflare and confirms the trade.
          </p>
        ) : (
          <div className="relative aspect-square w-full max-w-[320px] overflow-hidden rounded-[20px] bg-black">
            <video ref={video} muted playsInline className="size-full object-cover" />
            <span
              aria-hidden="true"
              className="absolute inset-[18%] rounded-[16px] border-2 border-accent shadow-[0_0_0_999px_rgb(0_0_0/0.35)]"
            />
          </div>
        )}
        <p className="text-xs text-text-muted">Scanning pays you both full Embers.</p>
        {error && <p className="text-sm text-danger">{error}</p>}
      </div>
    </Sheet>
  );
}
