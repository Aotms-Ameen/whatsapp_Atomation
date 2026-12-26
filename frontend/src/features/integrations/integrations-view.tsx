"use client";

import {
  IntegrationShowcase,
  type Integration,
} from "@/components/ui/integration-showcase";

/** Generic SaaS tools shown in the standalone Integrations showcase. */
const INTEGRATIONS: Integration[] = [
  {
    name: "Google Sheets",
    description: "Append contacts, orders and form replies to a sheet.",
    iconSrc: "https://www.google.com/s2/favicons?domain=sheets.google.com&sz=128",
    href: "/workspace/apps/google-sheets",
  },
  {
    name: "Google Calendar",
    description: "Book demos and follow-ups from chat conversations.",
    iconSrc: "https://www.google.com/s2/favicons?domain=calendar.google.com&sz=128",
    href: "https://calendar.google.com/",
  },
  {
    name: "Gmail",
    description: "Send and receive email updates from your workspace.",
    iconSrc: "https://www.google.com/s2/favicons?domain=mail.google.com&sz=128",
    href: "https://mail.google.com/",
  },
  {
    name: "Google Drive",
    description: "Store and share brochures, media and documents.",
    iconSrc: "https://www.google.com/s2/favicons?domain=drive.google.com&sz=128",
    href: "https://drive.google.com/",
  },
  {
    name: "Zoho CRM",
    description: "Sync leads and contacts with your sales pipeline.",
    iconSrc: "https://www.google.com/s2/favicons?domain=zoho.com&sz=128",
    href: "https://www.zoho.com/crm/",
  },
  {
    name: "HubSpot",
    description: "Create deals and contacts from new WhatsApp leads.",
    iconSrc: "https://www.google.com/s2/favicons?domain=hubspot.com&sz=128",
    href: "https://www.hubspot.com/",
  },
  {
    name: "Salesforce",
    description: "Push qualified leads and activity into your CRM.",
    iconSrc: "https://www.google.com/s2/favicons?domain=salesforce.com&sz=128",
    href: "https://www.salesforce.com/",
  },
  {
    name: "Slack",
    description: "Post new conversations and alerts to your channels.",
    iconSrc: "https://www.google.com/s2/favicons?domain=slack.com&sz=128",
    href: "https://slack.com/",
  },
  {
    name: "Notion",
    description: "Save chat summaries and notes to your workspace.",
    iconSrc: "https://www.google.com/s2/favicons?domain=notion.so&sz=128",
    href: "https://www.notion.com/",
  },
  {
    name: "Zapier",
    description: "Connect WhatsApp events to thousands of other apps.",
    iconSrc: "https://www.google.com/s2/favicons?domain=zapier.com&sz=128",
    href: "https://zapier.com/",
  },
  {
    name: "Make",
    description: "Build visual automations across thousands of apps.",
    iconSrc: "https://www.google.com/s2/favicons?domain=make.com&sz=128",
    href: "https://www.make.com/",
  },
  {
    name: "Pipedream",
    description: "Run event-driven workflows with code and APIs.",
    iconSrc: "https://www.google.com/s2/favicons?domain=pipedream.com&sz=128",
    href: "https://pipedream.com/",
  },
  {
    name: "Shopify",
    description: "Send order updates and share carts on WhatsApp.",
    iconSrc: "https://www.google.com/s2/favicons?domain=shopify.com&sz=128",
    href: "https://www.shopify.com/",
  },
  {
    name: "WooCommerce",
    description: "Notify customers about orders and shipping updates.",
    iconSrc: "https://www.google.com/s2/favicons?domain=woocommerce.com&sz=128",
    href: "https://woocommerce.com/",
  },
  {
    name: "Airtable",
    description: "Mirror leads and conversations in a flexible base.",
    iconSrc: "https://www.google.com/s2/favicons?domain=airtable.com&sz=128",
    href: "https://www.airtable.com/",
  },
  {
    name: "Trello",
    description: "Turn customer requests into cards on your boards.",
    iconSrc: "https://www.google.com/s2/favicons?domain=trello.com&sz=128",
    href: "https://trello.com/",
  },
  {
    name: "Asana",
    description: "Create tasks and assign follow-ups to your team.",
    iconSrc: "https://www.google.com/s2/favicons?domain=asana.com&sz=128",
    href: "https://asana.com/",
  },
  {
    name: "ClickUp",
    description: "Track support and sales tasks from conversations.",
    iconSrc: "https://www.google.com/s2/favicons?domain=clickup.com&sz=128",
    href: "https://clickup.com/",
  },
  {
    name: "Monday.com",
    description: "Update boards and pipelines with new leads.",
    iconSrc: "https://www.google.com/s2/favicons?domain=monday.com&sz=128",
    href: "https://monday.com/",
  },
  {
    name: "Mailchimp",
    description: "Keep newsletter subscribers and tags in sync.",
    iconSrc: "https://www.google.com/s2/favicons?domain=mailchimp.com&sz=128",
    href: "https://mailchimp.com/",
  },
  {
    name: "Stripe",
    description: "Send payment links and record invoices from chats.",
    iconSrc: "https://www.google.com/s2/favicons?domain=stripe.com&sz=128",
    href: "https://stripe.com/",
  },
  {
    name: "Razorpay",
    description: "Share payment links and confirm orders on WhatsApp.",
    iconSrc: "https://www.google.com/s2/favicons?domain=razorpay.com&sz=128",
    href: "https://razorpay.com/",
  },
  {
    name: "Calendly",
    description: "Share booking links and confirm appointments.",
    iconSrc: "https://www.google.com/s2/favicons?domain=calendly.com&sz=128",
    href: "https://calendly.com/",
  },
  {
    name: "Zoom",
    description: "Send meeting links and reminders automatically.",
    iconSrc: "https://www.google.com/s2/favicons?domain=zoom.us&sz=128",
    href: "https://zoom.us/",
  },
  {
    name: "Typeform",
    description: "Turn answers into contacts and WhatsApp follow-ups.",
    iconSrc: "https://www.google.com/s2/favicons?domain=typeform.com&sz=128",
    href: "https://www.typeform.com/",
  },
  {
    name: "Dropbox",
    description: "Store brochures and media files for quick sharing.",
    iconSrc: "https://www.google.com/s2/favicons?domain=dropbox.com&sz=128",
    href: "https://www.dropbox.com/",
  },
  {
    name: "Intercom",
    description: "Share customer context between support and sales.",
    iconSrc: "https://www.google.com/s2/favicons?domain=intercom.com&sz=128",
    href: "https://www.intercom.com/",
  },
  {
    name: "Zendesk",
    description: "Create tickets from WhatsApp conversations.",
    iconSrc: "https://www.google.com/s2/favicons?domain=zendesk.com&sz=128",
    href: "https://www.zendesk.com/",
  },
  {
    name: "Freshdesk",
    description: "Sync support tickets and customer replies.",
    iconSrc: "https://www.google.com/s2/favicons?domain=freshdesk.com&sz=128",
    href: "https://www.freshdesk.com/",
  },
  {
    name: "Twilio",
    description: "Send SMS notifications alongside WhatsApp messages.",
    iconSrc: "https://www.google.com/s2/favicons?domain=twilio.com&sz=128",
    href: "https://www.twilio.com/",
  },
];

export function IntegrationsView() {
  return (
    <IntegrationShowcase
      title="Connect your ~favorite~ tools"
      subtitle="Bring the apps your team already uses into your WhatsApp workspace. Sync contacts, automate follow-ups and keep every conversation in one place. Integrate with thousands of tools using Zapier, Make or Pipedream."
      illustrationSrc="/integrations-illustration.png"
      illustrationAlt="Illustration of connected apps around a WhatsApp workspace"
      integrations={INTEGRATIONS}
    />
  );
}
