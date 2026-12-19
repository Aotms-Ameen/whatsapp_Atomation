import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

import type { IntegrationId } from "../integrations-catalog";

/**
 * Brand marks for the automations gallery, drawn inline so the page ships no
 * extra icon dependency and no external image host. The colours are the
 * vendors' own identities, not UI role tokens, so they live here beside the
 * art instead of in `globals.css`. The tile is decorative: the app name is
 * always rendered as text next to it.
 */
const MARKS: Record<IntegrationId, ReactNode> = {
  // Zoho's identity is the four coloured tiles spelling the wordmark.
  "zoho-crm": (
    <>
      <rect x="1.75" y="1.75" width="9.5" height="9.5" rx="2.2" fill="#E4483D" />
      <rect x="12.75" y="1.75" width="9.5" height="9.5" rx="2.2" fill="#2BA24C" />
      <rect x="1.75" y="12.75" width="9.5" height="9.5" rx="2.2" fill="#2E7DD1" />
      <rect x="12.75" y="12.75" width="9.5" height="9.5" rx="2.2" fill="#F2A33C" />
      <g
        fill="#ffffff"
        fontFamily="Arial, Helvetica, sans-serif"
        fontSize="6.5"
        fontWeight="700"
        textAnchor="middle"
      >
        <text x="6.5" y="8.85">
          Z
        </text>
        <text x="17.5" y="8.85">
          O
        </text>
        <text x="6.5" y="19.85">
          H
        </text>
        <text x="17.5" y="19.85">
          O
        </text>
      </g>
    </>
  ),
  // Google Sheets: green document with a folded corner and a white grid.
  "google-sheets": (
    <>
      <path
        d="M6.5 2A2.5 2.5 0 0 0 4 4.5v15A2.5 2.5 0 0 0 6.5 22h11a2.5 2.5 0 0 0 2.5-2.5V7.5L14.5 2H6.5Z"
        fill="#0F9D58"
      />
      <path d="M14.5 2v4a1.5 1.5 0 0 0 1.5 1.5h4L14.5 2Z" fill="#87CEAC" />
      <rect
        x="8"
        y="10.25"
        width="8"
        height="6.75"
        rx="1"
        fill="none"
        stroke="#ffffff"
        strokeWidth="1.3"
      />
      <path d="M8 13.6h8M12 10.25v6.75" stroke="#ffffff" strokeWidth="1.3" />
    </>
  ),
  // Google Calendar: the blue-bordered page with its date.
  "google-calendar": (
    <>
      <rect
        x="3"
        y="4.5"
        width="18"
        height="16.5"
        rx="3"
        fill="#ffffff"
        stroke="#1A73E8"
        strokeWidth="1.8"
      />
      <path d="M4.8 9.8h14.4" stroke="#1A73E8" strokeWidth="1.6" />
      <path
        d="M8 2.8v3.4M16 2.8v3.4"
        stroke="#1A73E8"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <text
        x="12"
        y="17.7"
        fill="#1A73E8"
        fontFamily="Arial, Helvetica, sans-serif"
        fontSize="6.8"
        fontWeight="700"
        textAnchor="middle"
      >
        31
      </text>
    </>
  ),
  // Slack: four rounded bars in the hash arrangement, one per brand colour.
  slack: (
    <>
      <rect x="8.6" y="3.5" width="2.8" height="17" rx="1.4" fill="#36C5F0" />
      <rect x="12.6" y="3.5" width="2.8" height="17" rx="1.4" fill="#E01E5A" />
      <rect x="3.5" y="8.6" width="17" height="2.8" rx="1.4" fill="#ECB22E" />
      <rect x="3.5" y="12.6" width="17" height="2.8" rx="1.4" fill="#2EB67D" />
    </>
  ),
};

export function IntegrationMark({
  id,
  className,
}: {
  id: IntegrationId;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-11 shrink-0 place-items-center rounded-xl bg-white shadow-sm ring-1 ring-black/5",
        className,
      )}
    >
      <svg viewBox="0 0 24 24" className="size-7" xmlns="http://www.w3.org/2000/svg">
        {MARKS[id]}
      </svg>
    </span>
  );
}
