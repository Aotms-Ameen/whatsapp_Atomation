"use client";

import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Globe,
  Link2,
  Loader2,
  MessageSquare,
  Pencil,
  Plus,
  Printer,
  QrCode as QrCodeIcon,
  RefreshCw,
  Sparkles,
  Trash,
  Type,
  Zap,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  QrTicketPrinter,
  type QrTicketPayload,
} from "@/components/ui/qr-ticket-printer";
import { useToast } from "@/components/ui/toast";
import { useAccess } from "@/components/workspace/access-provider";
import { ConnectWhatsAppAction } from "@/components/workspace/connect-whatsapp";
import { EmptyState } from "@/components/workspace/empty-state";
import { cn } from "@/lib/utils";
import {
  fetchWorkspaceNumbers,
  type WorkspaceNumber,
} from "@/lib/workspace/accounts";

import {
  ApiError,
  createQrCode,
  deleteQrCode,
  fetchQrCodes,
  updateQrCode,
  type QrCode,
  type QrCodeList,
  type QrFormat,
} from "./api";
import {
  accountFromSearch,
  findNumber,
  numberDetail,
  numberTitle,
  resolveAccountId,
  usableNumbers,
  withAccountQuery,
} from "./number-scope";

/** Meta's ceiling on the message a scan prefills. The API enforces it too. */
const MAX_MESSAGE = 140;

const FORMATS: { value: QrFormat; label: string }[] = [
  { value: "SVG", label: "SVG — best for print" },
  { value: "PNG", label: "PNG — best for screens" },
];

type StudioTab = "instant" | "whatsapp";
type ContentKind = "text" | "url" | "whatsapp";

interface HistoryTicket {
  id: string;
  title: string;
  content: string;
  kind: ContentKind;
  createdAt: string;
}

const QUICK_PRESETS = [
  {
    label: "Store Counter",
    title: "Store Counter Chat",
    content: "Hi! I scanned the counter QR code and would like today's menu & offers.",
    subtitle: "COUNTER PREFILL",
  },
  {
    label: "Order Support",
    title: "Order Support Desk",
    content: "Hello team, I need quick help tracking my recent order.",
    subtitle: "SUPPORT TRIGGER",
  },
  {
    label: "Website Link",
    title: "Official Website",
    content: "https://aotms.in",
    subtitle: "DIRECT URL",
  },
];

const HISTORY_STORAGE_KEY = "aotms_instant_qr_history_v1";

function loadHistory(): HistoryTicket[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
  } catch {
    return [];
  }
}

