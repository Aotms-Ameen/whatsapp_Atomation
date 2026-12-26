import { CheckCircle } from "@phosphor-icons/react/dist/ssr";

import { CtaLink } from "@/components/marketing/cta-link";
import { teamUsers, planFeatures, terms } from "@/config/pricing";
import { setup } from "@/config/setup";
import { cn } from "@/lib/utils";

const rupees = (value: number) => `₹${value.toLocaleString("en-IN")}`;

/**
 * One plan, one card for each payment term. Meta's per-message charges are
 * explained in their own block instead of being priced here, because Meta bills
 * them to the client's own account.
 */
export function Pricing() {
  return (
    <section
      id="plans"
      className="scroll-mt-24 border-b border-border bg-background text-foreground"
    >
      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
        <div className="mx-auto max-w-[680px] text-center">
          <p className="caption-3 text-brand">Pricing</p>
          <h2 className="heading-2 mt-4">One plan. Pay less for longer.</h2>
          <p className="body-2 mt-6 text-muted-foreground">
            Manual CRM + WhatsApp, priced per user with everything included.
            Start with 1 user, and pay less per user from {teamUsers} users.
            WhatsApp&apos;s own message charges are billed by Meta to your account,
            and never marked up here.
          </p>
        </div>

        <div className="mt-12 grid items-stretch gap-5 lg:grid-cols-3">
          {terms.map((term) => (
            <article
              key={term.name}
              /* The most popular term is the palette's one black card: the
                 scope hands it light ink, a lifted surface and the lighter
                 green, so every class below stays as it is. */
              data-theme={term.isPopular ? "ink" : undefined}
              className={cn(
                "flex h-full flex-col rounded-2xl border bg-card p-6 sm:p-7",
                term.isPopular ? "border-brand" : "border-border",
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <h3 className="title-1">{term.name}</h3>
                {term.discountPercent > 0 ? (
                  <span className="caption-3 rounded-full bg-brand-soft px-2 py-1 text-brand">
                    Save {term.discountPercent}%
                  </span>
                ) : null}
              </div>

              <p className="heading-3 mt-6 tabular-nums">
                {rupees(term.price)}
                <span className="body-6 text-muted-foreground">
                  {" "}
                  / user / month
                </span>
              </p>
              <p className="caption-5 mt-1 text-muted-foreground">
                {teamUsers} users for {term.name}:{" "}
                {rupees(term.price * teamUsers * term.months)} + GST
              </p>
              <p className="caption-5 mt-1 text-muted-foreground">
                Only 1 user: {rupees(term.singlePrice)} / month,{" "}
                {rupees(term.singlePrice * term.months)} + GST for {term.name}
              </p>
              <p className="caption-5 mt-1 text-muted-foreground">
                {term.freeSetup
                  ? "One time setup: free"
                  : `One time setup: ₹${setup.fee} + GST`}
              </p>

              <CtaLink
                className="mt-6 w-full"
                href="/contact"
                variant={term.isPopular ? "brand" : "outline"}
              >
                Choose {term.name}
              </CtaLink>

              <ul className="mt-7 flex flex-col gap-2.5 border-t border-border pt-6">
                {planFeatures.map((feature) => (
                  <li key={feature} className="flex gap-2">
                    <CheckCircle
                      className="mt-0.5 size-4 shrink-0 text-brand"
                      weight="fill"
                      aria-hidden="true"
                    />
                    <span className="body-5">{feature}</span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>

        <div className="mt-10 rounded-2xl border border-border bg-secondary p-5 sm:p-6">
          <h3 className="title-2">
            WhatsApp message charges are Meta&apos;s, not ours
          </h3>
          <p className="body-5 mt-2 text-muted-foreground">
            Meta bills every template — marketing, utility and authentication —
            and since 1 October 2026 every service reply, to the WhatsApp
            Business account that sends it. The card for those charges is
            registered in your own Meta account, and Meta invoices you directly.
            These rates are Meta&apos;s: this platform does not resell them, add
            a margin, or hold your card. The first 1,000 service messages per
            number per month are free, and inbound messages are always free.
          </p>
        </div>

        <div className="mt-8">
          <p className="caption-2 text-center text-muted-foreground">
            Prices are in INR and exclude 18% GST. Each term is paid in advance.
            The setup fee is billed once, and is free when you pay for 1 year.
          </p>
          <p className="caption-2 mt-2 text-center text-muted-foreground">
            You are not limited to one WhatsApp number: a workspace can connect
            several numbers, each with its own inbox. Connections are capped per
            workspace for safety; talk to us if you need a higher allowance.
          </p>
        </div>
      </div>
    </section>
  );
}
