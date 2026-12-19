"use client";

import * as React from "react";

/**
 * Shared pieces of AOTMS's CRM Integrations (lead sources such as Google
 * Sheets, Facebook lead forms, JustDial and 99acres). Everything here mirrors
 * the CRM's own Integrations screens, so a source set up on either site looks
 * and behaves the same.
 */

export const INTEGRATIONS_PATH = "/workspace/aotms/integrations";

/**
 * The address vendors post leads to. It is the CRM's own API host (the same
 * one crm.aotms.com shows), so a URL already pasted into JustDial or Meta
 * keeps working.
 */
export const CRM_WEBHOOK_BASE = (
  process.env.NEXT_PUBLIC_CRM_WEBHOOK_BASE ?? "https://api.academyoftechmasters.com/api"
).replace(/\/+$/, "");

export interface CatalogItem {
  type: string;
  name: string;
  description: string;
}

export interface Integration extends CatalogItem {
  _id: string;
  status?: string;
  webhookKey?: string;
  totalLeadsImported?: number;
  config?: Record<string, unknown> & { sheetSources?: SheetSourceSaved[]; sheetId?: string; gid?: string; sheetRange?: string };
  fieldMapping?: Record<string, string>;
  defaultCampaign?: { _id: string } | null;
  defaultAssignedTo?: { _id: string } | null;
  inboundEvents?: { status: string; message?: string; at?: string }[];
}

export interface SheetSourceSaved {
  sheetId?: string;
  gid?: string;
  sheetRange?: string;
  name?: string;
  fieldMapping?: Record<string, string>;
  allowedColumns?: Record<string, boolean>;
  extraColumns?: string[];
  campaign?: string;
  assignedTo?: string;
  columns?: string[];
}

const LOGO_COLORS: Record<string, string> = {
  justdial: "#E87722",
  whatsapp: "#25D366",
  whatsapp_cloud: "#25D366",
  "99acres": "#E01E1E",
  callerdesk: "#FF5722",
  housing: "#F26522",
  facebook: "#1877F2",
  indiamart: "#E31E25",
  knowlarity: "#6C3483",
  magicbricks: "#E74C3C",
  maqsam: "#C0392B",
  sulekha: "#FF6B35",
  tradeindia: "#0066CC",
  google_sheets: "#0F9D58",
  google_meet: "#00BCD4",
  zoho: "#E42527",
};

const LOGOS: Record<string, string> = {
  google_sheets: "https://upload.wikimedia.org/wikipedia/commons/3/30/Google_Sheets_logo_%282014-2020%29.svg",
  whatsapp: "https://upload.wikimedia.org/wikipedia/commons/6/6b/WhatsApp.svg",
  whatsapp_cloud: "https://upload.wikimedia.org/wikipedia/commons/6/6b/WhatsApp.svg",
  facebook: "https://upload.wikimedia.org/wikipedia/commons/b/b8/2021_Facebook_icon.svg",
};

const DOMAINS: Record<string, string> = {
  facebook: "facebook.com",
  justdial: "justdial.com",
  "99acres": "99acres.com",
  callerdesk: "callerdesk.io",
  google_meet: "meet.google.com",
  housing: "housing.com",
  indiamart: "indiamart.com",
  knowlarity: "knowlarity.com",
  magicbricks: "magicbricks.com",
  maqsam: "maqsam.com",
  sulekha: "sulekha.com",
  tradeindia: "tradeindia.com",
  zoho: "zoho.com",
};

