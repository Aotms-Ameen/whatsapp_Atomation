"use client";

import * as React from "react";
import {
  BookUser,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Mail,
  Pencil,
  Phone,
  Tag,
  Upload,
  User,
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
  formatPhone,
  fromWaId,
  parseContactRows,
  parseCsv,
  toImportRows,
  toWaId,
  validateEmail,
  validatePhoneField,
  type ParsedContactRow,
} from "./contacts-logic";
import { CONTACT_TEMPLATE_CSV, downloadTextFile } from "./download";

/** The server accepts at most this many rows in one import. */
const MAX_IMPORT_ROWS = 5_000;
const IDENTITY_SUGGESTIONS = ["General", "Client", "Vendor", "Partner"];

const INPUT_CLASS =
  "w-full rounded-lg border bg-background px-3 py-2 text-sm text-foreground transition-colors placeholder:text-muted-foreground focus:border-brand focus:ring-2 focus:ring-brand/20 focus:outline-none";

function borderClass(invalid: boolean): string {
  return invalid ? "border-destructive" : "border-border";
}

/** The frame both contact dialogs share: backdrop, Escape, close button. */
function Modal({
  title,
  subtitle,
  icon: Icon,
  maxWidth = "max-w-md",
  onClose,
  children,
}: {
  title: string;
  subtitle?: React.ReactNode;
  icon: LucideIcon;
  maxWidth?: string;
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
      className="animate-in fade-in fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-foreground/45 p-4 backdrop-blur-xs"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        aria-labelledby={titleId}
        aria-modal="true"
        className={cn(
          "my-auto w-full space-y-4 rounded-2xl border border-border bg-card p-5 text-foreground shadow-xl sm:p-6",
          maxWidth,
        )}
        role="dialog"
      >
        <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
              <Icon aria-hidden="true" className="size-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-foreground" id={titleId}>
                {title}
              </h2>
              {subtitle ? (
                <p className="mt-0.5 text-[11.5px] text-muted-foreground">{subtitle}</p>
              ) : null}
            </div>
          </div>
          <button
            aria-label="Close dialog"
            className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            onClick={onClose}
            type="button"
          >
            <X className="size-3.5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/**
 * Add a contact by hand, or edit an existing one.
 *
 * The number is the only required field: a contact typed as `9876543210`
 * gains `+91` on save, while a full international number is sent unchanged.
 * Editing sends the phone only when its digits actually changed, so fixing a
 * spelling never rewrites the `wa_id` the conversation history points at.
 */
export function ContactFormDialog({
  mode,
  contact,
  onClose,
  onSaved,
}: {
  mode: "add" | "edit";
  contact?: Contact;
  onClose: () => void;
  onSaved: (contact: Contact) => void;
}) {
  const toast = useToast();
  const idBase = React.useId();
  const nameId = `${idBase}-name`;
  const phoneId = `${idBase}-phone`;
  const emailId = `${idBase}-email`;
  const identityId = `${idBase}-identity`;

  const editing = mode === "edit" && contact ? contact : null;
  const [name, setName] = React.useState(editing?.name ?? "");
  const [phone, setPhone] = React.useState(editing ? fromWaId(editing.phone) : "");
  const [email, setEmail] = React.useState(editing?.email ?? "");
  const [identity, setIdentity] = React.useState(
    editing ? editing.identity || "General" : "General",
  );
  const [touched, setTouched] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);

  const phoneError = validatePhoneField(phone);
  const emailError = email.trim() ? validateEmail(email) : "";
  const showPhoneError = (touched || phone.length > 0) && phoneError !== "";
  const showEmailError = (touched || email.length > 0) && emailError !== "";
  const phoneDigits = phone.replace(/\D/g, "");
  const phonePrefix = phoneDigits.length > 10 ? "+" : "+91";

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTouched(true);
    setServerError(null);

    if (phoneError || emailError) return;

    const nextWaId = toWaId(phone);
    const draft: ContactDraft = {
      name: name.trim(),
      email: email.trim(),
      identity: identity.trim(),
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
      const label = result.contact.name || formatPhone(result.contact.phone);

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
    <Modal
      icon={editing ? Pencil : BookUser}
      onClose={onClose}
      subtitle={
        editing
          ? `Update the profile for ${editing.name || formatPhone(editing.phone)}`
          : "Save one number to this workspace's contact list."
      }
      title={editing ? "Edit contact" : "Add contact"}
    >
      <form className="space-y-3.5 text-xs" id={`${idBase}-form`} onSubmit={handleSubmit}>
        <div>
          <label className="mb-1 block text-xs font-medium text-foreground" htmlFor={nameId}>
            Name
          </label>
          <div className="relative">
            <User
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
            />
            <input
              autoComplete="name"
              className={cn(INPUT_CLASS, "border-border pl-9")}
              id={nameId}
              maxLength={120}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Ramesh Kumar"
              type="text"
              value={name}
            />
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Shown on the card; left blank, the card uses the number.
          </p>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-foreground" htmlFor={phoneId}>
            WhatsApp mobile number <span className="text-destructive">*</span>
          </label>
          <div className="relative">
            <span className="pointer-events-none absolute top-1/2 left-3 flex -translate-y-1/2 items-center gap-1 font-mono text-[11.5px] text-muted-foreground">
              <Phone aria-hidden="true" className="size-3.5 text-whatsapp" />
              {phonePrefix}
            </span>
            <input
              aria-describedby={showPhoneError ? `${phoneId}-error` : `${phoneId}-hint`}
              aria-invalid={showPhoneError}
              autoComplete="tel"
              className={cn(
                INPUT_CLASS,
                "font-mono",
                borderClass(showPhoneError),
                phonePrefix === "+91" ? "pl-14" : "pl-9",
              )}
              id={phoneId}
              inputMode="tel"
              onChange={(event) =>
                setPhone(event.target.value.replace(/\D/g, "").slice(0, 15))
              }
              placeholder="9876543210"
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
              A 10-digit Indian number gains +91; longer numbers are read as international.
            </p>
          )}
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-foreground" htmlFor={emailId}>
            Email
          </label>
          <div className="relative">
            <Mail
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
            />
            <input
              aria-describedby={showEmailError ? `${emailId}-error` : undefined}
              aria-invalid={showEmailError}
              autoComplete="email"
              className={cn(INPUT_CLASS, borderClass(showEmailError), "pl-9 font-mono")}
              id={emailId}
              maxLength={160}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="ramesh@company.com"
              type="email"
              value={email}
            />
          </div>
          {showEmailError ? (
            <p className="mt-1 text-[11px] text-destructive" id={`${emailId}-error`}>
              {emailError}
            </p>
          ) : null}
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-foreground" htmlFor={identityId}>
            Identity
          </label>
          <div className="relative">
            <Tag
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
            />
            <input
              className={cn(INPUT_CLASS, "border-border pl-9")}
              id={identityId}
              maxLength={120}
              onChange={(event) => setIdentity(event.target.value)}
              placeholder="e.g. Client, Lead, Vendor"
              type="text"
              value={identity}
            />
          </div>
          <div className="flex flex-wrap items-center gap-1 pt-1.5">
            <span className="text-[10px] tracking-wide text-muted-foreground uppercase">
              Quick:
            </span>
            {IDENTITY_SUGGESTIONS.map((tag) => (
              <button
                className={cn(
                  "cursor-pointer rounded-md border px-2 py-0.5 text-[10px] transition-colors",
                  identity === tag
                    ? "border-brand bg-brand text-brand-foreground"
                    : "border-border bg-background text-muted-foreground hover:bg-accent hover:text-foreground",
                )}
                key={tag}
                onClick={() => setIdentity(tag)}
                type="button"
              >
                {tag}
              </button>
            ))}
          </div>
        </div>

        {serverError ? (
          <p
            className="rounded-lg border border-destructive/35 bg-destructive/5 px-3 py-2 text-[11.5px] leading-relaxed text-foreground"
            role="alert"
          >
            {serverError}
          </p>
        ) : null}
      </form>

      <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
        <Button onClick={onClose} size="sm" type="button" variant="outline">
          Cancel
        </Button>
        <Button disabled={busy} form={`${idBase}-form`} size="sm" type="submit" variant="brand">
          {busy ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
          {busy ? "Saving…" : editing ? "Save changes" : "Add contact"}
        </Button>
      </div>
    </Modal>
  );
}

