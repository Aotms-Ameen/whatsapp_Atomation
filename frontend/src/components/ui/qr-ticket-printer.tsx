"use client";

import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Palette,
  Printer,
  QrCode,
  Sparkles,
} from "lucide-react";

import {
  QR_ART_STYLES,
  renderArtisticQr,
  type QrArtStyle,
} from "@/lib/qr-art-renderer";
import { cn } from "@/lib/utils";

export interface QrTicketPayload {
  /** Short title printed at the top of the ticket */
  title: string;
  /** The exact content / URL / WhatsApp link encoded inside the QR */
  content: string;
  /** Human-readable caption shown beneath the QR */
  subtitle?: string;
  /** Optional pre-rendered QR image (e.g. from Meta Graph API) */
  imageUrl?: string | null;
  /** Optional short link to copy or open */
  shortLink?: string | null;
  /** Small monospace tag (e.g. Meta code ID or "INSTANT") */
  badge?: string;
}

interface QrTicketPrinterProps {
  ticket: QrTicketPayload;
  /** Incrementing this number re-triggers the full thermal print animation */
  printRun: number;
  className?: string;
  presets?: { label: string; content: string; title: string; subtitle?: string }[];
  onSelectPreset?: (preset: {
    label: string;
    content: string;
    title: string;
    subtitle?: string;
  }) => void;
  onReprint?: () => void;
}

type PrintPhase = "typing" | "printing" | "cutting" | "ready";

const TYPING_MS = 850;
const FEED_MS = 1050;
const CUT_MS = 380;

const SERRATED_BOTTOM =
  "M0 0 H308 V10 " +
  Array.from({ length: 22 }, () => "l-7-5-7 5").join("") +
  " V0 Z";

