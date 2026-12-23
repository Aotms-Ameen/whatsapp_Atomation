import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";

import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/workspace/page-header";
import { getNavItem } from "@/config/workspace-nav";
import { TemplateBuilder } from "@/features/templates/components/template-builder";

const nav = getNavItem("/workspace/templates");

export const metadata: Metadata = { title: "New template" };

type Search = { accountId?: string | string[] };

/**
 * The accountId (when the list links here with one) names the number whose
 * WABA receives the draft. Reading searchParams is a promise, so the form is
 * wrapped in Suspense like the inbox's linked thread.
 */
export default function NewTemplatePage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  return (
    <div className="space-y-6">
      <PageHeader
        actions={
          <Button asChild variant="outline">
            <Link href="/workspace/templates">
              <ArrowLeft />
              All templates
            </Link>
          </Button>
        }
        description="Write the message, see it the way a customer will, then send it to Meta. Nothing reaches a customer until Meta approves the template."
        eyebrow={nav.group}
        title="New template"
      />

      <Suspense fallback={<BuilderFallback />}>
        <ScopedBuilder searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function ScopedBuilder({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const { accountId } = await searchParams;
  const initialAccountId = Array.isArray(accountId) ? accountId[0] : accountId;

  return <TemplateBuilder accountId={initialAccountId} />;
}

function BuilderFallback() {
  return (
    <div className="grid h-64 place-items-center rounded-xl border border-border bg-card" />
  );
}
