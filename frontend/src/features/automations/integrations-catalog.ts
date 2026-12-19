/**
 * The first connectors planned for the automation engine. Kept as plain data
 * so the gallery, and later the rule builder's action picker, read one list.
 *
 * Nothing here connects yet — the Connect button is deliberately disabled
 * until the backend connector and its OAuth flow exist, so the catalog never
 * promises a connection it cannot make.
 */
export type IntegrationId =
  | "zoho-crm"
  | "google-sheets"
  | "google-calendar"
  | "slack";

export type IntegrationCategory =
  | "CRM"
  | "Spreadsheets"
  | "Scheduling"
  | "Messaging";

export interface AutomationIntegration {
  id: IntegrationId;
  name: string;
  category: IntegrationCategory;
  description: string;
  /** The rule actions the connector is planned to expose. */
  actions: string[];
}

export const automationIntegrations: AutomationIntegration[] = [
  {
    id: "zoho-crm",
    name: "Zoho CRM",
    category: "CRM",
    description:
      "Push every new WhatsApp lead into Zoho as a record, and let a rule act on the pipeline stage stored there.",
    actions: ["Create leads and contacts", "Update a record's fields", "Read deal stage into rules"],
  },
  {
    id: "google-sheets",
    name: "Google Sheets",
    category: "Spreadsheets",
    description:
      "Append each new lead as a row in a sheet your team already works from, or read rows to decide who gets a follow-up.",
    actions: ["Append a row", "Update a row", "Read rows as a trigger"],
  },
  {
    id: "google-calendar",
    name: "Google Calendar",
    category: "Scheduling",
    description:
      "Book appointments and reminders against your team's calendar whenever a customer picks a slot in chat.",
    actions: ["Create an event", "Reschedule or cancel", "Send appointment reminders"],
  },
  {
    id: "slack",
    name: "Slack",
    category: "Messaging",
    description:
      "Post lead alerts and daily summaries into the Slack channel your sales team watches.",
    actions: ["Post a lead alert", "Send a daily summary", "Notify a channel on failure"],
  },
];