export function QrTicketPrinter({
  ticket,
  printRun,
  className,
  presets,
  onSelectPreset,
  onReprint,
}: QrTicketPrinterProps) {
  const [phase, setPhase] = React.useState<PrintPhase>("ready");
  const [typedText, setTypedText] = React.useState(ticket.content);
  const [artStyle, setArtStyle] = React.useState<QrArtStyle>("fern");
  const [qrDataUrl, setQrDataUrl] = React.useState<string | null>(
    ticket.imageUrl ?? null,
  );
  const [copied, setCopied] = React.useState(false);

  // Render artistic scannable QR code on Canvas 2D whenever content or style changes
  React.useEffect(() => {
    const payload = (ticket.shortLink || ticket.content).trim() || "https://aotms.in";
    try {
      const url = renderArtisticQr(payload, artStyle, ticket.title);
      setQrDataUrl(url || ticket.imageUrl || null);
    } catch {
      setQrDataUrl(ticket.imageUrl ?? null);
    }
  }, [ticket.content, ticket.shortLink, ticket.imageUrl, ticket.title, artStyle]);

  // Thermal printer animation sequence driven on every printRun trigger
  React.useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const displaySource = ticket.content.trim() || ticket.title;

    if (prefersReduced) {
      setTypedText(displaySource);
      setPhase("ready");
      return;
    }

    let rafId = 0;
    const start = performance.now();
    setPhase("typing");
    setTypedText("");

    function step(now: number) {
      const elapsed = now - start;

      if (elapsed < TYPING_MS) {
        const ratio = Math.min(1, elapsed / TYPING_MS);
        const count = Math.max(1, Math.floor(displaySource.length * ratio));
        setTypedText(displaySource.slice(0, count));
        setPhase("typing");
        rafId = requestAnimationFrame(step);
        return;
      }

      setTypedText(displaySource);

      if (elapsed < TYPING_MS + FEED_MS) {
        setPhase("printing");
        rafId = requestAnimationFrame(step);
        return;
      }

      if (elapsed < TYPING_MS + FEED_MS + CUT_MS) {
        setPhase("cutting");
        rafId = requestAnimationFrame(step);
        return;
      }

      setPhase("ready");
    }

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [printRun, ticket.content, ticket.title]);

  React.useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copyContent() {
    const value = ticket.shortLink || ticket.content;
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      // Clipboard fallback ignored
    }
  }

  function downloadQr() {
    if (!qrDataUrl) return;
    const link = document.createElement("a");
    link.href = qrDataUrl;
    const slug = (ticket.title || "whatsapp-qr")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    link.download = `${slug || "qr-code"}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  const statusLabel =
    phase === "typing"
      ? "ENCODING INPUT"
      : phase === "printing"
        ? "PRINTING TICKET"
        : phase === "cutting"
          ? "CUTTING EDGE"
          : "TICKET READY";

  const ledActive = phase !== "ready";
  const ticketVisible = phase !== "typing";

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-[24px] border border-[#dce6f5] bg-white/90 p-5 shadow-[0_18px_45px_-28px_rgba(37,70,150,0.22)] backdrop-blur-xl sm:p-6",
        className,
      )}
    >
      {/* Top header strip matching LocalSearchTicket telemetry feel */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3 font-mono text-[10.5px] tracking-[0.16em] text-slate-500 uppercase">
        <span className="inline-flex items-center gap-2 font-semibold text-slate-800">
          <span className="relative inline-flex size-4 items-center justify-center rounded-full bg-[#3b69c7] text-white">
            <QrCode className="size-2.5" />
          </span>
          AOTMS QR PRINTER
        </span>
        <span className="inline-flex items-center gap-2">
          <span
            className={cn(
              "size-2 rounded-full transition-colors duration-300",
              phase === "ready"
                ? "bg-[#3b69c7]"
                : "animate-pulse bg-[#fb923c]",
            )}
          />
          <span className="font-semibold text-slate-700">{statusLabel}</span>
        </span>
      </div>

      {/* Thermal Printer Chassis + Animated Ticket Stage */}
      <div className="relative mx-auto mt-5 flex max-w-[440px] flex-col items-center">
        {/* Printer Machine Top Body */}
        <motion.div
          animate={
            phase === "printing"
              ? { y: [0, -1, 0.5, 0] }
              : phase === "cutting"
                ? { x: [0, -1.5, 1.5, 0] }
                : { x: 0, y: 0 }
          }
          transition={{
            duration: phase === "printing" ? 0.25 : 0.2,
            repeat: phase === "printing" ? Infinity : 0,
            ease: "easeInOut",
          }}
          className="relative z-20 w-full rounded-[20px] border border-[#c7daf6] bg-gradient-to-b from-[#f8fbff] via-white to-[#eef4fc] p-3.5 shadow-[0_14px_30px_-16px_rgba(59,105,199,0.28),inset_0_1px_0_rgba(255,255,255,0.95)]"
        >
          {/* Top bevel highlight */}
          <div className="flex items-center gap-3">
            {/* Dark OLED Display showing live typed content */}
            <div className="relative flex h-11 min-w-0 flex-1 items-center overflow-hidden rounded-xl border border-slate-800/80 bg-[#0f172a] px-3.5 shadow-[inset_0_2px_6px_rgba(0,0,0,0.55)]">
              <p className="truncate font-mono text-[13px] tracking-tight text-slate-100">
                {typedText || "Ready for content…"}
                <motion.span
                  animate={{ opacity: phase === "typing" ? [1, 0, 1] : 0 }}
                  transition={{ duration: 0.55, repeat: Infinity }}
                  className="ml-0.5 inline-block text-[#fb923c]"
                >
                  ▌
                </motion.span>
              </p>
            </div>

            {/* Tactile LED Power / Trigger Indicator */}
            <motion.button
              type="button"
              onClick={onReprint}
              title="Reprint ticket animation"
              whileHover={{ scale: 1.06 }}
              whileTap={{ scale: 0.92 }}
              className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border border-[#d6e2f5] bg-white shadow-[0_4px_10px_-3px_rgba(59,105,199,0.28),inset_0_1px_0_#fff] transition-colors hover:border-[#3b69c7]/40"
            >
              <span
                className={cn(
                  "size-4 rounded-full transition-all duration-300",
                  ledActive
                    ? "bg-[#fb923c] shadow-[0_0_14px_rgba(251,146,60,0.85)]"
                    : "bg-[#3b69c7] shadow-[0_0_10px_rgba(59,105,199,0.45)]",
                )}
              />
            </motion.button>
          </div>

          {/* Paper Exit Slot */}
          <div className="relative mt-3.5 h-2.5 w-full rounded-full bg-slate-900/90 shadow-[inset_0_2px_4px_rgba(0,0,0,0.8)]">
            {/* Animated Orange Cutter Beam */}
            <AnimatePresence>
              {phase === "cutting" ? (
                <motion.div
                  key={`cut-${printRun}`}
                  initial={{ left: "2%", opacity: 0.9 }}
                  animate={{ left: "92%", opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: CUT_MS / 1000, ease: "easeInOut" }}
                  className="absolute top-1/2 h-1.5 w-7 -translate-y-1/2 rounded-full bg-[#fb923c] shadow-[0_0_14px_#fb923c]"
                />
              ) : null}
            </AnimatePresence>
          </div>
        </motion.div>

        {/* Clipped Paper Feed Exit Chamber */}
        <div className="relative -mt-2 w-[88%] overflow-hidden pt-2 pb-5">
          <AnimatePresence mode="wait">
            <motion.div
              key={`${printRun}-${ticket.content}`}
              initial={{ y: -290, opacity: 0.9 }}
              animate={
                ticketVisible
                  ? {
                      y: phase === "ready" ? 10 : 0,
                      opacity: 1,
                    }
                  : { y: -290, opacity: 0.4 }
              }
              transition={
                phase === "ready"
                  ? { type: "spring", stiffness: 280, damping: 22 }
                  : { duration: FEED_MS / 1000, ease: [0.22, 1, 0.36, 1] }
              }
              className="relative mx-auto w-full"
            >
              {/* Crisp White Thermal Receipt Paper */}
              <div className="relative rounded-t-sm border-x border-t border-slate-200/90 bg-white px-5 pt-5 pb-4 shadow-[0_14px_32px_-16px_rgba(15,23,42,0.18)]">
                {/* Ticket Header */}
                <div className="flex items-start justify-between gap-2 border-b border-dashed border-slate-200 pb-3">
                  <div className="min-w-0">
                    <p className="font-mono text-[9.5px] font-semibold tracking-[0.18em] text-[#3b69c7] uppercase">
                      {ticket.badge || "WHATSAPP QR TICKET"}
                    </p>
                    <h3 className="mt-0.5 truncate text-[19px] font-bold tracking-tight text-slate-900">
                      {ticket.title || "Instant QR Code"}
                    </h3>
                  </div>
                  <span className="shrink-0 rounded-full border border-[#fed7aa] bg-[#fff7ed] px-2 py-0.5 font-mono text-[9.5px] font-semibold text-[#ea580c]">
                    SCANNABLE
                  </span>
                </div>

                {/* QR Code Frame */}
                <div
                  className={cn(
                    "relative mx-auto mt-4 flex aspect-square w-full max-w-[244px] items-center justify-center overflow-hidden rounded-2xl border p-2 transition-colors duration-300",
                    artStyle === "fern"
                      ? "border-[#cde5f9] bg-[#eaf5ff]"
                      : artStyle === "sunset"
                        ? "border-[#fed7aa]/80 bg-[#fffaf5]"
                        : "border-[#dce6f5] bg-[#f8fbff]",
                  )}
                >
                  {/* Corner Viewfinder Brackets */}
                  <span
                    className={cn(
                      "pointer-events-none absolute top-2 left-2 z-10 h-3.5 w-3.5 rounded-tl-md border-t-2 border-l-2",
                      artStyle === "fern" ? "border-[#1f5c24]" : "border-[#3b69c7]",
                    )}
                  />
                  <span
                    className={cn(
                      "pointer-events-none absolute top-2 right-2 z-10 h-3.5 w-3.5 rounded-tr-md border-t-2 border-r-2",
                      artStyle === "fern" ? "border-[#1f5c24]" : "border-[#3b69c7]",
                    )}
                  />
                  <span
                    className={cn(
                      "pointer-events-none absolute bottom-2 left-2 z-10 h-3.5 w-3.5 rounded-bl-md border-b-2 border-l-2",
                      artStyle === "fern" ? "border-[#1f5c24]" : "border-[#3b69c7]",
                    )}
                  />
                  <span
                    className={cn(
                      "pointer-events-none absolute right-2 bottom-2 z-10 h-3.5 w-3.5 rounded-br-md border-r-2 border-b-2",
                      artStyle === "fern" ? "border-[#4d9a2a]" : "border-[#fb923c]",
                    )}
                  />

                  {qrDataUrl ? (
                    <motion.img
                      key={`${artStyle}-${qrDataUrl.slice(0, 48)}`}
                      initial={{ scale: 0.94, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ duration: 0.32, ease: "easeOut" }}
                      alt={`QR code for ${ticket.title}`}
                      className="size-full rounded-xl object-contain shadow-xs"
                      src={qrDataUrl}
                    />
                  ) : (
                    <div className="grid size-full place-items-center text-slate-400">
                      <QrCode className="size-10" />
                    </div>
                  )}

                  {/* Printing scanline shimmer */}
                  {phase === "printing" ? (
                    <motion.div
                      initial={{ top: "8%" }}
                      animate={{ top: "88%" }}
                      transition={{
                        duration: 0.9,
                        repeat: Infinity,
                        repeatType: "reverse",
                        ease: "easeInOut",
                      }}
                      className="pointer-events-none absolute inset-x-3 z-10 h-0.5 rounded-full bg-[#fb923c] shadow-[0_0_10px_#fb923c]"
                    />
                  ) : null}
                </div>

                {/* Encoded Content Box */}
                <div className="mt-4 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2">
                  <p className="font-mono text-[9px] tracking-[0.14em] text-slate-400 uppercase">
                    {ticket.subtitle || "ENCODED PAYLOAD"}
                  </p>
                  <p className="mt-0.5 line-clamp-2 break-all font-mono text-[11.5px] font-medium text-slate-700">
                    {ticket.shortLink || ticket.content}
                  </p>
                </div>

                {/* Ticket Footer Metadata */}
                <div className="mt-3 flex items-center justify-between border-t border-dashed border-slate-200 pt-2.5 font-mono text-[9.5px] tracking-[0.12em] text-slate-400 uppercase">
                  <span>SCAN WITH CAMERA</span>
                  <span className="text-[#3b69c7]">AOTMS · LIVE</span>
                </div>
              </div>

              {/* Serrated Receipt Bottom Edge */}
              <svg
                aria-hidden="true"
                className="-mt-[1px] block h-3 w-full drop-shadow-[0_6px_6px_rgba(15,23,42,0.08)]"
                preserveAspectRatio="none"
                viewBox="0 0 308 11"
              >
                <path
                  d={SERRATED_BOTTOM}
                  fill="#ffffff"
                  stroke="#e2e8f0"
                  strokeWidth="1"
                />
              </svg>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Artistic QR Style Switcher */}
        <div className="mb-3 flex w-full flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/80 p-2">
          <span className="inline-flex items-center gap-1 px-1.5 text-[11px] font-semibold text-slate-500">
            <Palette className="size-3 text-[#3b69c7]" />
            Style:
          </span>
          {QR_ART_STYLES.map((styleOption) => {
            const selected = artStyle === styleOption.id;
            return (
              <motion.button
                key={styleOption.id}
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => setArtStyle(styleOption.id)}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-all",
                  selected
                    ? "border-[#3b69c7] bg-white text-slate-900 shadow-xs ring-2 ring-[#3b69c7]/15"
                    : "border-transparent bg-transparent text-slate-500 hover:bg-white/70 hover:text-slate-800",
                )}
              >
                <span
                  className="size-2.5 rounded-full ring-1 ring-black/10"
                  style={{
                    background: `linear-gradient(135deg, ${styleOption.swatch} 55%, ${styleOption.accent} 100%)`,
                  }}
                />
                {styleOption.label}
              </motion.button>
            );
          })}
        </div>

        {/* Ticket Action Bar (Download, Copy, Open, Reprint) */}
        <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.97 }}
            onClick={downloadQr}
            disabled={!qrDataUrl}
            className="dash-glass-btn-navy inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl px-3.5 text-[12px] font-semibold disabled:opacity-50"
          >
            <Download className="size-3.5" />
            Download PNG
          </motion.button>

          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.97 }}
            onClick={() => void copyContent()}
            className="dash-glass-btn inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl px-3.5 text-[12px] font-semibold text-slate-700"
          >
            {copied ? (
              <>
                <Check className="size-3.5 text-emerald-600" />
                Copied
              </>
            ) : (
              <>
                <Copy className="size-3.5 text-[#3b69c7]" />
                Copy Content
              </>
            )}
          </motion.button>

          {ticket.shortLink ? (
            <motion.a
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.97 }}
              href={ticket.shortLink}
              rel="noreferrer"
              target="_blank"
              className="dash-glass-btn inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-[12px] font-semibold text-slate-700"
            >
              <ExternalLink className="size-3.5 text-[#3b69c7]" />
              Open Link
            </motion.a>
          ) : null}

          {onReprint ? (
            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.97 }}
              onClick={onReprint}
              className="dash-glass-btn-orange inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl px-3.5 text-[12px] font-semibold"
            >
              <Printer className="size-3.5" />
              Reprint
            </motion.button>
          ) : null}
        </div>

        {/* Preset Selector Pills (matching LocalSearchTicket's bottom quick triggers) */}
        {presets && presets.length > 0 && onSelectPreset ? (
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2 border-t border-slate-200/70 pt-4">
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400">
              <Sparkles className="size-3 text-[#fb923c]" />
              Quick triggers:
            </span>
            {presets.map((preset) => {
              const active = ticket.content === preset.content;
              return (
                <motion.button
                  key={preset.label}
                  type="button"
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.96 }}
                  aria-pressed={active}
                  onClick={() => onSelectPreset(preset)}
                  className={cn(
                    "cursor-pointer rounded-full border px-3 py-1.5 font-mono text-[11px] font-medium transition-all",
                    active
                      ? "border-[#3b69c7] bg-[#3b69c7] text-white shadow-[0_6px_14px_-6px_rgba(59,105,199,0.6)]"
                      : "border-slate-200 bg-white text-slate-600 hover:border-[#3b69c7]/40 hover:text-[#3b69c7]",
                  )}
                >
                  {preset.label}
                </motion.button>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
}
