"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

export type TourStep = {
  id: string;
  title: string;
  body: string;
};

/**
 * Default steps for the AOTMS CRM contacts screen. A caller whose screen
 * differs (the workspace Contacts page has no campaign picker) passes its own
 * `steps` array using the same `data-tour` attribute names.
 */
export const CONTACTS_TOUR_STEPS: TourStep[] = [
  {
    id: "header-actions",
    title: "Add or import contacts",
    body: "Download the CSV template, upload a whole campaign sheet, or add a single contact by hand.",
  },
  {
    id: "filters",
    title: "Find a contact fast",
    body: "Search by name, phone, email or identity, or pick a campaign and switch to the saved directory.",
  },
  {
    id: "grid",
    title: "Your contacts",
    body: "Each card shows phone, email, identity and segment. In the saved directory, select contacts with the checkboxes for bulk export or delete.",
  },
  {
    id: "card-actions",
    title: "Contact actions",
    body: "Edit the profile, open a WhatsApp chat, start a call, or delete this contact.",
  },
  {
    id: "pagination",
    title: "Page controls",
    body: "Use Previous and Next to browse the list, 12 contacts at a time.",
  },
];

const SPOTLIGHT_PADDING = 8;
const TOOLTIP_WIDTH = 320;
const VIEWPORT_MARGIN = 12;
const MOBILE_BREAKPOINT = 640;

function targetOf(id: string): Element | null {
  if (typeof document === "undefined") return null;
  const el = document.querySelector(`[data-tour="${id}"]`);
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return null;
  return el;
}

type Rect = { top: number; left: number; width: number; height: number };

export default function ContactsTour({
  onClose,
  steps: providedSteps,
}: {
  onClose: () => void;
  steps?: TourStep[];
}) {
  // Collect the steps whose target is actually on screen (an empty list or a
  // campaign view hides some of them). The component mounts only when opened.
  const [steps] = React.useState<TourStep[]>(() =>
    (providedSteps || CONTACTS_TOUR_STEPS).filter((step) => targetOf(step.id)),
  );
  const [index, setIndex] = React.useState(0);
  const [rect, setRect] = React.useState<Rect | null>(null);
  const [viewport, setViewport] = React.useState({ w: 0, h: 0 });
  const nextRef = React.useRef<HTMLButtonElement>(null);
  const titleId = "contacts-tour-title";
  const bodyId = "contacts-tour-body";

  // Close automatically when the page has nothing to point at.
  React.useEffect(() => {
    if (steps.length === 0) onClose();
  }, [steps, onClose]);

  const step = steps[index] || null;

  // Track the target's position while the tour is open (scroll, resize, layout).
  React.useEffect(() => {
    if (!step) return undefined;
    let raf = 0;
    const measure = () => {
      const el = targetOf(step.id);
      if (!el) return;
      const r = el.getBoundingClientRect();
      setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    };

    const el = targetOf(step.id);
    if (el && "scrollIntoView" in el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ block: "center", inline: "nearest", behavior: "smooth" });
    }
    schedule();
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
    };
  }, [step]);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const hasRect = Boolean(rect);
  React.useEffect(() => {
    if (!step || !hasRect) return;
    nextRef.current?.focus();
  }, [step, hasRect]);

  if (!step || !rect) return null;

  const isMobile = viewport.w < MOBILE_BREAKPOINT;
  let tooltipStyle: React.CSSProperties;
  if (isMobile) {
    tooltipStyle = { left: VIEWPORT_MARGIN, right: VIEWPORT_MARGIN, bottom: VIEWPORT_MARGIN };
  } else {
    const width = Math.min(TOOLTIP_WIDTH, viewport.w - VIEWPORT_MARGIN * 2);
    const belowSpace = viewport.h - (rect.top + rect.height + SPOTLIGHT_PADDING);
    const aboveSpace = rect.top - SPOTLIGHT_PADDING;
    const placeBelow = belowSpace >= 200 || belowSpace >= aboveSpace;
    let left = rect.left + rect.width / 2 - width / 2;
    left = Math.max(VIEWPORT_MARGIN, Math.min(left, viewport.w - width - VIEWPORT_MARGIN));
    tooltipStyle = placeBelow
      ? { top: rect.top + rect.height + SPOTLIGHT_PADDING + 8, left, width }
      : { bottom: viewport.h - (rect.top - SPOTLIGHT_PADDING) + 8, left, width };
  }

  const ringStyle: React.CSSProperties = {
    position: "fixed",
    top: rect.top - SPOTLIGHT_PADDING,
    left: rect.left - SPOTLIGHT_PADDING,
    width: rect.width + SPOTLIGHT_PADDING * 2,
    height: rect.height + SPOTLIGHT_PADDING * 2,
    borderRadius: 14,
    boxShadow: "0 0 0 9999px rgba(15, 23, 42, 0.6)",
    pointerEvents: "none",
    zIndex: 71,
    transition: "top 150ms ease, left 150ms ease, width 150ms ease, height 150ms ease",
  };

  const isLast = index === steps.length - 1;

  return (
    <>
      {/* Blocks interaction with the page behind the tour */}
      <div className="fixed inset-0 z-[70]" aria-hidden="true" />
      <div style={ringStyle} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        style={{ ...tooltipStyle, position: "fixed", zIndex: 72 }}
        className="animate-in fade-in rounded-2xl border border-border bg-card p-4 text-foreground shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] tracking-wide text-brand uppercase">
              Step {index + 1} of {steps.length}
            </p>
            <h3 id={titleId} className="mt-0.5 text-sm font-semibold text-foreground">
              {step.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tour"
            className="cursor-pointer rounded-lg p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="size-3.5" />
          </button>
        </div>

        <p id={bodyId} className="mt-2 text-xs leading-relaxed font-normal text-muted-foreground">
          {step.body}
        </p>

        <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-3">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
          >
            Skip tour
          </button>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
              disabled={index === 0}
              className="flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-normal text-foreground hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="size-3.5" />
              <span>Back</span>
            </button>
            {isLast ? (
              <button
                ref={nextRef}
                type="button"
                onClick={onClose}
                className="cursor-pointer rounded-lg bg-brand px-3 py-1.5 text-xs font-medium text-brand-foreground hover:bg-brand/90"
              >
                Done
              </button>
            ) : (
              <button
                ref={nextRef}
                type="button"
                onClick={() => setIndex((i) => Math.min(steps.length - 1, i + 1))}
                className="flex cursor-pointer items-center gap-1 rounded-lg bg-brand px-3 py-1.5 text-xs font-medium text-brand-foreground hover:bg-brand/90"
              >
                <span>Next</span>
                <ChevronRight className="size-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
