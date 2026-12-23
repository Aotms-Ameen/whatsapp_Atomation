"use client";

import * as React from "react";
import {
  BookUser,
  Check,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Pencil,
  Plus,
  Tag,
  Upload,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

import {
  contactErrorMessage,
  createContact,
  importContacts,
  updateContact,
  type Contact,
  type ContactDraft,
  type ContactImportReport,
} from "./api";
import {
  COUNTRY_CODES,
  DEFAULT_DIAL,
  MAX_IMPORT_ROWS,
  MAX_LABELS,
  MAX_LABEL_LENGTH,
  composePhone,
  displayName,
  formatPhone,
  isLegacyLabel,
  normaliseLabels,
  parseContactRows,
  parseCsv,
  splitPhone,
  toImportRows,
  validateContactPhone,
  validateOptionalEmail,
  type ParsedContactRow,
} from "./contacts-logic";
import { CONTACT_TEMPLATE_CSV, downloadTextFile } from "./download";

const FIELD_CLASS =
  "h-10 w-full rounded-xl border bg-white px-3 text-sm text-slate-900 transition-colors placeholder:text-slate-400 focus:border-[#3b69c7] focus:ring-[3px] focus:ring-[#3b69c7]/15 focus:outline-none";

function borderClass(invalid: boolean): string {
  return invalid ? "border-destructive" : "border-border";
}

/** Slide-over frame shared by the contact form and the CSV import. */
function DrawerFrame({
  title,
  subtitle,
  icon: Icon,
  width = "max-w-md",
  onClose,
  children,
}: {
  title: string;
  subtitle?: React.ReactNode;
  icon: LucideIcon;
  width?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const titleId = React.useId();

  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="animate-in fade-in fixed inset-0 z-50 flex justify-end bg-foreground/45 backdrop-blur-xs"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside
        aria-labelledby={titleId}
        aria-modal="true"
        className={cn(
          "animate-in slide-in-from-right flex h-full w-full flex-col border-l border-border bg-card text-foreground shadow-2xl duration-200",
          width,
        )}
        role="dialog"
      >
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <span
              aria-hidden="true"
              className="grid size-9 shrink-0 place-items-center rounded-xl bg-linear-to-br from-[#4a7cde] to-[#3662c2] text-white shadow-xs"
            >
              <Icon className="size-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-foreground" id={titleId}>
                {title}
              </h2>
              {subtitle ? (
                <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
                  {subtitle}
                </p>
              ) : null}
            </div>
          </div>
          <button
            aria-label="Close panel"
            className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            onClick={onClose}
            type="button"
          >
            <X className="size-3.5" />
          </button>
        </header>
        {children}
      </aside>
    </div>
  );
}

/**
 * Add or edit one address-book contact.
 *
 * The number is the only required field and is built from the country code
 * select plus the typed local digits; a value starting with `+` or `00` is
 * treated as already international. Editing sends the phone only when the
 * resulting digits actually changed, so fixing a name never rewrites the
 * `wa_id` conversation history points at.
 */
export function ContactDrawer({
  mode,
  contact,
  suggestions,
  onClose,
  onSaved,
}: {
  mode: "add" | "edit";
  contact?: Contact;
  suggestions: string[];
  onClose: () => void;
  onSaved: (contact: Contact) => void;
}) {
  const toast = useToast();
  const idBase = React.useId();
  const nameId = `${idBase}-name`;
  const dialId = `${idBase}-dial`;
  const phoneId = `${idBase}-phone`;
  const emailId = `${idBase}-email`;
  const labelsId = `${idBase}-labels`;

  const editing = mode === "edit" && contact ? contact : null;
  const initialPhone = React.useMemo(() => {
    if (!editing) return { dial: DEFAULT_DIAL, local: "" };
    const split = splitPhone(editing.phone);
    return { dial: split.dial, local: split.local };
  }, [editing]);

  const [dial, setDial] = React.useState(initialPhone.dial);
  const [phone, setPhone] = React.useState(initialPhone.local);
  const [name, setName] = React.useState(editing?.name ?? "");
  const [email, setEmail] = React.useState(editing?.email ?? "");
  const [tags, setTags] = React.useState<string[]>(() =>
    normaliseLabels(editing?.tags ?? []),
  );
  const [labelInput, setLabelInput] = React.useState("");
  const [touched, setTouched] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);

  const labelInputRef = React.useRef<HTMLInputElement>(null);

  const phoneError = validateContactPhone(dial, phone);
  const emailError = validateOptionalEmail(email);
  const showPhoneError = (touched || phone.length > 0) && phoneError !== "";
  const showEmailError = (touched || email.length > 0) && emailError !== "";
  const resolvedPhone = phoneError ? "" : composePhone(dial, phone);
  const dialKnown = COUNTRY_CODES.some((entry) => entry.dial === dial);
  const labelsFull = tags.length >= MAX_LABELS;

  const trimmedDraft = labelInput.trim();
  const suggestionPool = React.useMemo(() => {
    const taken = new Set(tags.map((tag) => tag.toLowerCase()));
    const query = trimmedDraft.toLowerCase();
    return suggestions
      .filter((item) => {
        const key = item.toLowerCase();
        if (taken.has(key)) return false;
        return query ? key.includes(query) : true;
      })
      .slice(0, 6);
  }, [suggestions, tags, trimmedDraft]);
  const exactInPool = suggestionPool.some(
    (item) => item.toLowerCase() === trimmedDraft.toLowerCase(),
  );
  const showAddDraft =
    trimmedDraft.length > 0 && !labelsFull && !exactInPool && !tags.some(
      (tag) => tag.toLowerCase() === trimmedDraft.toLowerCase(),
    );

  function commitLabels(raw: string) {
    const pieces = raw
      .split(/[,;|]/)
      .map((piece) => piece.trim())
      .filter(Boolean);
    setLabelInput("");
    if (pieces.length === 0) return;
    setTags((previous) => normaliseLabels([...previous, ...pieces]));
  }

  function removeLabel(tag: string) {
    setTags((previous) => previous.filter((item) => item.toLowerCase() !== tag.toLowerCase()));
  }

  function handleLabelKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (
      event.key === "Enter" ||
      event.key === "," ||
      event.key === ";" ||
      event.key === "|"
    ) {
      event.preventDefault();
      commitLabels(labelInput);
    } else if (event.key === "Backspace" && labelInput === "" && tags.length > 0) {
      setTags((previous) => previous.slice(0, -1));
    }
  }

  function cleanNumber(value: string): string {
    const plus = value.trimStart().startsWith("+");
    const digits = value.replace(/\D/g, "").slice(0, 15);
    return plus ? `+${digits}` : digits;
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTouched(true);
    setServerError(null);

    const pending = labelInput
      .split(/[,;|]/)
      .map((piece) => piece.trim())
      .filter(Boolean);
    const finalTags = pending.length ? normaliseLabels([...tags, ...pending]) : tags;

    if (phoneError || emailError) return;

    if (pending.length) {
      setTags(finalTags);
      setLabelInput("");
    }

    const nextWaId = composePhone(dial, phone);
    const draft: ContactDraft = {
      name: name.trim(),
      email: email.trim(),
      tags: finalTags,
    };

    if (editing) {
      if (nextWaId !== editing.phone) draft.phone = nextWaId;
    } else {
      draft.phone = nextWaId;
    }

    setBusy(true);
    try {
      const result = editing
        ? await updateContact(editing.id, draft)
        : await createContact(draft);
      const label = displayName(result.contact);

      setBusy(false);
      toast.push({
        title: editing ? `“${label}” updated.` : `“${label}” added.`,
        tone: "success",
      });
      onSaved(result.contact);
    } catch (caught) {
      const message = contactErrorMessage(caught, "The contact could not be saved.");
      setBusy(false);
      setServerError(message);
      toast.push({
        title: editing ? "Contact not updated" : "Contact not added",
        description: message,
        tone: "error",
      });
    }
  }

  return (
    <DrawerFrame
      icon={editing ? Pencil : BookUser}
      onClose={onClose}
      subtitle={
        editing
          ? `Update the address-book entry for ${displayName(editing)}.`
          : "Save one number to this workspace's address book."
      }
      title={editing ? "Edit contact" : "Add contact"}
    >
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={handleSubmit}>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs">
          <div>
            <label className="mb-1 block text-xs font-medium text-foreground" htmlFor={phoneId}>
              WhatsApp number <span className="text-destructive">*</span>
            </label>
            <div className="flex gap-2">
              <select
                aria-label="Country code"
                className="h-10 w-36 shrink-0 cursor-pointer rounded-lg border border-border bg-background px-2 text-[13px] text-foreground focus:border-brand focus:ring-2 focus:ring-brand/20 focus:outline-none sm:w-44"
                id={dialId}
                onChange={(event) => setDial(event.target.value)}
                value={dial}
              >
                {!dialKnown ? (
                  <option value={dial}>
                    {dial ? `${dial} · International` : "Other · full number"}
                  </option>
                ) : null}
                {COUNTRY_CODES.map((entry) => (
                  <option key={`${entry.iso}-${entry.dial}`} value={entry.dial}>
                    {entry.dial} · {entry.country}
                  </option>
                ))}
              </select>
              <input
                aria-describedby={showPhoneError ? `${phoneId}-error` : `${phoneId}-hint`}
                aria-invalid={showPhoneError}
                autoComplete="tel"
                className={cn(FIELD_CLASS, "min-w-0 flex-1 font-mono", borderClass(showPhoneError))}
                id={phoneId}
                inputMode="tel"
                onChange={(event) => setPhone(cleanNumber(event.target.value))}
                placeholder={dial === "+91" ? "9876543210" : "Phone number"}
                type="tel"
                value={phone}
              />
            </div>
            {showPhoneError ? (
              <p className="mt-1 text-[11px] text-destructive" id={`${phoneId}-error`}>
                {phoneError}
              </p>
            ) : (
              <p className="mt-1 text-[11px] text-muted-foreground" id={`${phoneId}-hint`}>
                {resolvedPhone ? (
                  <>
                    Saves as{" "}
                    <span className="font-mono text-foreground">{formatPhone(resolvedPhone)}</span>.
                    A number starting with + or 00 is used as-is.
                  </>
                ) : (
                  "Pick a country code and type the number. A number starting with + or 00 is used as-is."
                )}
              </p>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-foreground" htmlFor={nameId}>
              Display name
            </label>
            <input
              autoComplete="name"
              autoFocus={!editing}
              className={cn(FIELD_CLASS, "border-border")}
              id={nameId}
              maxLength={120}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Ramesh Kumar"
              type="text"
              value={name}
            />
            <p className="mt-1 text-[11px] text-muted-foreground">
              Optional — leave it blank and the number is shown instead.
            </p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-foreground" htmlFor={emailId}>
              Email
            </label>
            <input
              aria-describedby={showEmailError ? `${emailId}-error` : undefined}
              aria-invalid={showEmailError}
              autoComplete="email"
              className={cn(FIELD_CLASS, borderClass(showEmailError))}
              id={emailId}
              maxLength={160}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="name@company.com"
              type="email"
              value={email}
            />
            {showEmailError ? (
              <p className="mt-1 text-[11px] text-destructive" id={`${emailId}-error`}>
                {emailError}
              </p>
            ) : (
              <p className="mt-1 text-[11px] text-muted-foreground">Optional.</p>
            )}
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label
                className="flex items-center gap-1.5 text-xs font-medium text-foreground"
                htmlFor={labelsId}
              >
                <Tag aria-hidden="true" className="size-3.5 text-muted-foreground" />
                Labels
              </label>
              <span className="font-mono text-[10px] text-muted-foreground">
                {tags.length}/{MAX_LABELS}
              </span>
            </div>

            <div
              className="flex min-h-10 cursor-text flex-wrap items-center gap-1.5 rounded-lg border border-border bg-background px-2 py-1.5 transition-colors focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20"
              onClick={() => labelInputRef.current?.focus()}
            >
              {tags.map((tag) => (
                <span
                  className="inline-flex max-w-full items-center gap-1 rounded-full border border-blue-200/70 bg-[#edf4ff] px-2 py-0.5 text-[11px] font-medium text-[#3b69c7]"
                  key={tag}
                >
                  <span className="truncate">{tag}</span>
                  <button
                    aria-label={`Remove ${tag}`}
                    className="shrink-0 cursor-pointer rounded-sm p-px transition-colors hover:bg-brand/10"
                    onClick={(event) => {
                      event.stopPropagation();
                      removeLabel(tag);
                    }}
                    onMouseDown={(event) => event.preventDefault()}
                    type="button"
                  >
                    <X className="size-3" />
                  </button>
                </span>
              ))}
              <input
                aria-label="Add a label"
                className="min-w-24 flex-1 bg-transparent px-1 py-0.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
                disabled={labelsFull}
                id={labelsId}
                maxLength={MAX_LABEL_LENGTH}
                onBlur={() => commitLabels(labelInput)}
                onChange={(event) => setLabelInput(event.target.value)}
                onKeyDown={handleLabelKeyDown}
                placeholder={labelsFull ? "Label limit reached" : tags.length ? "Add label…" : "e.g. VIP, Wholesale"}
                ref={labelInputRef}
                type="text"
                value={labelInput}
              />
            </div>

            {labelsFull ? (
              <p className="mt-1 text-[11px] text-muted-foreground">
                Label limit reached — remove one to add another up to{" "}
                {MAX_LABEL_LENGTH} characters each.
              </p>
            ) : (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] tracking-wide text-muted-foreground uppercase">
                  Suggestions
                </span>
                {showAddDraft ? (
                  <button
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-dashed border-brand/50 bg-brand-soft/50 px-2 py-0.5 text-[11px] font-medium text-brand transition-colors hover:bg-brand-soft"
                    onClick={() => commitLabels(trimmedDraft)}
                    onMouseDown={(event) => event.preventDefault()}
                    type="button"
                  >
                    <Plus className="size-3" />
                    Add “{trimmedDraft.slice(0, MAX_LABEL_LENGTH)}”
                  </button>
                ) : null}
                {suggestionPool.map((item) => (
                  <button
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:border-brand/40 hover:bg-accent hover:text-foreground"
                    key={item}
                    onClick={() => commitLabels(item)}
                    onMouseDown={(event) => event.preventDefault()}
                    type="button"
                  >
                    <Plus className="size-3" />
                    {item}
                  </button>
                ))}
                {!showAddDraft && suggestionPool.length === 0 ? (
                  <span className="text-[11px] text-muted-foreground">
                    Type a label and press Enter or comma.
                  </span>
                ) : null}
              </div>
            )}

            {editing && isLegacyLabel(editing) ? (
              <p className="mt-1.5 rounded-lg border border-dashed border-border bg-secondary/40 px-2.5 py-1.5 text-[11px] leading-relaxed text-muted-foreground">
                Legacy reference:{" "}
                <span className="font-medium text-foreground">{editing.identity}</span>. Add
                labels to replace it on screen.
              </p>
            ) : null}
          </div>

          {serverError ? (
            <p
              className="rounded-lg border border-destructive/35 bg-destructive/5 px-3 py-2 text-[11.5px] leading-relaxed text-foreground"
              role="alert"
            >
              {serverError}
            </p>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border bg-secondary/30 px-5 py-3">
          <Button onClick={onClose} size="sm" type="button" variant="outline">
            Cancel
          </Button>
          <Button disabled={busy} size="sm" type="submit" variant="brand">
            {busy ? <Loader2 className="animate-spin" /> : <Check />}
            {busy
              ? "Saving…"
              : editing
                ? "Save changes"
                : "Add to address book"}
          </Button>
        </div>
      </form>
    </DrawerFrame>
  );
}

function importSummary(report: ContactImportReport): string {
  const parts = [`${report.added} added`];

  if (report.duplicates.count > 0) {
    parts.push(
      `${report.duplicates.count} duplicate${report.duplicates.count === 1 ? "" : "s"} skipped`,
    );
  }

  if (report.invalid.count > 0) {
    parts.push(`${report.invalid.count} row${report.invalid.count === 1 ? "" : "s"} skipped`);
  }

  return `${parts.join(" · ")} · ${report.total} contact${report.total === 1 ? "" : "s"} in total.`;
}

/**
 * CSV import as a slide-over: pick a file, preview `Name, Phone, Email,
 * Labels` rows, then upload. Labels are separated with `;` and accumulate on
 * contacts that already exist.
 */
export function ImportContactsDrawer({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: () => void;
}) {
  const toast = useToast();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = React.useState("");
  const [preview, setPreview] = React.useState<ParsedContactRow[]>([]);
  const [parseError, setParseError] = React.useState<string | null>(null);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [importing, setImporting] = React.useState(false);
  const [report, setReport] = React.useState<ContactImportReport | null>(null);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setReport(null);
    setServerError(null);
    setParseError(null);
    setPreview([]);
    setFileName(file.name);

    if (!/\.(csv|txt)$/i.test(file.name)) {
      setParseError("Choose a CSV file, for example the address-book template.");
      return;
    }

    try {
      const rawRows = parseCsv(await file.text());
      if (rawRows.length === 0) {
        setParseError("The file is empty.");
        return;
      }

      const rows = parseContactRows(rawRows);
      if (rows.length === 0) {
        setParseError("No contact rows were found in the file.");
        return;
      }

      if (rows.length > MAX_IMPORT_ROWS) {
        setParseError(
          `This file has ${rows.length} rows; one import carries at most ${MAX_IMPORT_ROWS}. Split the file and import the rest.`,
        );
        return;
      }

      setPreview(rows);
    } catch (caught) {
      setParseError(
        caught instanceof Error
          ? `Could not read the file: ${caught.message}.`
          : "Could not read the file.",
      );
    }
  }

  function reset() {
    setFileName("");
    setPreview([]);
    setParseError(null);
    setServerError(null);
    setReport(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  async function handleImport() {
    if (preview.length === 0 || importing) return;
    setImporting(true);
    setServerError(null);

    try {
      const result = await importContacts(toImportRows(preview));
      setImporting(false);
      setReport(result);
      onImported();
      toast.push({
        title: `Imported ${result.added} contact${result.added === 1 ? "" : "s"}.`,
        description: importSummary(result),
        tone: "success",
      });
    } catch (caught) {
      const message = contactErrorMessage(caught, "The contacts could not be imported.");
      setImporting(false);
      setServerError(message);
      toast.push({ title: "Import failed", description: message, tone: "error" });
    }
  }

  return (
    <DrawerFrame
      icon={FileSpreadsheet}
      onClose={onClose}
      subtitle="Bring a spreadsheet into the address book."
      title="Import CSV"
      width="max-w-xl"
    >
      {report ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4 text-xs">
            <div className="space-y-2 rounded-xl border border-border bg-secondary/50 p-3.5">
              <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <CheckCircle2 aria-hidden="true" className="size-4 text-brand" />
                Import finished
              </p>
              <p className="text-muted-foreground">
                <strong className="text-foreground">{report.added}</strong> added ·{" "}
                <strong className="text-foreground">{report.total}</strong> contact
                {report.total === 1 ? "" : "s"} in total.
              </p>

              {report.duplicates.count > 0 ? (
                <div className="rounded-lg border border-border bg-card px-3 py-2">
                  <p className="font-medium text-foreground">
                    {report.duplicates.count} duplicate
                    {report.duplicates.count === 1 ? "" : "s"} matched existing contacts —
                    their labels were merged
                  </p>
                  {report.duplicates.phones.length > 0 ? (
                    <p className="mt-1 font-mono text-[11px] break-words text-muted-foreground">
                      {report.duplicates.phones.map(formatPhone).join(", ")}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {report.invalid.count > 0 ? (
                <div className="rounded-lg border border-destructive/35 bg-destructive/5 px-3 py-2">
                  <p className="font-medium text-foreground">
                    {report.invalid.count} row{report.invalid.count === 1 ? "" : "s"} skipped
                  </p>
                  <ul className="mt-1 space-y-1 text-[11px] text-muted-foreground">
                    {report.invalid.rows.map((row, index) => (
                      <li key={`${row.phone}-${index}`}>
                        <span className="font-mono text-foreground">
                          {row.phone || "(blank)"}
                        </span>{" "}
                        — {row.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border bg-secondary/30 px-5 py-3">
            <Button onClick={reset} size="sm" type="button" variant="outline">
              Import another file
            </Button>
            <Button onClick={onClose} size="sm" type="button" variant="brand">
              Done
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4 text-xs">
            <div className="flex flex-col gap-2.5 rounded-xl border border-border bg-secondary/50 p-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-medium text-foreground">Column format</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Name, Phone, Email, Labels — separate labels with a semicolon (;)
                </p>
              </div>
              <Button
                onClick={() => downloadTextFile("contacts_template.csv", CONTACT_TEMPLATE_CSV)}
                size="sm"
                type="button"
                variant="outline"
              >
                <Download />
                Template
              </Button>
            </div>

            <input
              accept=".csv,text/csv"
              className="hidden"
              onChange={(event) => {
                void handleFile(event.target.files?.[0]);
              }}
              ref={inputRef}
              type="file"
            />

            <button
              className="flex w-full cursor-pointer flex-col items-center gap-1.5 rounded-xl border-2 border-dashed border-border bg-background/60 px-4 py-6 text-center transition-colors hover:border-brand/50 hover:bg-accent/50"
              onClick={() => inputRef.current?.click()}
              type="button"
            >
              <Upload aria-hidden="true" className="size-5 text-brand" />
              <span className="text-xs font-medium text-foreground">
                {fileName || "Choose a CSV file"}
              </span>
              <span className="text-[11px] text-muted-foreground">
                Columns: Name, Phone, Email, Labels
              </span>
            </button>

            {parseError ? (
              <p
                className="rounded-lg border border-destructive/35 bg-destructive/5 px-3 py-2 text-[11.5px] leading-relaxed text-foreground"
                role="alert"
              >
                {parseError}
              </p>
            ) : null}

            {preview.length > 0 ? (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-foreground">
                  Preview ({preview.length} contact{preview.length === 1 ? "" : "s"} found)
                </p>
                <div className="max-h-56 overflow-y-auto rounded-lg border border-border text-xs">
                  <table className="w-full border-collapse text-left">
                    <thead className="sticky top-0 bg-secondary text-[11px] text-muted-foreground">
                      <tr>
                        <th className="px-2 py-1.5 font-medium">Name</th>
                        <th className="px-2 py-1.5 font-medium">Phone</th>
                        <th className="px-2 py-1.5 font-medium">Email</th>
                        <th className="px-2 py-1.5 font-medium">Labels</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border text-[11.5px] text-foreground">
                      {preview.slice(0, 10).map((row, index) => (
                        <tr key={`${row.phone}-${index}`}>
                          <td className="px-2 py-1.5">{row.name || "—"}</td>
                          <td className="px-2 py-1.5 font-mono">{row.phone || "—"}</td>
                          <td className="max-w-40 truncate px-2 py-1.5 text-muted-foreground">
                            {row.email || "—"}
                          </td>
                          <td className="px-2 py-1.5">
                            {row.tags.length > 0 ? (
                              <span className="flex flex-wrap gap-1">
                                {row.tags.slice(0, 3).map((tag) => (
                                  <span
                                    className="rounded-md bg-brand-soft px-1.5 py-0.5 text-[10px] font-medium text-brand"
                                    key={tag}
                                  >
                                    {tag}
                                  </span>
                                ))}
                                {row.tags.length > 3 ? (
                                  <span className="text-[10px] text-muted-foreground">
                                    +{row.tags.length - 3}
                                  </span>
                                ) : null}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {preview.length > 10 ? (
                  <p className="text-[11px] text-muted-foreground">
                    Showing the first 10 rows; all {preview.length} will be imported.
                  </p>
                ) : null}
              </div>
            ) : null}

            {serverError ? (
              <p
                className="rounded-lg border border-destructive/35 bg-destructive/5 px-3 py-2 text-[11.5px] leading-relaxed text-foreground"
                role="alert"
              >
                {serverError}
              </p>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border bg-secondary/30 px-5 py-3">
            <Button onClick={onClose} size="sm" type="button" variant="outline">
              Cancel
            </Button>
            <Button
              disabled={importing || preview.length === 0}
              onClick={() => void handleImport()}
              size="sm"
              type="button"
              variant="brand"
            >
              {importing ? <Loader2 className="animate-spin" /> : <Upload />}
              {importing
                ? "Importing…"
                : preview.length > 0
                  ? `Import ${preview.length} contact${preview.length === 1 ? "" : "s"}`
                  : "Import contacts"}
            </Button>
          </div>
        </div>
      )}
    </DrawerFrame>
  );
}
