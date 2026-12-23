"use client";

import * as React from "react";
import {
  FileText,
  Image as ImageIcon,
  Loader2,
  MapPin,
  Paperclip,
  UserRound,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

import {
  ApiError,
  addNote,
  sendMedia,
  sendText,
  showTyping,
  type Conversation,
  type InboxMessage,
  type InboxNote,
} from "../api";
import { messageSnippet } from "../format";
import { CardPanel } from "./card-panel";
import { ModeSwitcher, type ComposerMode } from "./mode-switcher";
import { ContactPanel, LocationPanel } from "./share-panels";
import { TemplatePanel } from "./template-panel";

/** Mirrors the API's cap, so an oversized file fails before it is uploaded. */
const MAX_BYTES = 25 * 1024 * 1024;

/**
 * Meta drops the typing bubble on its own after 25 seconds, so a long draft
 * re-arms it well inside that window without a call on every keystroke.
 */
const TYPING_EVERY_MS = 20_000;

/** The two shapes the attach menu offers. Anything else is still accepted by
 * WhatsApp, but a picker that cannot describe a file is worse than two honest
 * ones. */
const PHOTOS = "image/*,video/*";
const DOCUMENTS =
  ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,application/pdf";

type Mode = ComposerMode;

/**
 * The thread's input. A reply travels to WhatsApp and is disabled once the
 * 24-hour window closes; a note never leaves the workspace, so it stays
 * available; a template is the one message WhatsApp allows past the window.
 */
export function Composer({
  conversation,
  quoted,
  onClearQuote,
  onSent,
  onNoted,
}: {
  conversation: Conversation;
  /** The message the next reply answers, if the agent picked one. */
  quoted: InboxMessage | null;
  onClearQuote: () => void;
  /** The sent message, plus any files and pictures a card sent ahead of itself. */
  onSent: (message: InboxMessage, ahead?: InboxMessage[]) => void;
  onNoted: (note: InboxNote) => void;
}) {
  const area = React.useRef<HTMLTextAreaElement>(null);
  const picker = React.useRef<HTMLInputElement>(null);

  /** The last thread we told Meta we were typing in, and when. */
  const announced = React.useRef<{ id: string; at: number }>({ id: "", at: 0 });

  const [mode, setMode] = React.useState<Mode>("reply");
  const [panel, setPanel] = React.useState<"location" | "contact" | null>(null);
  const [text, setText] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const [sendStage, setSendStage] = React.useState<"idle" | "flying" | "sent">(
    "idle",
  );
  const [error, setError] = React.useState<string | null>(null);
  const animTimers = React.useRef<number[]>([]);

  React.useEffect(() => {
    return () => {
      for (const id of animTimers.current) window.clearTimeout(id);
    };
  }, []);

  function triggerSendCelebration(): void {
    for (const id of animTimers.current) window.clearTimeout(id);
    animTimers.current = [];
    setSendStage("flying");
    const t1 = window.setTimeout(() => setSendStage("sent"), 380);
    const t2 = window.setTimeout(() => setSendStage("idle"), 1300);
    animTimers.current.push(t1, t2);
  }

  const locked = !conversation.windowOpen;
  const active = mode === "note" || !locked;

  function failure(cause: unknown): string {
    if (cause instanceof ApiError) {
      if (cause.code === "WINDOW_CLOSED") {
        return "The 24-hour window closed. Send a note, or wait for the customer to write again.";
      }

      return cause.message;
    }

    return "Could not send that. Try again.";
  }

  /**
   * Only fires once the agent has actually typed something: opening a thread is
   * not a promise to answer, and Meta asks that the bubble never imply one.
   * Notes and a closed window are excluded for the same reason — neither can
   * end in a reply. A refusal is silent; it is a courtesy, not a feature the
   * agent should be interrupted for.
   */
  function announceTyping(): void {
    if (mode !== "reply" || locked) return;

    const now = Date.now();
    const last = announced.current;

    if (last.id === conversation.id && now - last.at < TYPING_EVERY_MS) return;

    announced.current = { id: conversation.id, at: now };
    void showTyping(conversation.id).catch(() => undefined);
  }

  /** Sending dismisses the bubble on Meta's side; the next draft starts over. */
  function forgetTyping(): void {
    announced.current = { id: "", at: 0 };
  }

  async function submit(): Promise<void> {
    const body = text.trim();

    if (!body || sending) return;

    setSending(true);
    setError(null);

    try {
      if (mode === "note") {
        const { note } = await addNote(conversation.id, body);
        onNoted(note);
      } else {
        const { message } = await sendText(conversation.id, body, quoted?.id);
        onSent(message);
        onClearQuote();
        forgetTyping();
      }

      triggerSendCelebration();
      setText("");
      area.current?.focus();
    } catch (cause) {
      setError(failure(cause));
    } finally {
      setSending(false);
    }
  }

  async function attach(file: File): Promise<void> {
    if (sending) return;

    if (file.size > MAX_BYTES) {
      setError("Files are limited to 25 MB.");
      return;
    }

    setSending(true);
    setError(null);

    try {
      // The typed text becomes the caption, which is what WhatsApp shows.
      const { message } = await sendMedia(conversation.id, file, text, quoted?.id);
      onSent(message);
      onClearQuote();
      forgetTyping();
      setText("");
    } catch (cause) {
      setError(failure(cause));
    } finally {
      setSending(false);
      if (picker.current) picker.current.value = "";
    }
  }

  function switchMode(next: Mode): void {
    setMode(next);
    setPanel(null);
    setError(null);

    // Only reply and note show the text field; a panel carries its own
    // inputs, so there is nothing to focus there.
    if (next === "reply" || next === "note") area.current?.focus();
  }

  /**
   * The two service messages that need more than a sentence. Like the template
   * and card panels they open in the space above the bar, so the mode switch
   * keeps its one position while they are filled in.
   */
  function openPanel(next: "location" | "contact"): void {
    setPanel(next);
    setError(null);
  }

  /**
   * One hidden input serves both menu items; the accept list is set per pick so
   * the OS dialog only shows what the chosen item promises.
   */
  function pick(accept: string): void {
    const input = picker.current;

    if (!input) return;

    input.accept = accept;
    input.click();
  }

  const rows = Math.min(6, Math.max(1, text.split("\n").length));

  // A panel has no field to focus, so the bar only wears the focused border
  // when a reply or a note is actually in it.
  const typing = mode === "reply" || mode === "note";

  return (
    // A column: an open panel scrolls in the space above, the typing bar is
    // pinned to the bottom, and the composer keeps a single height cap so the
    // thread is never squeezed out. The mode switch lives in that bar and
    // nowhere else. Template and chatbot used to mount their own copy inside a
    // panel header, so the same four buttons moved between two containers —
    // with two heights — the moment one was pressed. Anchored here they never
    // move: the panel grows upward instead.
    <div className="flex max-h-[min(58dvh,520px)] shrink-0 flex-col border-t border-slate-200/80 bg-white/95 px-4 pt-3 pb-2 backdrop-blur-xl sm:px-5">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {mode === "template" ? (
          <TemplatePanel
            accountId={conversation.account.id}
            conversationId={conversation.id}
            locked={locked}
            onModeChange={switchMode}
            onSent={onSent}
          />
        ) : mode === "card" ? (
          <CardPanel
            conversation={conversation}
            locked={locked}
            quotedMessageId={quoted?.id ?? null}
            onModeChange={switchMode}
            onSent={onSent}
            onSentQuote={() => onClearQuote()}
          />
        ) : panel === "location" ? (
          <LocationPanel
            conversationId={conversation.id}
            locked={locked}
            onClose={() => setPanel(null)}
            onSent={onSent}
          />
        ) : panel === "contact" ? (
          <ContactPanel
            conversationId={conversation.id}
            locked={locked}
            onClose={() => setPanel(null)}
            onSent={onSent}
          />
        ) : null}
      </div>

      {/* The message a reply will be attached to. It sits over the bar
          rather than inside it, so a long quote cannot squeeze the field
          the agent is typing in. */}
      {mode === "reply" && quoted ? (
        <div className="mb-1.5 flex shrink-0 items-start gap-2 rounded-lg border-l-2 border-brand/60 bg-secondary/60 px-2 py-1">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-semibold text-brand">
              {quoted.direction === "OUTBOUND"
                ? "Replying to your message"
                : "Replying to the customer"}
            </p>
            <p className="line-clamp-1 text-[11px] text-muted-foreground">
              {messageSnippet(quoted)}
            </p>
          </div>
          <button
            type="button"
            aria-label="Cancel the quote"
            className="grid size-5 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40"
            onClick={onClearQuote}
          >
            <X aria-hidden="true" className="size-3" />
          </button>
        </div>
      ) : null}

      {error ? (
        <p className="mb-1.5 rounded-lg bg-destructive/10 px-3 py-1.5 text-[11.5px] leading-relaxed text-destructive">
          {error}
        </p>
      ) : null}

      {/* One bar, the same one in every mode, and the mode switch is its
          first child — so the four buttons hold a single position and a panel
          opens above them instead of replacing them. */}
      <div
        className={cn(
          "flex shrink-0 items-end gap-2 rounded-2xl border bg-white p-2 shadow-[0_4px_18px_-10px_rgba(15,23,42,0.12)] transition-all",
          mode === "note" ? "border-orange-300/80 bg-orange-50/30" : "border-slate-200/90",
          typing
            ? active
              ? "focus-within:border-[#3b69c7]/60 focus-within:ring-[3px] focus-within:ring-[#3b69c7]/12"
              : "opacity-75"
            : null,
        )}
      >
        <ModeSwitcher
          className="mb-1"
          locked={locked}
          mode={mode}
          onChange={switchMode}
        />

        {/* A panel sends from its own footer, so the bar keeps a line saying
            so rather than a second Send button that would send nothing. */}
        {mode === "template" || mode === "card" ? (
          <p className="mb-1 flex min-h-9 min-w-0 flex-1 items-center px-2 text-[11.5px] leading-relaxed text-muted-foreground">
            {mode === "template"
              ? "Fill in the template above, then send it from its own button."
              : "Pick a card above, then send it from its own button."}
          </p>
        ) : (
          <>
            {mode === "reply" ? (
              <>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label="Attach a file"
                      className="mb-1 grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
                      disabled={locked || sending}
                    >
                      <Paperclip aria-hidden="true" className="size-4" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="start"
                    className="w-56"
                    data-theme="inbox"
                    side="top"
                  >
                    <DropdownMenuItem onSelect={() => pick(PHOTOS)}>
                      <ImageIcon aria-hidden="true" />
                      Photo or video
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => pick(DOCUMENTS)}>
                      <FileText aria-hidden="true" />
                      Document
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => openPanel("location")}>
                      <MapPin aria-hidden="true" />
                      Location
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => openPanel("contact")}>
                      <UserRound aria-hidden="true" />
                      Contact card
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

                <input
                  ref={picker}
                  className="hidden"
                  type="file"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void attach(file);
                  }}
                />
              </>
            ) : null}

            <textarea
              ref={area}
              aria-label={mode === "note" ? "Internal note" : "Reply"}
              className="max-h-32 min-h-9.5 flex-1 resize-none bg-transparent px-2 py-2 text-[13.5px] leading-relaxed text-slate-900 outline-none placeholder:text-slate-400"
              disabled={!active || sending}
              placeholder={
                mode === "note"
                  ? "Write a note only your team sees…"
                  : locked
                    ? "The 24-hour window has closed."
                    : "Write a reply…"
              }
              rows={rows}
              value={text}
              onChange={(event) => {
                setText(event.target.value);

                if (event.target.value.trim().length > 0) announceTyping();
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void submit();
                }
              }}
            />

            <motion.button
              type="button"
              aria-label={mode === "note" ? "Save note" : "Send reply"}
              whileHover={
                !active || sending || text.trim().length === 0
                  ? undefined
                  : { y: -1, scale: 1.04 }
              }
              whileTap={
                !active || sending || text.trim().length === 0
                  ? undefined
                  : { scale: 0.92 }
              }
              transition={{ type: "spring", stiffness: 460, damping: 28 }}
              className={cn(
                "relative mb-0.5 grid size-10 shrink-0 place-items-center overflow-visible rounded-full transition-colors duration-200 disabled:opacity-40",
                sendStage === "sent"
                  ? "bg-emerald-500 text-white shadow-[0_6px_16px_-6px_rgba(16,185,129,0.65)]"
                  : mode === "note"
                    ? "dash-glass-btn-orange"
                    : "bg-linear-to-b from-[#4a7cde] to-[#3662c2] text-white shadow-[-2px_-2px_6px_rgba(255,255,255,0.85),3px_4px_12px_rgba(59,105,199,0.42),inset_0_1px_0_rgba(255,255,255,0.35)]",
              )}
              disabled={
                sendStage === "idle" &&
                (!active || sending || text.trim().length === 0)
              }
              onClick={() => void submit()}
            >
              {sending ? (
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <svg
                  viewBox="0 0 32 32"
                  className="size-5 overflow-visible"
                  aria-hidden="true"
                >
                  {/* Vanishing dashed trail during paper plane launch */}
                  <AnimatePresence>
                    {sendStage === "flying" ? (
                      <motion.path
                        key="trail"
                        d="M 10 20 Q 18 11, 34 3"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeDasharray="3 4"
                        strokeLinecap="round"
                        initial={{ opacity: 0, pathLength: 0 }}
                        animate={{ opacity: [0, 0.9, 0], pathLength: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.36, ease: "easeOut" }}
                      />
                    ) : null}
                  </AnimatePresence>

                  {/* Folded paper plane launching up-right */}
                  <AnimatePresence mode="wait">
                    {sendStage === "sent" ? (
                      <motion.path
                        key="check"
                        d="M 8.5 16.5 L 13.5 21.5 L 23.5 11"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        initial={{ pathLength: 0, opacity: 0 }}
                        animate={{ pathLength: 1, opacity: 1 }}
                        exit={{ opacity: 0, scale: 0.7 }}
                        transition={{ duration: 0.28, ease: "easeOut" }}
                      />
                    ) : (
                      <motion.g
                        key="plane"
                        initial={{ x: 0, y: 0, rotate: 0, opacity: 1, scale: 1 }}
                        animate={
                          sendStage === "flying"
                            ? {
                                x: [0, 10, 26],
                                y: [0, -10, -22],
                                rotate: [0, -14, -24],
                                scale: [1, 0.9, 0.55],
                                opacity: [1, 1, 0],
                              }
                            : { x: 0, y: 0, rotate: 0, opacity: 1, scale: 1 }
                        }
                        transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
                      >
                        <path
                          d="M 6 15.5 L 25 7.5 L 19 25 L 15 17.5 L 6 15.5 Z"
                          fill="currentColor"
                        />
                        <path
                          d="M 25 7.5 L 15 17.5"
                          fill="none"
                          stroke={mode === "note" ? "#fed7aa" : "#bfdbfe"}
                          strokeWidth="1.4"
                          strokeLinecap="round"
                        />
                      </motion.g>
                    )}
                  </AnimatePresence>
                </svg>
              )}
            </motion.button>
          </>
        )}
      </div>

      {/* The hint belongs to every mode, so the composer keeps one height and
          the bar above it never shifts. */}
      <p className="mt-1 shrink-0 px-1 text-[10px] text-muted-foreground">
        {mode === "template"
          ? "Templates are the one message WhatsApp allows after the window closes."
          : mode === "card"
            ? "A card is a reply — it needs the customer's open 24-hour window."
            : mode === "note"
              ? "Notes stay in this workspace and are never sent to the customer."
              : locked
                ? "Replies reopen when the customer writes again."
                : "Enter sends · Shift+Enter adds a line · files up to 25 MB"}
      </p>
    </div>
  );
}