export function QrCodesView() {
  const { role } = useAccess();
  const owner = role === "OWNER";
  const toast = useToast();

  const [tab, setTab] = React.useState<StudioTab>("instant");
  const [numbers, setNumbers] = React.useState<WorkspaceNumber[] | null>(null);
  const [accountId, setAccountId] = React.useState<string | null>(null);
  const [list, setList] = React.useState<QrCodeList | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [attempt, setAttempt] = React.useState(0);

  // Instant QR composer state
  const [contentKind, setContentKind] = React.useState<ContentKind>("text");
  const [ticketTitle, setTicketTitle] = React.useState("Store Counter Chat");
  const [customInput, setCustomInput] = React.useState(
    QUICK_PRESETS[0].content,
  );
  const [waPhone, setWaPhone] = React.useState("");
  const [history, setHistory] = React.useState<HistoryTicket[]>([]);

  // Active Ticket Printer payload + trigger counter
  const [activeTicket, setActiveTicket] = React.useState<QrTicketPayload>({
    title: QUICK_PRESETS[0].title,
    content: QUICK_PRESETS[0].content,
    subtitle: QUICK_PRESETS[0].subtitle,
    badge: "INSTANT QR TICKET",
  });
  const [printRun, setPrintRun] = React.useState(1);

  React.useEffect(() => {
    setHistory(loadHistory());
  }, []);

  const numbersReady = numbers !== null;
  const availableNumbers = numbers ?? [];
  const selectedNumber = findNumber(availableNumbers, accountId);
  const soleNumber = availableNumbers.length === 1 ? availableNumbers[0] : null;

  React.useEffect(() => {
    let active = true;

    fetchWorkspaceNumbers()
      .then((payload) => {
        if (!active) return;

        const usable = usableNumbers(payload.accounts);
        setNumbers(usable);
        setAccountId((current) =>
          resolveAccountId(
            usable,
            current ?? accountFromSearch(window.location.search),
            payload.defaultAccountId,
          ),
        );
      })
      .catch(() => {
        if (!active) return;
        setNumbers([]);
      });

    return () => {
      active = false;
    };
  }, [attempt]);

  React.useEffect(() => {
    if (!numbersReady) return;

    let active = true;

    fetchQrCodes(accountId ?? undefined)
      .then((next) => {
        if (!active) return;
        setList(next);
        setLoadError(null);
      })
      .catch((caught: unknown) => {
        if (!active) return;
        setList(null);
        setLoadError(readError(caught));
      });

    return () => {
      active = false;
    };
  }, [attempt, accountId, numbersReady]);

  function reload() {
    setLoadError(null);
    setAttempt((count) => count + 1);
  }

  function chooseAccount(nextId: string): void {
    if (!nextId || nextId === accountId) return;

    setList(null);
    setLoadError(null);
    setAccountId(nextId);

    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${withAccountQuery(window.location.search, nextId)}${window.location.hash}`,
    );
  }

  function triggerInstantQr(event?: React.FormEvent) {
    event?.preventDefault();
    const raw = customInput.trim();
    if (!raw) {
      toast.push({
        tone: "error",
        title: "Enter content first",
        description: "Type any text, link, or WhatsApp message to trigger the QR ticket.",
      });
      return;
    }

    let encoded = raw;
    let subtitle = "ENCODED CONTENT";
    let badge = "INSTANT QR TICKET";
    let shortLink: string | null = null;

    if (contentKind === "url") {
      encoded = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      subtitle = "WEBSITE URL";
      badge = "WEB LINK TICKET";
      shortLink = encoded;
    } else if (contentKind === "whatsapp") {
      const digits = waPhone.replace(/[^\d]/g, "");
      encoded = digits
        ? `https://wa.me/${digits}?text=${encodeURIComponent(raw)}`
        : `https://wa.me/?text=${encodeURIComponent(raw)}`;
      subtitle = digits ? `WHATSAPP +${digits}` : "WHATSAPP PREFILL";
      badge = "WA.ME CHAT TICKET";
      shortLink = encoded;
    }

    const cleanTitle =
      ticketTitle.trim() ||
      (contentKind === "url"
        ? "Website QR"
        : contentKind === "whatsapp"
          ? "WhatsApp Chat QR"
          : "Custom QR Code");

    setActiveTicket({
      title: cleanTitle,
      content: encoded,
      subtitle,
      badge,
      shortLink,
      imageUrl: null,
    });
    setPrintRun((run) => run + 1);

    const entry: HistoryTicket = {
      id: `${Date.now()}`,
      title: cleanTitle,
      content: encoded,
      kind: contentKind,
      createdAt: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      }),
    };
    setHistory((prev) => {
      const next = [entry, ...prev.filter((h) => h.content !== encoded)].slice(
        0,
        6,
      );
      try {
        window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota issues
      }
      return next;
    });
  }

  function previewMetaCode(code: QrCode) {
    setActiveTicket({
      title: code.prefilledMessage
        ? code.prefilledMessage.slice(0, 34) +
          (code.prefilledMessage.length > 34 ? "…" : "")
        : "WhatsApp Official QR",
      content: code.shortLink || code.prefilledMessage || code.code,
      subtitle: code.prefilledMessage || `CODE ${code.code}`,
      badge: `META · ${code.code.slice(0, 10)}`,
      shortLink: code.shortLink,
      imageUrl: code.imageUrl ?? null,
    });
    setPrintRun((run) => run + 1);
  }

  const connectedCount = list?.connected ? list.codes.length : 0;

  return (
    <div className="space-y-5">
      {/* Unified Light-Blue Glass Hero Command Strip */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="aurora-sidebar-shell relative overflow-hidden rounded-[24px] p-5 text-white shadow-[0_20px_48px_-28px_rgba(37,70,150,0.45)] sm:p-6"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-20 size-64 rounded-full bg-white/12 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-16 left-1/3 size-44 rounded-full bg-[#fb923c]/20 blur-3xl"
        />

        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/15 px-3 py-1 text-[11px] font-semibold tracking-wider text-white/95 uppercase backdrop-blur-md">
              <QrCodeIcon className="size-3.5 text-[#fed7aa]" />
              QR Code Ticket Studio
            </div>
            <h1 className="mt-2.5 text-2xl font-bold tracking-tight text-white sm:text-[26px]">
              Type anything, trigger an instant QR ticket
            </h1>
            <p className="mt-1.5 text-[13px] leading-relaxed text-white/85">
              Generate live scannable QR tickets for text, links, or WhatsApp
              chats — or manage official Meta WhatsApp QR codes for your
              connected numbers.
            </p>
          </div>

          {/* Smooth Framer Motion Sliding Tabs */}
          <div className="flex flex-col items-start gap-3 sm:items-end">
            <div
              role="tablist"
              aria-label="QR studio mode"
              className="inline-flex rounded-2xl border border-white/25 bg-white/15 p-1 backdrop-blur-md"
            >
              {(
                [
                  {
                    id: "instant",
                    label: "Instant QR Trigger",
                    icon: Zap,
                  },
                  {
                    id: "whatsapp",
                    label: `WhatsApp QR${connectedCount ? ` (${connectedCount})` : ""}`,
                    icon: MessageSquare,
                  },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setTab(item.id)}
                    className={cn(
                      "relative inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-[12.5px] font-semibold transition-colors",
                      active
                        ? "text-[#1e3a8a]"
                        : "text-white/90 hover:text-white",
                    )}
                  >
                    {active ? (
                      <motion.span
                        layoutId="qr-studio-tab-pill"
                        transition={{
                          type: "spring",
                          stiffness: 420,
                          damping: 32,
                        }}
                        className="absolute inset-0 rounded-xl bg-white shadow-[0_6px_16px_-6px_rgba(15,23,42,0.3)]"
                      />
                    ) : null}
                    <Icon
                      className={cn(
                        "relative z-10 size-3.5",
                        active ? "text-[#fb923c]" : "text-white/80",
                      )}
                    />
                    <span className="relative z-10">{item.label}</span>
                  </button>
                );
              })}
            </div>

            {availableNumbers.length > 0 ? (
              <div className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/12 px-3 py-1.5 text-[11.5px] text-white/90 backdrop-blur-md">
                <span className="size-2 rounded-full bg-emerald-300" />
                <span className="truncate">
                  {selectedNumber
                    ? numberTitle(selectedNumber)
                    : soleNumber
                      ? numberTitle(soleNumber)
                      : "Connected WhatsApp"}
                </span>
              </div>
            ) : null}
          </div>
        </div>
      </motion.section>

      {/* Main 2-Column Interactive Studio Grid */}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(340px,0.85fr)]">
        {/* Left Column: Composer + List */}
        <div className="min-w-0 space-y-5">
          <AnimatePresence mode="wait">
            {tab === "instant" ? (
              <motion.div
                key="instant-panel"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.25, ease: "easeOut" }}
                className="space-y-5"
              >
                {/* Enter Anything → Trigger QR Card */}
                <form
                  onSubmit={triggerInstantQr}
                  className="dash-glass-card rounded-[24px] p-5 sm:p-6"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-[16px] font-bold tracking-tight text-slate-900">
                        Enter anything to trigger QR
                      </h2>
                      <p className="mt-0.5 text-[12.5px] text-slate-500">
                        Type any message, website link, offer code, or WhatsApp
                        chat text and hit Trigger to print a live scannable
                        ticket.
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#fed7aa] bg-[#fff7ed] px-2.5 py-1 text-[11px] font-semibold text-[#ea580c]">
                      <Sparkles className="size-3" />
                      Live Thermal Preview
                    </span>
                  </div>

                  {/* Content Type Selector Pills */}
                  <div className="mt-4 flex flex-wrap gap-2">
                    {(
                      [
                        { id: "text", label: "Any Text / Note", icon: Type },
                        { id: "url", label: "Website Link", icon: Globe },
                        {
                          id: "whatsapp",
                          label: "WhatsApp Chat",
                          icon: MessageSquare,
                        },
                      ] as const
                    ).map((option) => {
                      const Icon = option.icon;
                      const active = contentKind === option.id;
                      return (
                        <motion.button
                          key={option.id}
                          type="button"
                          whileHover={{ y: -1 }}
                          whileTap={{ scale: 0.97 }}
                          onClick={() => setContentKind(option.id)}
                          className={cn(
                            "inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[12px] font-semibold transition-all",
                            active
                              ? "border-[#3b69c7] bg-[#eff5ff] text-[#2b56b3] shadow-xs"
                              : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900",
                          )}
                        >
                          <Icon className="size-3.5" />
                          {option.label}
                        </motion.button>
                      );
                    })}
                  </div>

                  <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
                    <label className="block">
                      <span className="text-[11.5px] font-semibold text-slate-600">
                        Ticket Title
                      </span>
                      <input
                        type="text"
                        value={ticketTitle}
                        onChange={(e) => setTicketTitle(e.target.value)}
                        placeholder="e.g. Store Counter, VIP Offer, Feedback"
                        className="mt-1.5 h-10 w-full rounded-xl border border-slate-200/90 bg-white px-3 text-[13px] text-slate-900 shadow-xs outline-none transition-all placeholder:text-slate-400 focus:border-[#3b69c7] focus:ring-[3px] focus:ring-[#3b69c7]/15"
                      />
                    </label>

                    {contentKind === "whatsapp" ? (
                      <label className="block">
                        <span className="text-[11.5px] font-semibold text-slate-600">
                          WhatsApp Number (with country code)
                        </span>
                        <input
                          type="text"
                          value={waPhone}
                          onChange={(e) => setWaPhone(e.target.value)}
                          placeholder="e.g. 919876543210"
                          className="mt-1.5 h-10 w-full rounded-xl border border-slate-200/90 bg-white px-3 font-mono text-[13px] text-slate-900 shadow-xs outline-none transition-all placeholder:text-slate-400 focus:border-[#3b69c7] focus:ring-[3px] focus:ring-[#3b69c7]/15"
                        />
                      </label>
                    ) : (
                      <div className="flex items-end">
                        <div className="flex h-10 w-full items-center gap-2 rounded-xl border border-dashed border-[#c7daf6] bg-[#f8fbff] px-3 text-[12px] text-slate-500">
                          <Link2 className="size-3.5 shrink-0 text-[#3b69c7]" />
                          <span className="truncate">
                            {contentKind === "url"
                              ? "Opens directly in mobile browser"
                              : "Scans cleanly on any camera app"}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  <label className="mt-3.5 block">
                    <span className="flex items-center justify-between text-[11.5px] font-semibold text-slate-600">
                      <span>
                        {contentKind === "url"
                          ? "Destination URL"
                          : contentKind === "whatsapp"
                            ? "Prefilled WhatsApp Message"
                            : "QR Content (Enter anything)"}
                      </span>
                      <span className="font-mono text-[11px] font-normal text-slate-400">
                        {customInput.length} chars
                      </span>
                    </span>
                    <textarea
                      rows={3}
                      value={customInput}
                      onChange={(e) => setCustomInput(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                          triggerInstantQr();
                        }
                      }}
                      placeholder={
                        contentKind === "url"
                          ? "https://yourwebsite.com/offer"
                          : contentKind === "whatsapp"
                            ? "Hi, I scanned your QR code and want to know more!"
                            : "Enter any text, coupon, link, Wi-Fi note, or instructions..."
                      }
                      className="mt-1.5 w-full resize-y rounded-xl border border-slate-200/90 bg-white px-3.5 py-2.5 text-[13.5px] leading-relaxed text-slate-900 shadow-xs outline-none transition-all placeholder:text-slate-400 focus:border-[#3b69c7] focus:ring-[3px] focus:ring-[#3b69c7]/15"
                    />
                  </label>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/70 pt-4">
                    <span className="text-[11.5px] text-slate-400">
                      Tip: Press <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">Ctrl + Enter</kbd> to trigger instantly
                    </span>

                    <motion.button
                      type="submit"
                      whileHover={{ y: -1.5, scale: 1.01 }}
                      whileTap={{ scale: 0.96 }}
                      className="dash-glass-btn-orange inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl px-5 text-[13px] font-semibold"
                    >
                      <QrCodeIcon className="size-4" />
                      Trigger QR Code
                    </motion.button>
                  </div>
                </form>

                {/* Recent Instant Triggers */}
                {history.length > 0 ? (
                  <div className="dash-glass-card rounded-[24px] p-5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-[13.5px] font-bold text-slate-900">
                        Recent Printed Tickets
                      </h3>
                      <button
                        type="button"
                        onClick={() => {
                          setHistory([]);
                          try {
                            window.localStorage.removeItem(HISTORY_STORAGE_KEY);
                          } catch {
                            // ignore
                          }
                        }}
                        className="cursor-pointer text-[11.5px] font-medium text-slate-400 transition-colors hover:text-slate-700"
                      >
                        Clear
                      </button>
                    </div>
                    <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
                      {history.map((item) => (
                        <li key={item.id}>
                          <motion.button
                            type="button"
                            whileHover={{ y: -1 }}
                            whileTap={{ scale: 0.98 }}
                            onClick={() => {
                              setTicketTitle(item.title);
                              setCustomInput(item.content);
                              setContentKind(item.kind);
                              setActiveTicket({
                                title: item.title,
                                content: item.content,
                                subtitle: "REPRINTED TICKET",
                                badge: "INSTANT QR TICKET",
                                shortLink: /^https?:\/\//i.test(item.content)
                                  ? item.content
                                  : null,
                                imageUrl: null,
                              });
                              setPrintRun((run) => run + 1);
                            }}
                            className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white/90 px-3.5 py-2.5 text-left transition-all hover:border-[#3b69c7]/40 hover:bg-[#f8fbff]"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-[12.5px] font-semibold text-slate-800">
                                {item.title}
                              </p>
                              <p className="mt-0.5 truncate font-mono text-[11px] text-slate-400">
                                {item.content}
                              </p>
                            </div>
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#eff5ff] px-2 py-1 text-[10.5px] font-semibold text-[#3b69c7]">
                              <Printer className="size-3" />
                              Print
                            </span>
                          </motion.button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </motion.div>
            ) : (
              <motion.div
                key="whatsapp-panel"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.25, ease: "easeOut" }}
                className="space-y-5"
              >
                {/* Connected Number Picker */}
                {availableNumbers.length > 0 ? (
                  <div className="dash-glass-card flex flex-col gap-3 rounded-2xl px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="text-[10.5px] font-semibold tracking-[0.08em] text-slate-500 uppercase">
                        QR codes for this number
                      </p>

                      {availableNumbers.length > 1 ? (
                        <div className="relative mt-1 max-w-sm">
                          <select
                            aria-label="QR codes for number"
                            className="h-9 w-full min-w-0 appearance-none truncate rounded-lg border border-slate-200 bg-white pr-8 pl-3 text-[13px] font-medium text-slate-900 shadow-xs outline-none focus:border-[#3b69c7] focus:ring-[3px] focus:ring-[#3b69c7]/15"
                            value={accountId ?? ""}
                            onChange={(event) => chooseAccount(event.target.value)}
                          >
                            {availableNumbers.map((number) => (
                              <option key={number.id} value={number.id}>
                                {numberTitle(number)}
                              </option>
                            ))}
                          </select>
                          <ChevronDown
                            aria-hidden="true"
                            className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-slate-400"
                          />
                        </div>
                      ) : soleNumber ? (
                        <p className="mt-1 truncate text-[13.5px] font-semibold text-slate-900">
                          {numberTitle(soleNumber)}
                        </p>
                      ) : null}

                      {selectedNumber ? (
                        <p className="mt-0.5 truncate text-[11.5px] text-slate-500">
                          {numberDetail(selectedNumber)}
                        </p>
                      ) : null}
                    </div>

                    <p className="max-w-xs text-[11.5px] leading-relaxed text-slate-500">
                      Each connected WhatsApp number keeps its own official Meta
                      QR codes and short links.
                    </p>
                  </div>
                ) : null}

                {!list && loadError ? (
                  <div className="dash-glass-card rounded-2xl p-6">
                    <h2 className="text-sm font-semibold text-slate-900">
                      The QR codes could not be read
                    </h2>
                    <p className="mt-1.5 max-w-xl text-[13px] leading-relaxed text-slate-500">
                      {loadError}
                    </p>
                    <Button
                      className="mt-4"
                      onClick={reload}
                      type="button"
                      variant="outline"
                    >
                      <RefreshCw />
                      Try again
                    </Button>
                  </div>
                ) : !list ? (
                  <div className="dash-glass-card grid h-56 place-items-center rounded-2xl">
                    <Loader2 className="size-5 animate-spin text-[#3b69c7]" />
                  </div>
                ) : !list.connected ? (
                  <div className="dash-glass-card rounded-2xl p-2">
                    <EmptyState
                      action={<ConnectWhatsAppAction />}
                      description={
                        owner
                          ? "Official Meta QR codes belong to a connected WhatsApp number. You can still use the Instant QR Trigger tab anytime."
                          : "Official Meta QR codes belong to the workspace's WhatsApp numbers. Ask the owner to connect one, or use Instant QR Trigger."
                      }
                      icon={QrCodeIcon}
                      title={
                        owner
                          ? "Connect a WhatsApp number"
                          : "Waiting for the owner to connect"
                      }
                    />
                  </div>
                ) : (
                  <>
                    <CreateCard
                      accountId={accountId}
                      atLimit={list.codes.length >= list.limit}
                      onCreated={(created) => {
                        setList((current) =>
                          current
                            ? { ...current, codes: [created, ...current.codes] }
                            : current,
                        );
                        previewMetaCode(created);
                      }}
                    />

                    <section>
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h2 className="text-sm font-bold text-slate-900">
                          Active WhatsApp codes
                        </h2>
                        <p className="text-[12px] tabular-nums text-slate-500">
                          {list.codes.length} of {list.limit.toLocaleString()}{" "}
                          used
                        </p>
                      </div>

                      {list.codes.length === 0 ? (
                        <div className="mt-3">
                          <EmptyState
                            description="Create your first WhatsApp QR code above and it will print right into the Ticket Machine."
                            icon={QrCodeIcon}
                            title="No WhatsApp codes yet"
                          />
                        </div>
                      ) : (
                        <ul className="mt-3 space-y-3">
                          {list.codes.map((facts) => (
                            <QrCard
                              accountId={accountId}
                              key={facts.code}
                              facts={facts}
                              onPreview={() => previewMetaCode(facts)}
                              onDeleted={(code) =>
                                setList((current) =>
                                  current
                                    ? {
                                        ...current,
                                        codes: current.codes.filter(
                                          (row) => row.code !== code,
                                        ),
                                      }
                                    : current,
                                )
                              }
                              onUpdated={(next) =>
                                setList((current) =>
                                  current
                                    ? {
                                        ...current,
                                        codes: current.codes.map((row) =>
                                          row.code === next.code ? next : row,
                                        ),
                                      }
                                    : current,
                                )
                              }
                            />
                          ))}
                        </ul>
                      )}
                    </section>

                    <p className="rounded-xl border border-slate-200/80 bg-white/75 px-3.5 py-2.5 text-[12px] leading-relaxed text-slate-500">
                      Meta does not report how often a code is scanned or a link
                      is opened — it limits what it logs for privacy — so there
                      are no scan figures on this page.
                    </p>
                  </>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Right Column: Live Animated Ticket Printer Stage */}
        <div className="xl:sticky xl:top-5">
          <QrTicketPrinter
            ticket={activeTicket}
            printRun={printRun}
            presets={QUICK_PRESETS}
            onSelectPreset={(preset) => {
              setTicketTitle(preset.title);
              setCustomInput(preset.content);
              setContentKind(
                /^https?:\/\//i.test(preset.content) ? "url" : "text",
              );
              setActiveTicket({
                title: preset.title,
                content: preset.content,
                subtitle: preset.subtitle,
                badge: "INSTANT QR TICKET",
                shortLink: /^https?:\/\//i.test(preset.content)
                  ? preset.content
                  : null,
                imageUrl: null,
              });
              setPrintRun((run) => run + 1);
            }}
            onReprint={() => setPrintRun((run) => run + 1)}
          />
        </div>
      </div>
    </div>
  );
}

/** Creating is one POST; the reply already carries the code and its image. */
function CreateCard({
  accountId,
  atLimit,
  onCreated,
}: {
  accountId: string | null;
  atLimit: boolean;
  onCreated: (created: QrCode) => void;
}) {
  const toast = useToast();
  const [message, setMessage] = React.useState("");
  const [format, setFormat] = React.useState<QrFormat>("SVG");
  const [creating, setCreating] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const trimmed = message.trim();
  const ready = trimmed.length > 0 && !creating && !atLimit;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready) return;

    setCreating(true);
    setError(null);

    try {
      const { code } = await createQrCode(
        {
          prefilledMessage: trimmed,
          format,
        },
        accountId ?? undefined,
      );

      onCreated(code);
      setMessage("");
      toast.push({
        tone: "success",
        title: "QR code created",
        description: "Printed into the ticket preview — ready to share.",
      });
    } catch (caught: unknown) {
      setError(readError(caught));
    } finally {
      setCreating(false);
    }
  }

  return (
    <form
      className="dash-glass-card rounded-[24px] p-5"
      onSubmit={submit}
    >
      <h2 className="text-[15.5px] font-bold text-slate-900">
        Create an official WhatsApp QR code
      </h2>
      <p className="mt-1 text-[12.5px] leading-relaxed text-slate-500">
        Scanning the code opens a chat with your connected number and prefills
        this message for the customer.
      </p>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_13rem]">
        <label className="block min-w-0">
          <span className="text-xs font-semibold text-slate-600">
            Prefilled message
          </span>
          <textarea
            className="mt-1.5 min-h-20 w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition-all placeholder:text-slate-400 focus-visible:border-[#3b69c7] focus-visible:ring-[3px] focus-visible:ring-[#3b69c7]/15"
            disabled={creating || atLimit}
            maxLength={MAX_MESSAGE}
            onChange={(event) => setMessage(event.target.value)}
            placeholder="Hi, I saw your code and I would like to know more"
            rows={2}
            value={message}
          />
          <span className="mt-1 flex items-baseline justify-between gap-3 text-[11px] text-slate-500">
            <span>Editable later without changing the code or link.</span>
            <span
              className={cn(
                "shrink-0 tabular-nums",
                trimmed.length >= MAX_MESSAGE && "text-destructive",
              )}
            >
              {trimmed.length}/{MAX_MESSAGE}
            </span>
          </span>
        </label>

        <label className="block min-w-0">
          <span className="text-xs font-semibold text-slate-600">
            Image format
          </span>
          <select
            className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-sm text-slate-900 outline-none transition-all focus-visible:border-[#3b69c7] focus-visible:ring-[3px] focus-visible:ring-[#3b69c7]/15"
            disabled={creating || atLimit}
            onChange={(event) => setFormat(event.target.value as QrFormat)}
            value={format}
          >
            {FORMATS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-[11px] text-slate-500">
            Fixed when the image is made.
          </span>
        </label>
      </div>

      {error ? (
        <p
          className="mt-4 rounded-xl border border-destructive/35 bg-destructive/5 px-3 py-2 text-[12.5px] leading-relaxed text-foreground"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-slate-200/70 pt-4">
        <Button disabled={!ready} type="submit" variant="brand">
          {creating ? <Loader2 className="animate-spin" /> : <Plus />}
          {creating ? "Creating…" : "Create & Print QR"}
        </Button>
        <p className="text-[11px] text-slate-500">
          {atLimit
            ? "This number has reached Meta's limit of 2,000 codes. Delete one to make room."
            : "One Graph call. Meta returns the image immediately."}
        </p>
      </div>
    </form>
  );
}

/** One code: the image, the message it carries, and the link it resolves to. */
function QrCard({
  accountId,
  facts,
  onPreview,
  onUpdated,
  onDeleted,
}: {
  accountId: string | null;
  facts: QrCode;
  onPreview: () => void;
  onUpdated: (next: QrCode) => void;
  onDeleted: (code: string) => void;
}) {
  const toast = useToast();
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(facts.prefilledMessage);
  const [saving, setSaving] = React.useState(false);
  const [confirming, setConfirming] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || saving) return;

    setSaving(true);
    setError(null);

    try {
      const { code } = await updateQrCode(
        facts.code,
        message,
        accountId ?? undefined,
      );

      onUpdated({ ...code, imageUrl: code.imageUrl ?? facts.imageUrl });
      setEditing(false);
      toast.push({
        tone: "success",
        title: "Message updated",
        description: "The printed code and the short link still work.",
      });
    } catch (caught: unknown) {
      setError(readError(caught));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    setDeleting(true);
    setError(null);

    try {
      await deleteQrCode(facts.code, accountId ?? undefined);
      onDeleted(facts.code);
      toast.push({
        tone: "success",
        title: "QR code deleted",
        description: "Anyone scanning it now sees that it has expired.",
      });
    } catch (caught: unknown) {
      setError(readError(caught));
      setDeleting(false);
      setConfirming(false);
    }
  }

  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="dash-glass-card rounded-2xl p-4"
    >
      <div className="flex flex-col gap-4 sm:flex-row">
        <QrImage facts={facts} />

        <div className="min-w-0 flex-1">
          {editing ? (
            <form onSubmit={save}>
              <label className="block">
                <span className="text-[12.5px] font-medium text-slate-600">
                  Prefilled message
                </span>
                <textarea
                  className="mt-1.5 min-h-16 w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus-visible:border-[#3b69c7] focus-visible:ring-[3px] focus-visible:ring-[#3b69c7]/15"
                  disabled={saving}
                  maxLength={MAX_MESSAGE}
                  onChange={(event) => setDraft(event.target.value)}
                  rows={2}
                  value={draft}
                />
                <span className="mt-1 block text-right text-[11px] tabular-nums text-slate-500">
                  {draft.trim().length}/{MAX_MESSAGE}
                </span>
              </label>

              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  disabled={saving || draft.trim().length === 0}
                  size="sm"
                  type="submit"
                  variant="brand"
                >
                  {saving ? <Loader2 className="animate-spin" /> : <Check />}
                  {saving ? "Saving…" : "Save"}
                </Button>
                <Button
                  disabled={saving}
                  onClick={() => {
                    setEditing(false);
                    setDraft(facts.prefilledMessage);
                    setError(null);
                  }}
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  Cancel
                </Button>
              </div>
            </form>
          ) : (
            <blockquote className="text-sm leading-relaxed font-medium text-slate-900">
              {facts.prefilledMessage || (
                <span className="text-slate-400 italic">
                  No prefilled message
                </span>
              )}
            </blockquote>
          )}

          <div className="mt-3">
            <LinkRow value={facts.shortLink} />
          </div>

          <p className="mt-2 font-mono text-[11px] break-all text-slate-400">
            Code {facts.code}
          </p>
        </div>
      </div>

      {error ? (
        <p
          className="mt-3 rounded-xl border border-destructive/35 bg-destructive/5 px-3 py-2 text-[12.5px] leading-relaxed text-foreground"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-3">
        {confirming ? (
          <>
            <p className="mr-auto text-[12px] text-slate-800">
              Delete this code? Scans of it stop working.
            </p>
            <Button
              disabled={deleting}
              onClick={() => void remove()}
              size="sm"
              type="button"
              variant="destructive"
            >
              {deleting ? <Loader2 className="animate-spin" /> : <Trash />}
              {deleting ? "Deleting…" : "Delete"}
            </Button>
            <Button
              disabled={deleting}
              onClick={() => setConfirming(false)}
              size="sm"
              type="button"
              variant="ghost"
            >
              Keep
            </Button>
          </>
        ) : (
          <>
            <Button
              onClick={onPreview}
              size="sm"
              type="button"
              variant="brand"
            >
              <Printer />
              Print Ticket
            </Button>
            <Button
              onClick={() => {
                setDraft(facts.prefilledMessage);
                setEditing(true);
              }}
              size="sm"
              type="button"
              variant="outline"
            >
              <Pencil />
              Edit message
            </Button>
            {facts.imageUrl ? (
              <Button asChild size="sm" variant="ghost">
                <a href={facts.imageUrl} rel="noreferrer" target="_blank">
                  <ExternalLink />
                  Open image
                </a>
              </Button>
            ) : null}
            <Button
              className="ml-auto"
              onClick={() => setConfirming(true)}
              size="sm"
              type="button"
              variant="ghost"
            >
              <Trash />
              Delete
            </Button>
          </>
        )}
      </div>
    </motion.li>
  );
}

function QrImage({ facts }: { facts: QrCode }) {
  if (!facts.imageUrl) {
    return (
      <div className="grid size-24 shrink-0 place-items-center rounded-xl border border-dashed border-slate-200 bg-slate-50 p-2 text-center text-[11px] leading-tight text-slate-400">
        No image returned
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      alt={`QR code for the message: ${facts.prefilledMessage || facts.code}`}
      className="size-24 shrink-0 rounded-xl border border-slate-200 bg-white object-contain p-1.5 shadow-xs"
      height={96}
      src={facts.imageUrl}
      width={96}
    />
  );
}

function LinkRow({ value }: { value: string }) {
  const toast = useToast();
  const [copied, setCopied] = React.useState(false);

  React.useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1_800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      toast.push({
        tone: "error",
        title: "Could not copy",
        description: "Select the link and copy it by hand.",
        duration: 6_000,
      });
    }
  }

  return (
    <div className="flex items-stretch gap-2">
      <code className="min-w-0 flex-1 truncate rounded-lg border border-slate-200/90 bg-slate-50 px-2.5 py-1.5 font-mono text-[12px] text-slate-700">
        {value}
      </code>
      <button
        aria-label="Copy short link"
        className="grid w-9 shrink-0 cursor-pointer place-items-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-[#eff5ff] hover:text-[#3b69c7]"
        onClick={() => void copy()}
        type="button"
      >
        {copied ? (
          <Check aria-hidden="true" className="size-4 text-emerald-600" />
        ) : (
          <Copy aria-hidden="true" className="size-4" />
        )}
      </button>
    </div>
  );
}

function readError(caught: unknown): string {
  return caught instanceof ApiError
    ? caught.message
    : "The request failed. Check the API is running and try again.";
}
