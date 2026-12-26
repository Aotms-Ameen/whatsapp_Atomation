"use client";

import {
  IntegrationShowcase,
  type Integration,
} from "@/components/ui/integration-showcase";

/** Generic SaaS tools shown in the standalone Integrations showcase. */
const INTEGRATIONS: Integration[] = [
  {
    name: "Zoho CRM",
    description: "Sync leads and contacts with your sales pipeline.",
    iconSrc: "https://www.google.com/s2/favicons?domain=zoho.com&sz=128",
  },
  {
    name: "HubSpot",
    description: "Create deals and contacts from new WhatsApp leads.",
    iconSrc: "https://www.google.com/s2/favicons?domain=hubspot.com&sz=128",
  },
  {
    name: "Slack",
    description: "Post new conversations and alerts to your channels.",
    iconSrc: "https://www.google.com/s2/favicons?domain=slack.com&sz=128",
  },
  {
    name: "Notion",
    description: "Save chat summaries and notes to your workspace.",
    iconSrc: "https://www.google.com/s2/favicons?domain=notion.so&sz=128",
  },
  {
    name: "Google Sheets",
    description: "Append contacts, orders and form replies to a sheet.",
    iconSrc: "https://www.google.com/s2/favicons?domain=sheets.google.com&sz=128",
  },
  {
    name: "Google Calendar",
    description: "Book demos and follow-ups from chat conversations.",
    iconSrc: "https://www.google.com/s2/favicons?domain=calendar.google.com&sz=128",
  },
  {
    name: "Zapier",
    description: "Connect WhatsApp events to thousands of other apps.",
    iconSrc: "https://www.google.com/s2/favicons?domain=zapier.com&sz=128",
  },
  {
    name: "Shopify",
    description: "Send order updates and share carts on WhatsApp.",
    iconSrc: "https://www.google.com/s2/favicons?domain=shopify.com&sz=128",
  },
  {
    name: "Airtable",
    description: "Mirror leads and conversations in a flexible base.",
    iconSrc: "https://www.google.com/s2/favicons?domain=airtable.com&sz=128",
  },
  {
    name: "Trello",
    description: "Turn customer requests into cards on your boards.",
    iconSrc: "https://www.google.com/s2/favicons?domain=trello.com&sz=128",
  },
  {
    name: "Mailchimp",
    description: "Keep newsletter subscribers and tags in sync.",
    iconSrc: "https://www.google.com/s2/favicons?domain=mailchimp.com&sz=128",
  },
  {
    name: "Stripe",
    description: "Send payment links and record invoices from chats.",
    iconSrc: "https://www.google.com/s2/favicons?domain=stripe.com&sz=128",
  },
  {
    name: "Calendly",
    description: "Share booking links and confirm appointments.",
    iconSrc: "https://www.google.com/s2/favicons?domain=calendly.com&sz=128",
  },
  {
    name: "Typeform",
    description: "Turn answers into contacts and WhatsApp follow-ups.",
    iconSrc: "https://www.google.com/s2/favicons?domain=typeform.com&sz=128",
  },
  {
    name: "Dropbox",
    description: "Store brochures and media files for quick sharing.",
    iconSrc: "https://www.google.com/s2/favicons?domain=dropbox.com&sz=128",
  },
  {
    name: "Intercom",
    description: "Share customer context between support and sales.",
    iconSrc: "https://www.google.com/s2/favicons?domain=intercom.com&sz=128",
  },
];

export function IntegrationsView() {
  return (
    <IntegrationShowcase
      title="Connect your ~favorite~ tools"
      subtitle="Bring the apps your team already uses into your WhatsApp workspace. Sync contacts, automate follow-ups and keep every conversation in one place."
      illustrationSrc="/integrations-showcase.png"
      illustrationAlt="Illustration of connected apps around a WhatsApp workspace"
      integrations={INTEGRATIONS}
    />
  );
}