function importSummary(report: ContactImportReport): string {
  const parts = [`${report.added} added`];

  if (report.duplicates.count > 0) {
    parts.push(`${report.duplicates.count} duplicate${report.duplicates.count === 1 ? "" : "s"} skipped`);
  }

  if (report.invalid.count > 0) {
    parts.push(`${report.invalid.count} row${report.invalid.count === 1 ? "" : "s"} skipped`);
  }

  return `${parts.join(" · ")} · ${report.total} contact${report.total === 1 ? "" : "s"} in total.`;
}

/** CSV import: pick a file, preview the parsed rows, then upload them. */
export function ImportContactsDialog({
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
      setParseError("Choose a CSV file, for example the contacts template.");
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
    <Modal
      icon={FileSpreadsheet}
      maxWidth="max-w-xl"
      onClose={onClose}
      subtitle="Import contacts from a CSV file."
      title="Import contacts"
    >
      {report ? (
        <div className="space-y-3 text-xs">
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
                  {report.duplicates.count === 1 ? "" : "s"} skipped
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

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
            <Button onClick={reset} size="sm" type="button" variant="outline">
              Import another file
            </Button>
            <Button onClick={onClose} size="sm" type="button" variant="brand">
              Done
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-2.5 rounded-xl border border-border bg-secondary/50 p-3 text-xs sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-medium text-foreground">Column format</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                First name, Phone, Email, Identity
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
              Columns: First name, Phone, Email, Identity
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
              <div className="max-h-48 overflow-y-auto rounded-lg border border-border text-xs">
                <table className="w-full border-collapse text-left">
                  <thead className="sticky top-0 bg-secondary text-[11px] text-muted-foreground">
                    <tr>
                      <th className="px-2 py-1.5 font-medium">Name</th>
                      <th className="px-2 py-1.5 font-medium">Phone</th>
                      <th className="px-2 py-1.5 font-medium">Email</th>
                      <th className="px-2 py-1.5 font-medium">Identity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border font-mono text-[11.5px] text-foreground">
                    {preview.slice(0, 10).map((row, index) => (
                      <tr key={`${row.phone}-${index}`}>
                        <td className="px-2 py-1.5 font-sans">{row.name}</td>
                        <td className="px-2 py-1.5">{row.phone || "—"}</td>
                        <td className="max-w-40 truncate px-2 py-1.5 text-muted-foreground">
                          {row.email || "—"}
                        </td>
                        <td className="px-2 py-1.5 text-muted-foreground">
                          {row.identity || "General"}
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

          <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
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
        </>
      )}
    </Modal>
  );
}