/** The brand's logo, then its favicon, then coloured initials. */
export function IntegrationLogo({ type, name, size = 36 }: { type: string; name?: string; size?: number }) {
  const sources = [
    ...(LOGOS[type] ? [LOGOS[type]] : []),
    ...(DOMAINS[type] ? [`https://www.google.com/s2/favicons?domain=${DOMAINS[type]}&sz=128`] : []),
  ];
  const [index, setIndex] = React.useState(0);

  if (index < sources.length) {
    return (
      <span
        className="grid shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-white shadow-xs"
        style={{ width: size, height: size, padding: size * 0.14 }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img alt="" className="size-full object-contain" onError={() => setIndex((i) => i + 1)} src={sources[index]} />
      </span>
    );
  }
  return (
    <span
      className="grid shrink-0 place-items-center rounded-lg font-bold text-white"
      style={{ width: size, height: size, background: LOGO_COLORS[type] ?? "var(--brand)", fontSize: size * 0.35 }}
    >
      {(name || type || "IN").slice(0, 2).toUpperCase()}
    </span>
  );
}

export interface ConfigField {
  key: string;
  label: string;
  placeholder: string;
  hint?: string;
}

export const CONFIG_FIELDS: Record<string, ConfigField[]> = {
  facebook: [
    { key: "pageAccessToken", label: "Page Access Token", placeholder: "EAAxxxxxxxx", hint: "Meta App Dashboard > Page token with leads_retrieval permission" },
    { key: "pageId", label: "Facebook Page ID", placeholder: "123456789" },
    { key: "formId", label: "Lead Form ID (optional)", placeholder: "Leave blank to capture all forms" },
    { key: "webhookVerifyToken", label: "Webhook Verify Token", placeholder: "your_custom_verify_token", hint: "Same value you enter on Meta when verifying the callback URL" },
    { key: "appSecret", label: "Meta App Secret (optional)", placeholder: "From Meta App Dashboard > Settings > Basic", hint: "When set, deliveries without a valid X-Hub-Signature-256 are rejected" },
  ],
  whatsapp_cloud: [
    { key: "accessToken", label: "Permanent Access Token", placeholder: "EAAxxxxxxxx", hint: "From Meta Business App > WhatsApp > API Setup" },
    { key: "phoneNumberId", label: "Phone Number ID", placeholder: "123456789", hint: "From Meta Business App > WhatsApp > API Setup" },
    { key: "wabaId", label: "WhatsApp Business Account ID", placeholder: "123456789" },
    { key: "webhookVerifyToken", label: "Webhook Verify Token", placeholder: "your_custom_verify_token", hint: "Any random string — you set this on Meta side too" },
  ],
  whatsapp: [
    { key: "apiKey", label: "API Key", placeholder: "Enter your WhatsApp API key" },
    { key: "webhookVerifyToken", label: "Webhook Verify Token", placeholder: "your_verify_token" },
  ],
  knowlarity: [
    { key: "apiKey", label: "API Key", placeholder: "Your Knowlarity x-api-key", hint: "From Knowlarity Developer Portal" },
    { key: "accessToken", label: "Access Token / Authorization", placeholder: "Bearer xxxxxxxx" },
    { key: "virtualNumber", label: "Virtual Number (SR Number)", placeholder: "+918xxxxxxxxx" },
  ],
  callerdesk: [
    { key: "apiKey", label: "API Key", placeholder: "Your CallerDesk API key", hint: "From CallerDesk Dashboard > API" },
    { key: "did", label: "DID / Virtual Number", placeholder: "+918xxxxxxxxx" },
  ],
  maqsam: [
    { key: "apiKey", label: "API Key", placeholder: "Your Maqsam API key" },
    { key: "apiSecret", label: "API Secret", placeholder: "Your Maqsam API secret" },
    { key: "did", label: "DID Number", placeholder: "+971xxxxxxxxx" },
  ],
};

/** Sources that post leads to a webhook URL the CRM generates on activation. */
export const GENERIC_WEBHOOK_TYPES = ["justdial", "facebook", "zoho", "99acres", "housing", "indiamart", "magicbricks", "sulekha", "tradeindia", "webhook"];

export const emptyFieldMapping = (): Record<string, string> => ({
  name: "",
  phone: "",
  email: "",
  location: "",
  interested: "",
  alternatePhone: "",
  collegeName: "",
  lastQualification: "",
  mode: "",
  budget: "",
});

/** A Google Sheet link or bare id → its id, tab gid and tab name. */
export function parseSheetUrlOrId(input: string) {
  const str = (input ?? "").trim();
  let sheetId = str;
  let gid = "";
  let tabName = "";
  const idMatch = str.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (idMatch?.[1]) sheetId = idMatch[1];
  const gidMatch = str.match(/[#&?]gid=([0-9]+)/);
  if (gidMatch?.[1]) gid = gidMatch[1];
  const sheetMatch = str.match(/[#&?]sheet=([^&#]+)/);
  if (sheetMatch?.[1]) {
    try {
      tabName = decodeURIComponent(sheetMatch[1]);
    } catch {
      tabName = sheetMatch[1];
    }
  }
  return { sheetId, gid, tabName };
}

/** Matches sheet columns to CRM lead fields by keyword, as the CRM does. */
export function autoMapFields(columns: string[] = []) {
  const mapping = emptyFieldMapping();
  const lower = columns.map((c) => ({ original: c, lower: String(c).toLowerCase().replace(/[^a-z0-9]/g, "") }));
  const find = (patterns: string[]) => {
    for (const pat of patterns) {
      const match = lower.find((c) => c.lower.includes(pat));
      if (match) return match.original;
    }
    return "";
  };
  mapping.name = find(["fullname", "candidatename", "studentname", "leadname", "candidate", "name"]);
  mapping.phone = find(["phonenumber", "contactnumber", "studentphone", "mobile", "contact", "phone"]);
  mapping.email = find(["emailaddress", "emailid", "email"]);
  mapping.location = find(["city", "location", "town", "address"]);
  mapping.interested = find(["interested", "intersted", "course", "program", "training", "domain", "stream", "module"]);
  mapping.collegeName = find(["collegename", "college", "university", "institute"]);
  mapping.lastQualification = find(["qualification", "degree", "education", "branch"]);
  mapping.mode = find(["mode", "trainingmode", "batchmode"]);
  mapping.budget = find(["budget", "fee", "price", "fees"]);
  return mapping;
}

/** One row of a sheet preview, read through the mapping with the CRM's fallbacks. */
export function previewRow(row: Record<string, unknown>, mapping: Record<string, string>) {
  if (row._extracted) return row._extracted as Record<string, string>;
  const pick = (...keys: (string | undefined)[]) => {
    for (const key of keys) {
      if (key && row[key] !== undefined && row[key] !== null && String(row[key]) !== "") return String(row[key]);
    }
    return "";
  };
  let interested = pick(mapping.interested, "interested", "Interested", "intersted", "Intersted", "course", "Course");
  if (!interested) {
    const key = Object.keys(row).find((k) => /intere?st|course|program|module/i.test(k));
    if (key) interested = String(row[key] ?? "");
  }
  return {
    name: pick(mapping.name, "full_name", "name", "Name", "Full Name", "Candidate Name") || "-",
    phone: pick(mapping.phone, "phone_number", "phone", "Phone", "mobile") || "-",
    email: pick(mapping.email, "email", "Email") || "-",
    city: pick(mapping.location, "city", "City", "location") || "-",
    interested: interested || "-",
  };
}

export const CARD = "rounded-xl border border-border bg-card shadow-xs";
export const FIELD = "flex flex-col gap-1 text-xs font-medium text-muted-foreground";
export const INPUT =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:opacity-60";
