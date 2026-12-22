"use client";

import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

const STEPS = [
  {
    id: 'header-actions',
    title: 'Add or import contacts',
    body: 'Download the CSV template, upload a whole campaign sheet, or add a single contact by hand.'
  },
  {
    id: 'filters',
    title: 'Find a contact fast',
    body: 'Search by name, phone, email or identity, or pick a campaign and switch to the saved directory.'
  },
  {
    id: 'grid',
    title: 'Your contacts',
    body: 'Each card shows phone, email, identity and segment. In the saved directory, select contacts with the checkboxes for bulk export or delete.'
  },
  {
    id: 'card-actions',
    title: 'Contact actions',
    body: 'Edit the profile, open a WhatsApp chat, start a call, or delete this contact.'
  },
  {
    id: 'pagination',
    title: 'Page controls',
    body: 'Use Previous and Next to browse the list, 12 contacts at a time.'
  }
];

const SPOTLIGHT_PADDING = 8;
const TOOLTIP_WIDTH = 320;
const VIEWPORT_MARGIN = 12;
const MOBILE_BREAKPOINT = 640;

function targetOf(id) {
  if (typeof document === 'undefined') return null;
  const el = document.querySelector(`[data-tour="${id}"]`);
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return null;
  return el;
}

export default function ContactsTour({ onClose }) {
  // Collect the steps whose target is actually on screen (an empty list or a
  // campaign view hides some of them). The component mounts only when opened.
  const [steps] = useState(() => STEPS.filter((step) => targetOf(step.id)));
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState(null);
  const [viewport, setViewport] = useState({ w: 0, h: 0 });
  const nextRef = useRef(null);
  const titleId = 'contacts-tour-title';
  const bodyId = 'contacts-tour-body';

  // Close automatically when the page has nothing to point at.
  useEffect(() => {
    if (steps.length === 0) onClose();
  }, [steps, onClose]);

  const step = steps[index] || null;

  // Track the target's position while the tour is open (scroll, resize, layout).
  useEffect(() => {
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
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
    }
    schedule();
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
    };
  }, [step]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const hasRect = Boolean(rect);
  useEffect(() => {
    if (!step || !hasRect) return;
    nextRef.current?.focus();
  }, [step, hasRect]);

  if (!step || !rect) return null;

  const isMobile = viewport.w < MOBILE_BREAKPOINT;
  let tooltipStyle;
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

  const ringStyle = {
    position: 'fixed',
    top: rect.top - SPOTLIGHT_PADDING,
    left: rect.left - SPOTLIGHT_PADDING,
    width: rect.width + SPOTLIGHT_PADDING * 2,
    height: rect.height + SPOTLIGHT_PADDING * 2,
    borderRadius: 14,
    boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.6)',
    pointerEvents: 'none',
    zIndex: 71,
    transition: 'top 150ms ease, left 150ms ease, width 150ms ease, height 150ms ease'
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
        style={{ ...tooltipStyle, position: 'fixed', zIndex: 72 }}
        className="bg-white border border-slate-200 rounded-2xl shadow-xl p-4 text-slate-900 animate-in fade-in"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-mono uppercase tracking-wide text-sky-600">
              Step {index + 1} of {steps.length}
            </p>
            <h3 id={titleId} className="text-sm font-semibold text-slate-800 mt-0.5">
              {step.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tour"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <p id={bodyId} className="text-xs text-slate-600 mt-2 leading-relaxed font-normal">
          {step.body}
        </p>

        <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="text-xs text-slate-500 hover:text-slate-700 underline underline-offset-2 cursor-pointer"
          >
            Skip tour
          </button>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
              disabled={index === 0}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-normal flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
            {isLast ? (
              <button
                ref={nextRef}
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium cursor-pointer"
              >
                Done
              </button>
            ) : (
              <button
                ref={nextRef}
                type="button"
                onClick={() => setIndex((i) => Math.min(steps.length - 1, i + 1))}
                className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium flex items-center gap-1 cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
