"use client";

import * as React from "react";
import { Check, ChevronLeft, ChevronRight, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type GuideStep = {
  id: string;
  title: string;
  body: string;
};

/** Tips for the workspace address book, keyed to `data-tour` attributes. */
export const ADDRESS_BOOK_GUIDE_STEPS: GuideStep[] = [
  {
    id: "address-actions",
    title: "Add, import or export",
    body: "Add one contact, import a CSV with Name, Phone, Email and Labels, or export whatever the list is currently showing.",
  },
  {
    id: "address-search",
    title: "Find anyone in a keystroke",
    body: "Search a name, number, email or label. Phone numbers match once you have typed three digits.",
  },
  {
    id: "address-labels",
    title: "Filter by label",
    body: "Labels group the address book — VIP, wholesale, follow-up. Pick one to narrow the list to that label.",
  },
  {
    id: "address-filters",
    title: "Filter the list",
    body: "Open Filters to narrow by email, date added or last seen on WhatsApp. Filters combine with search and label chips, and Clear all filters resets everything.",
  },
  {
    id: "address-list",
    title: "A–Z directory",
    body: "Contacts are grouped alphabetically. Pick a row to open it on the right, or on its own on smaller screens.",
  },
  {
    id: "address-detail",
    title: "Contact card",
    body: "Copy the number, jump into an Inbox chat, open WhatsApp or start a call, and edit labels from one place.",
  },
];

const SPOTLIGHT_PADDING = 6;

function targetOf(id: string): Element | null {
  if (typeof document === "undefined") return null;
  const el = document.querySelector(`[data-tour="${id}"]`);
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return null;
  return el;
}

type Rect = { top: number; left: number; width: number; height: number };

/**
 * Compact address-book guide: dims the page around the current section and
 * pins one tips card to the bottom of the screen with progress dots.
 */
export default function ContactsGuide({
  onClose,
  steps: providedSteps = ADDRESS_BOOK_GUIDE_STEPS,
}: {
  onClose: () => void;
  steps?: GuideStep[];
}) {
  // Keep only the steps whose section is actually rendered (an empty address
  // book hides the list and detail panes). The component mounts when opened.
  const [steps] = React.useState<GuideStep[]>(() =>
    providedSteps.filter((step) => targetOf(step.id)),
  );
  const [index, setIndex] = React.useState(0);
  const [rect, setRect] = React.useState<Rect | null>(null);
  const nextRef = React.useRef<HTMLButtonElement>(null);
  const titleId = "address-guide-title";
  const bodyId = "address-guide-body";

  React.useEffect(() => {
    if (steps.length === 0) onClose();
  }, [steps, onClose]);

  const step = steps[index] || null;
  const isLast = index === steps.length - 1;

  React.useEffect(() => {
    if (!step) return undefined;
    let raf = 0;
    const measure = () => {
      const el = targetOf(step.id);
      if (!el) return;
      const r = el.getBoundingClientRect();
      setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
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
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      } else if (event.key === "ArrowRight") {
        setIndex((current) => Math.min(steps.length - 1, current + 1));
      } else if (event.key === "ArrowLeft") {
        setIndex((current) => Math.max(0, current - 1));
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, steps.length]);

  React.useEffect(() => {
    if (step && rect) nextRef.current?.focus();
  }, [step, rect]);

  if (!step || !rect) return null;

  const ringStyle: React.CSSProperties = {
    position: "fixed",
    top: rect.top - SPOTLIGHT_PADDING,
    left: rect.left - SPOTLIGHT_PADDING,
    width: rect.width + SPOTLIGHT_PADDING * 2,
    height: rect.height + SPOTLIGHT_PADDING * 2,
    borderRadius: 16,
    boxShadow:
      "0 0 0 2px var(--brand), 0 0 0 9999px color-mix(in oklab, var(--foreground) 58%, transparent)",
    pointerEvents: "none",
    zIndex: 71,
    transition: "top 160ms ease, left 160ms ease, width 160ms ease, height 160ms ease",
  };

  return (
    <>
      {/* Blocks interaction with the page behind the guide */}
      <div aria-hidden="true" className="fixed inset-0 z-[70]" />
      <div aria-hidden="true" style={ringStyle} />
      <div
        aria-describedby={bodyId}
        aria-labelledby={titleId}
        aria-modal="true"
        className="animate-in slide-in-from-bottom-2 fade-in fixed bottom-4 left-1/2 z-[72] w-[min(420px,calc(100vw-2rem))] -translate-x-1/2 rounded-2xl border border-border bg-card p-4 text-foreground shadow-2xl"
        role="dialog"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <span
              aria-hidden="true"
              className="size-2 shrink-0 rounded-full bg-brand ring-4 ring-brand/15"
            />
            <p className="text-[10px] font-semibold tracking-[0.14em] text-brand uppercase">
              Address book tips
            </p>
            <span className="font-mono text-[10px] text-muted-foreground">
              {index + 1}/{steps.length}
            </span>
          </div>
          <button
            aria-label="Close tips"
            className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            onClick={onClose}
            type="button"
          >
            <X className="size-3.5" />
          </button>
        </div>

        <h3 className="mt-2 text-sm font-semibold text-foreground" id={titleId}>
          {step.title}
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground" id={bodyId}>
          {step.body}
        </p>

        <div className="mt-3 flex items-center justify-between gap-3 border-t border-border pt-3">
          <div aria-hidden="true" className="flex items-center gap-1.5">
            {steps.map((item, dotIndex) => (
              <span
                className={cn(
                  "h-1.5 rounded-full transition-all",
                  dotIndex === index ? "w-5 bg-brand" : "w-1.5 bg-border",
                )}
                key={item.id}
              />
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              disabled={index === 0}
              onClick={() => setIndex((current) => Math.max(0, current - 1))}
              size="sm"
              type="button"
              variant="outline"
            >
              <ChevronLeft />
              Back
            </Button>
            <Button
              onClick={() => {
                if (isLast) onClose();
                else setIndex((current) => Math.min(steps.length - 1, current + 1));
              }}
              ref={nextRef}
              size="sm"
              type="button"
              variant="brand"
            >
              {isLast ? "Finish" : "Next"}
              {isLast ? <Check /> : <ChevronRight />}
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}
