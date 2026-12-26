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
/** The price per user is lower from this many users. */
export const teamUsers = 2;

export interface PricingTerm {
  name: string;
  /** Price per user per month for 2 or more users, in rupees, before GST. */
  price: number;
  /** Price per month for a workspace with only 1 user, before GST. */
  singlePrice: number;
  months: number;
  discountPercent: number;
  freeSetup: boolean;
  isPopular: boolean;
}

export const terms: PricingTerm[] = [
  {
    name: "3 months",
    price: 999,
    singlePrice: 1299,
    months: 3,
    discountPercent: 0,
    freeSetup: false,
    isPopular: false,
  },
  {
    name: "6 months",
    price: 899,
    singlePrice: 1169,
    months: 6,
    discountPercent: 10,
    freeSetup: false,
    isPopular: false,
  },
  {
    name: "1 year",
    price: 799,
    singlePrice: 1039,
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
