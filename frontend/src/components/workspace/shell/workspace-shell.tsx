"use client";

import { Suspense, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight } from "lucide-react";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  AccessProvider,
  ModuleUnavailable,
  useAccess,
} from "@/components/workspace/access-provider";
import { site } from "@/config/site";
import { moduleForPath } from "@/config/workspace-nav";
import type { SessionUser } from "@/lib/auth/types";
import { EmbedBridge } from "./embed-bridge";
import { SidebarNav } from "./sidebar-nav";
import { WorkspaceTopBar } from "./top-bar";

/**
 * Signed-in chrome: fixed sidebar from `lg` up, top bar with search /
 * notifications / avatar, and the sidebar sliding over as a sheet below that.
 *
 * The marketing navbar is deliberately not part of this shell — the workspace
 * owns its own navigation, and "Back to website" in the sidebar footer keeps
 * the public site reachable.
 *
 * The access provider sits inside the shell rather than in the layout because
 * everything below it — the nav, the palette and the page gate — reads the
 * same one answer.
 */
export function WorkspaceShell({
  user,
  children,
}: {
  user: SessionUser | null;
  children: ReactNode;
}) {
  return (
    <AccessProvider>
      <WorkspaceChrome user={user}>{children}</WorkspaceChrome>
    </AccessProvider>
  );
}

function WorkspaceChrome({
  user,
  children,
}: {
  user: SessionUser | null;
  children: ReactNode;
}) {
  const [navOpen, setNavOpen] = useState(false);
  const pathname = usePathname();
  const { modules, failed } = useAccess();

  // The nav waits for the answer; the page does too, so a module the owner
  // switched off is never mounted and never fires a request it would lose.
  const settled = modules !== null || failed;
  // Not named `module`: Next's linter reserves that identifier for its own
  // webpack hook and warns on any assignment to it.
  const routeModule = moduleForPath(pathname);
  const hidden =
    routeModule !== null && modules !== null && !modules.includes(routeModule);

  return (
<<<<<<< HEAD
    <div className="relative isolate min-h-dvh bg-background lg:grid lg:grid-cols-[18.5rem_minmax(0,1fr)]">
      {/* Ambient wash: gives the frosted sidebar and top bar something soft to
          blur. Fixed and non-interactive, behind the shell content and above
          the root's own background. */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      >
        <div className="absolute -left-40 -top-48 size-[38rem] rounded-full bg-brand/10 blur-3xl" />
        <div className="absolute -bottom-56 left-24 size-[34rem] rounded-full bg-white/80 blur-3xl" />
        <div className="absolute top-1/3 -right-32 size-[34rem] rounded-full bg-brand-soft/70 blur-3xl" />
      </div>

      {/* Flush edge-to-edge on the left and full viewport height: the glass
          sheet is the screen's own left edge rather than a floating card. */}
      <aside className="glass-panel hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:overflow-hidden lg:rounded-none lg:rounded-r-[1.75rem]">
=======
    <div
      data-embed-root
      className="min-h-dvh bg-background lg:grid lg:grid-cols-[17rem_minmax(0,1fr)]"
    >
      {/* Inside whatsapp.aotms.com the frame's parent owns the menu: the
          sidebar and top bar carry `data-embed-chrome` and are hidden there
          (see globals.css). */}
      <Suspense fallback={null}>
        <EmbedBridge />
      </Suspense>
      <aside
        data-embed-chrome
        className="hidden border-r border-border bg-background lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
>>>>>>> 2b2c25e8c603cca8ed7f82247bbd91cfbdc205b6
        <SidebarBrand />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <SidebarNav modules={modules} />
        </div>
        <SidebarFooter />
      </aside>

      <div className="flex min-w-0 flex-col">
        <div data-embed-chrome>
          <WorkspaceTopBar user={user} onOpenNav={() => setNavOpen(true)} />
        </div>
        {/* 104rem rather than 86rem: the data screens (inbox, contacts,
            campaigns, analytics) were capped well inside a wide monitor and
            lost a fifth of the window to margin. Prose pages keep their own
            `max-w` on the copy, so they centre instead of stretching. */}
        <main className="mx-auto w-full max-w-[104rem] flex-1 px-4 py-6 text-[15px] sm:px-6 lg:px-8 lg:py-8">
          {!settled ? (
            <PageSkeleton />
          ) : hidden && routeModule !== null ? (
            <ModuleUnavailable module={routeModule} />
          ) : (
            children
          )}
        </main>
      </div>

      <Sheet open={navOpen} onOpenChange={setNavOpen}>
        {/* The sheet keeps its scroll and close button; the surface is a glass
            panel inside it, so the slide-out matches the desktop sidebar. */}
        <SheetContent
          side="left"
          className="w-[18rem] gap-0 border-r-0 bg-transparent p-0 shadow-none"
        >
          <SheetTitle className="sr-only">Workspace navigation</SheetTitle>
          <SheetDescription className="sr-only">
            Jump to any workspace module.
          </SheetDescription>
          <div className="glass-panel flex h-full min-h-0 flex-col rounded-r-[1.75rem]">
            <SidebarBrand />
            <div className="min-h-0 flex-1 overflow-y-auto">
              <SidebarNav
                modules={modules}
                onNavigate={() => setNavOpen(false)}
              />
            </div>
            <SidebarFooter />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

/** Shown for the moment the access answer takes, so nothing flickers open. */
function PageSkeleton() {
  return (
    <div aria-hidden="true" className="space-y-4">
      <div className="h-9 w-52 animate-pulse rounded-lg bg-secondary" />
      <div className="h-56 animate-pulse rounded-xl border border-border bg-card" />
    </div>
  );
}

/** logo.png is a wide navy lockup, so it sits on a white plate with a hairline.
    The plate cannot be the ink colour any more: the app sheet is light, and the
    navy wordmark on teal would read at about 1.3:1. On the glass panel the
    plate stays mostly white so the wordmark keeps that contrast. */
function SidebarBrand() {
  return (
    <div className="flex h-16 shrink-0 items-center px-4">
      <Link
        href="/"
        aria-label={site.name ? `${site.name} — back to website` : "Back to website"}
        className="rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        <span className="inline-flex rounded-xl bg-white/80 px-2 py-1.5 shadow-sm ring-1 ring-white/70 backdrop-blur-sm transition-shadow duration-200 ease-out hover:shadow-[0_8px_20px_-12px_var(--brand)] motion-reduce:transition-none">
          <Image
            src={site.logo.src}
            alt={site.logo.alt}
            width={site.logo.width}
            height={site.logo.height}
            className="h-7 w-auto"
          />
        </span>
      </Link>
    </div>
  );
}

function SidebarFooter() {
  return (
    <div className="shrink-0 px-3 pb-3 pt-2">
      <div
        aria-hidden="true"
        className="mb-2 h-px bg-linear-to-r from-transparent via-border to-transparent"
      />
      <Link
        href="/"
        className="group flex items-center justify-between rounded-xl px-3 py-2.5 text-[13px] font-medium text-muted-foreground transition-[background-color,background-image,color,box-shadow] duration-200 ease-out hover:nav-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 motion-reduce:transition-none"
      >
        Back to website
        <ArrowUpRight
          className="size-4 transition-transform duration-200 ease-out motion-safe:group-hover:-translate-y-0.5 motion-safe:group-hover:translate-x-0.5 motion-reduce:transition-none"
          aria-hidden="true"
        />
      </Link>
    </div>
  );
}
