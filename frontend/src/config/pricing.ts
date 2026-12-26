/**
 * WhatsApp is sold as one plan, Manual CRM + WhatsApp, priced per user. The
 * three cards are the same plan paid for 3 months, 6 months or 1 year.
 *
 * These prices must match the "Standard" plan on crm.aotms.com. Every price on
 * this site reads from this file and `setup.ts`.
 *
 * Meta's own message charges are deliberately absent: Meta bills those to the
 * client's WhatsApp Business account, with no margin added here.
 */
export const minimumUsers = 3;

export interface PricingTerm {
  name: string;
  /** Price for one user for one month, in rupees, before GST. */
  price: number;
  months: number;
  discountPercent: number;
  freeSetup: boolean;
  isPopular: boolean;
}

export const terms: PricingTerm[] = [
  {
    name: "3 months",
    price: 999,
    months: 3,
    discountPercent: 0,
    freeSetup: false,
    isPopular: false,
  },
  {
    name: "6 months",
    price: 899,
    months: 6,
    discountPercent: 10,
    freeSetup: false,
    isPopular: false,
  },
  {
    name: "1 year",
    price: 799,
    months: 12,
    discountPercent: 20,
    freeSetup: true,
    isPopular: true,
  },
];

/** The same in every term, as listed for this plan on crm.aotms.com. */
export const planFeatures = [
  "Leads, campaigns, follow-ups and to-dos",
  "Quotations, GST invoices and fee receipts",
  "Shared WhatsApp inbox, contacts and templates",
  "Bulk broadcasts, workflows and chatbot",
  "Meta Lead forms and Google Sheets sync",
  "No AOTMS charge per conversation",
];
