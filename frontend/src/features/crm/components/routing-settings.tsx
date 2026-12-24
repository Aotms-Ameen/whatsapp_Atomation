"use client";

import * as React from "react";
import {
  BellRing,
  Clock,
  GitBranch,
  Loader2,
  Save,
  Users,
} from "lucide-react";

import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";

import { ApiError, saveCrmSettings, type CrmSettings } from "../api";

const FIELD =
  "mt-1.5 h-9.5 w-full rounded-xl border border-slate-200/90 bg-white px-3 text-[13px] text-slate-900 shadow-2xs outline-none transition placeholder:text-slate-400 focus-visible:border-[#3b69c7] focus-visible:ring-[3px] focus-visible:ring-[#3b69c7]/15";

/**
 * Two-panel Routing & Alert Studio:
 * - Left: Round-robin team designation rotation, auto-assign & follow-up SLA
 * - Right: Personal WhatsApp instant alerts on price & product details queries
 */
export function RoutingSettings({
  settings,
  onSaved,
}: {
  settings: CrmSettings;
  onSaved: (next: CrmSettings) => void;
}) {
  const toast = useToast();
  const [designation, setDesignation] = React.useState(
    settings.leadDesignation ?? "",
  );
  const [autoAssign, setAutoAssign] = React.useState(settings.autoAssign);
  const [autoTask, setAutoTask] = React.useState(settings.autoTask);
  const [dueHours, setDueHours] = React.useState(String(settings.taskDueHours));
  const [alertTemplate, setAlertTemplate] = React.useState(
    settings.alertTemplateName ?? "",
  );
  const [alertLanguage, setAlertLanguage] = React.useState(
    settings.alertTemplateLanguage || "en",
  );
  const [alertPrice, setAlertPrice] = React.useState(settings.alertOnPrice);
  const [alertDetails, setAlertDetails] = React.useState(
    settings.alertOnDetails,
  );
  const [busy, setBusy] = React.useState(false);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const hours = Number(dueHours);
    if (!Number.isInteger(hours) || hours < 1 || hours > 720) {
      toast.push({
        tone: "error",
        title: "Due hours must be a whole number from 1 to 720",
        duration: 0,
      });
      return;
    }

    const name = alertTemplate.trim();
    if (name && !/^[a-z0-9_]{1,512}$/.test(name)) {
      toast.push({
        tone: "error",
        title: "Template names use lowercase letters, digits and underscores",
        description:
          "Copy the name exactly as it appears on the Templates screen.",
        duration: 0,
      });
      return;
    }

    setBusy(true);

    try {
      const next = await saveCrmSettings({
        leadDesignation: designation || null,
        autoAssign,
        autoTask,
        taskDueHours: hours,
        alertTemplateName: name || null,
        alertTemplateLanguage: alertLanguage.trim() || "en",
        alertOnPrice: alertPrice,
        alertOnDetails: alertDetails,
      });

      onSaved(next);
      setDesignation(next.leadDesignation ?? "");
      setAlertTemplate(next.alertTemplateName ?? "");
      setAlertLanguage(next.alertTemplateLanguage);
      setAlertPrice(next.alertOnPrice);
      setAlertDetails(next.alertOnDetails);
      toast.push({ tone: "success", title: "Lead routing saved" });
    } catch (caught) {
      toast.push({
        tone: "error",
        title: "Could not save the routing",
        description:
          caught instanceof ApiError ? caught.message : "The request failed.",
        duration: 0,
      });
    } finally {
      setBusy(false);
    }
  }

  const noRoster = settings.designations.length === 0;

  return (
    <form
      className="grid grid-cols-1 gap-5 lg:grid-cols-12"
      onSubmit={(event) => void save(event)}
    >
      {/* Left Column: Round-Robin Lead Assignment & Follow-Up Rules */}
      <div className="dash-glass-card space-y-5 rounded-[1.5rem] p-5 lg:col-span-6">
        <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
          <span className="grid size-9 place-items-center rounded-xl bg-blue-50 text-[#3b69c7]">
            <GitBranch className="size-4.5" />
          </span>
          <div>
            <h3 className="text-[15px] font-semibold text-slate-900">
              Lead Rotation &amp; Assignment
            </h3>
            <p className="text-[12px] text-slate-500">
              Automatically distribute incoming interested leads across your team
            </p>
          </div>
        </div>

        <div>
          <Label
            htmlFor="lead-designation"
            className="flex items-center gap-1.5 text-[12.5px] font-semibold text-slate-800"
          >
            <Users className="size-3.5 text-slate-400" />
            New leads go to
          </Label>
          <select
            className={FIELD}
            disabled={noRoster || busy}
            id="lead-designation"
            onChange={(event) => setDesignation(event.target.value)}
            value={designation}
          >
            <option value="">Choose a designation</option>
            {settings.designations.map((row) => (
              <option key={row} value={row}>
                {row}
              </option>
            ))}
          </select>

          <p className="mt-1.5 text-[12px] leading-relaxed text-slate-500">
            {noRoster
              ? "Nobody on the roster has a designation yet. Set one for each person on Team & permissions, then come back."
              : settings.effectiveDesignation
                ? `Active rotation group: ${settings.effectiveDesignation}.`
                : "Nothing rotates until a designation is chosen and someone on the roster carries it."}
          </p>
        </div>

        <div className="space-y-3">
          <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200/75 bg-slate-50/60 p-3.5">
            <div>
              <Label
                htmlFor="auto-assign"
                className="text-[13px] font-semibold text-slate-900"
              >
                Assign the conversation
              </Label>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-slate-500">
                Hands each interested lead to the next employee in round-robin
                rotation immediately.
              </p>
            </div>
            <Switch
              checked={autoAssign}
              disabled={busy}
              id="auto-assign"
              onCheckedChange={setAutoAssign}
            />
          </div>

          <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200/75 bg-slate-50/60 p-3.5">
            <div>
              <Label
                htmlFor="auto-task"
                className="text-[13px] font-semibold text-slate-900"
              >
                Open a follow-up task
              </Label>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-slate-500">
                Automatically creates a timed reminder in My Follow-ups for
                every interested lead.
              </p>
            </div>
            <Switch
              checked={autoTask}
              disabled={busy}
              id="auto-task"
              onCheckedChange={setAutoTask}
            />
          </div>
        </div>

        <div>
          <Label
            htmlFor="due-hours"
            className="flex items-center gap-1.5 text-[12.5px] font-semibold text-slate-800"
          >
            <Clock className="size-3.5 text-slate-400" />
            Close the follow-up within
          </Label>
          <div className="mt-1.5 flex items-center gap-2.5">
            <input
              className="h-9.5 w-24 rounded-xl border border-slate-200/90 bg-white px-3 text-[13.5px] font-semibold text-slate-900 tabular-nums shadow-2xs outline-none focus-visible:border-[#3b69c7] focus-visible:ring-[3px] focus-visible:ring-[#3b69c7]/15"
              disabled={busy}
              id="due-hours"
              inputMode="numeric"
              max={720}
              min={1}
              onChange={(event) => setDueHours(event.target.value)}
              type="number"
              value={dueHours}
            />
            <span className="text-[12.5px] font-medium text-slate-500">
              hours SLA deadline
            </span>
          </div>
        </div>
      </div>

      {/* Right Column: Instant Personal WhatsApp Team Alerts */}
      <div className="dash-glass-card flex flex-col justify-between gap-5 rounded-[1.5rem] p-5 lg:col-span-6">
        <div className="space-y-4">
          <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
            <span className="grid size-9 place-items-center rounded-xl bg-orange-50 text-orange-500">
              <BellRing className="size-4.5" />
            </span>
            <div>
              <h3 className="text-[15px] font-semibold text-slate-900">
                Personal WhatsApp Team Alerts
              </h3>
              <p className="text-[12px] text-slate-500">
                Notify the assigned agent on WhatsApp when a buyer asks key questions
              </p>
            </div>
          </div>

          <div>
            <Label
              htmlFor="alert-template"
              className="text-[12.5px] font-semibold text-slate-800"
            >
              Approved Meta alert template
            </Label>
            <div className="mt-1 grid gap-2 sm:grid-cols-[1fr_6.5rem]">
              <input
                className={FIELD}
                disabled={busy}
                id="alert-template"
                onChange={(event) => setAlertTemplate(event.target.value)}
                placeholder="lead_alert"
                spellCheck={false}
                value={alertTemplate}
              />
              <input
                aria-label="Template language"
                className={FIELD}
                disabled={busy}
                onChange={(event) => setAlertLanguage(event.target.value)}
                placeholder="en"
                spellCheck={false}
                value={alertLanguage}
              />
            </div>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-500">
              Needs 4 variables: employee name, customer name, phone, and
              question. Leave empty to turn off personal alerts.
            </p>
          </div>

          <div className="space-y-3">
            <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200/75 bg-slate-50/60 p-3.5">
              <div>
                <Label
                  htmlFor="alert-price"
                  className="text-[13px] font-semibold text-slate-900"
                >
                  When they ask the price
                </Label>
                <p className="mt-0.5 text-[11.5px] leading-relaxed text-slate-500">
                  &ldquo;Price&rdquo;, &ldquo;how much&rdquo;, &ldquo;rate&rdquo;,
                  &ldquo;quotation&rdquo; in English, Telugu, Hindi, and Tamil.
                </p>
              </div>
              <Switch
                checked={alertPrice}
                disabled={busy}
                id="alert-price"
                onCheckedChange={setAlertPrice}
              />
            </div>

            <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200/75 bg-slate-50/60 p-3.5">
              <div>
                <Label
                  htmlFor="alert-details"
                  className="text-[13px] font-semibold text-slate-900"
                >
                  When they ask for details
                </Label>
                <p className="mt-0.5 text-[11.5px] leading-relaxed text-slate-500">
                  &ldquo;Details&rdquo;, &ldquo;catalogue&rdquo;,
                  &ldquo;brochure&rdquo;, specifications, sizes, and warranty.
                </p>
              </div>
              <Switch
                checked={alertDetails}
                disabled={busy}
                id="alert-details"
                onCheckedChange={setAlertDetails}
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-100 pt-4">
          <button
            disabled={busy}
            type="submit"
            className="dash-glass-btn-orange inline-flex h-9.5 items-center gap-2 rounded-lg px-5 text-[13px] font-semibold disabled:opacity-55"
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="size-4" aria-hidden="true" />
            )}
            Save routing
          </button>
        </div>
      </div>
    </form>
  );
}
