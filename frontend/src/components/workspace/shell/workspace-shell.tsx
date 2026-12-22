"use client";

import { Suspense, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Crown,
  Disc,
  FolderPlus,
  MoreHorizontal,
  Plus,
  Search,
  Sparkles,
} from "lucide-react";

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
import {
  isNavItemActive,
  moduleForPath,
  workspaceNavItems,
} from "@/config/workspace-nav";
import { useWhatsAppStatus } from "@/hooks/use-whatsapp-status";
import type { SessionUser } from "@/lib/auth/types";
import { cn } from "@/lib/utils";
import { CommandPalette } from "./command-palette";
import { EmbedBridge } from "./embed-bridge";
import { SidebarNav } from "./sidebar-nav";
import { WorkspaceTopBar } from "./top-bar";

/**
 * Signed-in chrome: Aurora dark-glass sidebar with a connected white action
 * rail from `lg` up, top bar with search / notifications / avatar, and the
 * same sidebar sliding over as a sheet on mobile.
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
  const [collapsed, setCollapsed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const pathname = usePathname();
  const { modules, crmLinked, failed } = useAccess();

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.key ?? "").toLowerCase() !== "k") return;
      if (!event.metaKey && !event.ctrlKey) return;
      event.preventDefault();
      setPaletteOpen((open) => !open);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const settled = modules !== null || failed;
  const routeModule = moduleForPath(pathname);
  const hidden =
    routeModule !== null && modules !== null && !modules.includes(routeModule);

  const activeNavItem = workspaceNavItems.find((item) =>
    isNavItemActive(item.href, pathname),
  );
  const activeLabel = activeNavItem?.title ?? "Workspace";
  const isOverview = pathname === "/workspace";

  return (
    <div
      data-embed-root
      className={cn(
        "relative isolate min-h-dvh bg-white transition-[grid-template-columns] duration-300 ease-out",
        collapsed
          ? "lg:grid lg:grid-cols-[4.75rem_minmax(0,1fr)]"
          : "lg:grid lg:grid-cols-[19.5rem_minmax(0,1fr)]",
      )}
    >
      {/* Subtle bright ambient wash behind the white-transparent canvas */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      >
        <div className="absolute -top-40 right-1/4 size-[36rem] rounded-full bg-sky-100/60 blur-3xl" />
        <div className="absolute -bottom-48 right-10 size-[32rem] rounded-full bg-indigo-50/70 blur-3xl" />
      </div>

      <Suspense fallback={null}>
        <EmbedBridge />
      </Suspense>

      {/* Desktop Aurora Sidebar — flush edge-to-edge on left, top, bottom; white curved rail fuses into main white canvas */}
      <aside
        data-embed-chrome
        className="hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:p-0"
      >
        <AuroraSidebarSurface
          user={user}
          modules={modules}
          crmLinked={crmLinked}
          activeLabel={activeLabel}
          collapsed={collapsed}
          flush
          onToggleCollapse={() => setCollapsed((c) => !c)}
          onOpenSearch={() => setPaletteOpen(true)}
        />
      </aside>

      <div className="flex min-w-0 flex-col bg-white/80 backdrop-blur-xl">
        <div data-embed-chrome>
          <WorkspaceTopBar
            user={user}
            tone="white-glass"
            onOpenNav={() => setNavOpen(true)}
            onOpenSearch={() => setPaletteOpen(true)}
          />
        </div>
        <main
          className={cn(
            "w-full flex-1 text-[15px]",
            isOverview
              ? "p-3 sm:p-4 lg:p-5"
              : "mx-auto max-w-[104rem] px-4 py-6 sm:px-6 lg:px-8 lg:py-8",
          )}
        >
          {!settled ? (
            <PageSkeleton />
          ) : hidden && routeModule !== null ? (
            <ModuleUnavailable module={routeModule} />
          ) : (
            children
          )}
        </main>
      </div>

      {/* Mobile Slide-Over Sheet */}
      <Sheet open={navOpen} onOpenChange={setNavOpen}>
        <SheetContent
          side="left"
          className="w-[20.5rem] gap-0 border-r-0 bg-transparent p-2 shadow-none"
        >
          <SheetTitle className="sr-only">Workspace navigation</SheetTitle>
          <SheetDescription className="sr-only">
            Jump to any workspace module.
          </SheetDescription>
          <AuroraSidebarSurface
            user={user}
            modules={modules}
            crmLinked={crmLinked}
            activeLabel={activeLabel}
            collapsed={false}
            onOpenSearch={() => {
              setNavOpen(false);
              setPaletteOpen(true);
            }}
            onNavigate={() => setNavOpen(false)}
          />
        </SheetContent>
      </Sheet>

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}

/**
 * Full Aurora sidebar surface:
 * - Outer deep-blue-to-obsidian frosted glass frame
 * - Left column: brand header, search pill, pill navigation with connected active notch, Go Pro card, user row
 * - Right column: pure white rounded vertical rail with quick action buttons & rotated active section label
 */
function AuroraSidebarSurface({
  user,
  modules,
  crmLinked,
  activeLabel,
  collapsed,
  flush = false,
  onToggleCollapse,
  onOpenSearch,
  onNavigate,
}: {
  user: SessionUser | null;
  modules: readonly import("@/config/modules").ModuleKey[] | null;
  crmLinked: boolean;
  activeLabel: string;
  collapsed: boolean;
  flush?: boolean;
  onToggleCollapse?: () => void;
  onOpenSearch: () => void;
  onNavigate?: () => void;
}) {
  const brandTitle = site.name || "AOTMS";

  if (collapsed) {
    return (
      <div
        className={cn(
          "aurora-sidebar-shell flex h-full w-full flex-col items-center overflow-hidden border-r border-white/12 py-3 text-white",
          flush ? "rounded-none" : "rounded-[1.85rem] border",
        )}
      >
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label="Expand sidebar"
          title="Expand sidebar"
          className="mb-3 grid size-10 shrink-0 place-items-center rounded-full bg-white/15 text-white ring-1 ring-white/25 transition hover:bg-white/25"
        >
          <ChevronRight className="size-4" />
        </button>

        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="Search workspace"
          title="Search workspace (⌘K)"
          className="aurora-search-pill mb-3 grid size-10 shrink-0 place-items-center rounded-full text-white/80 transition hover:text-white"
        >
          <Search className="size-4" />
        </button>

        <div className="aurora-scrollbar min-h-0 flex-1 overflow-y-auto px-1">
          <SidebarNav
            crmLinked={crmLinked}
            modules={modules}
            collapsed
            onNavigate={onNavigate}
          />
        </div>

        <Link
          href="/workspace/profile"
          title={user?.name || user?.email || "Profile"}
          className="mt-2 shrink-0"
        >
          <UserAvatarBadge user={user} />
        </Link>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "aurora-sidebar-shell flex h-full w-full overflow-hidden text-white",
        flush
          ? "rounded-none py-0 pl-2 pr-0"
          : "rounded-[2rem] border border-white/15 p-2",
      )}
    >
      {/* Left dark-glass navigation column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Header: Brand + Collapse toggle */}
        <div className="flex shrink-0 items-center gap-2.5 px-2.5 pt-2 pb-3">
          <Link
            href="/workspace"
            onClick={onNavigate}
            className="grid size-10 shrink-0 place-items-center rounded-full bg-linear-to-b from-white/30 to-white/10 text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.55),0_6px_14px_-6px_rgba(0,0,0,0.4)] ring-1 ring-white/25 transition-transform hover:scale-105"
            aria-label={`${brandTitle} workspace`}
          >
            <Sparkles className="size-4.5 text-white" aria-hidden="true" />
          </Link>

          <div className="min-w-0 flex-1">
            <p className="truncate text-[14.5px] font-semibold tracking-tight text-white">
              {brandTitle}
            </p>
            <p className="truncate text-[11.5px] text-white/60">
              WhatsApp workspace
            </p>
          </div>

          {onToggleCollapse ? (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="grid size-7 shrink-0 place-items-center rounded-full bg-white/12 text-white/80 ring-1 ring-white/18 transition hover:bg-white/22 hover:text-white"
            >
              <ChevronLeft className="size-3.5" />
            </button>
          ) : null}
        </div>

        {/* Frosted Search Pill */}
        <div className="shrink-0 px-2.5 pb-2">
          <button
            type="button"
            onClick={onOpenSearch}
            className="aurora-search-pill flex h-10 w-full items-center gap-2.5 rounded-full px-3.5 text-[13px] text-white/65 transition hover:bg-white/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/60"
          >
            <Search className="size-4 shrink-0 text-white/70" aria-hidden="true" />
            <span className="flex-1 truncate text-left">Search...</span>
            <kbd className="rounded-md bg-white/12 px-1.5 py-0.5 font-sans text-[10px] font-medium text-white/75 ring-1 ring-white/15">
              ⌘K
            </kbd>
          </button>
        </div>

        {/* Scrollable Navigation (pr-0 so active white pill fuses into the right rail) */}
        <div className="aurora-scrollbar min-h-0 flex-1 overflow-y-auto">
          <SidebarNav
            crmLinked={crmLinked}
            modules={modules}
            onNavigate={onNavigate}
          />
        </div>

        {/* Bottom Go Pro Card + User Profile Row */}
        <div className="shrink-0 space-y-2.5 px-2.5 pt-2 pb-1.5">
          <div className="aurora-pro-card flex items-center gap-2.5 rounded-full p-1.5 pr-2">
            <span
              aria-hidden="true"
              className="grid size-8 shrink-0 place-items-center rounded-full bg-amber-400/12 text-amber-300 ring-1 ring-amber-300/35"
            >
              <Crown className="size-4" />
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-[12px] font-semibold text-white">
                Go Pro
              </p>
              <p className="truncate text-[10.5px] text-white/50">
                Manage plan
              </p>
            </div>
            <Link
              href="/workspace/billing"
              onClick={onNavigate}
              className="shrink-0 rounded-full bg-linear-to-r from-[#f8de84] via-[#f2c459] to-[#e6ab3c] px-3 py-1.5 text-[11.5px] font-semibold text-slate-950 shadow-[0_6px_14px_-6px_rgba(245,197,85,0.75)] transition hover:brightness-105"
            >
              Upgrade
            </Link>
          </div>

          <div className="flex items-center gap-2.5 px-1 pt-0.5">
            <UserAvatarBadge user={user} />
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-[12.5px] font-semibold text-white">
                {user?.name || "Workspace User"}
              </p>
              <p className="truncate text-[11px] text-white/50">
                {user?.email || "Signed in"}
              </p>
            </div>
            <Link
              href="/workspace/profile"
              onClick={onNavigate}
              aria-label="Business profile"
              title="Business profile"
              className="grid size-7 shrink-0 place-items-center rounded-full text-white/50 transition hover:bg-white/10 hover:text-white"
            >
              <MoreHorizontal className="size-4" />
            </Link>
          </div>
        </div>
      </div>

      {/* Connected White Vertical Rail (Spine) */}
      <WhiteActionRail
        activeLabel={activeLabel}
        flush={flush}
        onOpenSearch={onOpenSearch}
        onNavigate={onNavigate}
      />
    </div>
  );
}

function WhiteActionRail({
  activeLabel,
  flush = false,
  onOpenSearch,
  onNavigate,
}: {
  activeLabel: string;
  flush?: boolean;
  onOpenSearch: () => void;
  onNavigate?: () => void;
}) {
  const whatsapp = useWhatsAppStatus();

  return (
    <div
      className={cn(
        "flex w-[50px] shrink-0 flex-col items-center justify-between bg-white py-3",
        flush
          ? "rounded-l-[1.75rem] rounded-r-none border-r border-slate-200/75"
          : "rounded-[1.45rem] shadow-[inset_1px_0_0_rgba(255,255,255,0.9)]",
      )}
    >
      {/* Top quick-action icon buttons */}
      <div className="flex flex-col items-center gap-2.5">
        <Link
          href="/workspace/campaigns"
          onClick={onNavigate}
          title="Campaigns"
          aria-label="Open campaigns"
          className="grid size-9 place-items-center rounded-[13px] bg-linear-to-b from-[#2f6fed] to-[#1a50c8] text-white shadow-[0_8px_18px_-6px_rgba(37,99,235,0.7)] transition hover:brightness-110"
        >
          <FolderPlus className="size-4" aria-hidden="true" />
        </Link>

        <button
          type="button"
          onClick={onOpenSearch}
          title="Quick jump (⌘K)"
          aria-label="Quick jump"
          className="grid size-9 place-items-center rounded-full bg-slate-100 text-slate-600 transition hover:bg-slate-200/80 hover:text-slate-900"
        >
          <Plus className="size-4" aria-hidden="true" />
        </button>

        <Link
          href="/workspace/whatsapp"
          onClick={onNavigate}
          title="WhatsApp connection"
          aria-label="WhatsApp connection"
          className="relative grid size-9 place-items-center rounded-full bg-slate-100 text-slate-600 transition hover:bg-slate-200/80 hover:text-slate-900"
        >
          <Disc className="size-4" aria-hidden="true" />
          {whatsapp.state !== "none" ? (
            <span
              aria-hidden="true"
              className={cn(
                "absolute right-1.5 top-1.5 size-2 rounded-full ring-2 ring-white",
                whatsapp.state === "live"
                  ? "bg-emerald-500"
                  : whatsapp.state === "pending"
                    ? "bg-amber-400"
                    : "bg-red-500",
              )}
            />
          ) : null}
        </Link>

        <Link
          href="/"
          onClick={onNavigate}
          title="Back to website"
          aria-label="Back to website"
          className="grid size-9 place-items-center rounded-full bg-slate-100 text-slate-600 transition hover:bg-slate-200/80 hover:text-slate-900"
        >
          <ArrowUpRight className="size-4" aria-hidden="true" />
        </Link>
      </div>

      {/* Bottom vertical rotated active section label */}
      <div className="pb-2.5 pt-4">
        <span
          className="block select-none text-[9.5px] font-semibold tracking-[0.22em] text-slate-400 uppercase"
          style={{
            writingMode: "vertical-rl",
            transform: "rotate(180deg)",
          }}
        >
          {activeLabel}
        </span>
      </div>
    </div>
  );
}

function UserAvatarBadge({ user }: { user: SessionUser | null }) {
  const source = user?.name || user?.email || "U";
  const initials = source
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <span className="relative inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-[#f6cba0] to-[#d99364] text-[11px] font-bold text-slate-900 ring-1 ring-white/25">
      {initials || "U"}
      <span
        aria-hidden="true"
        className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full bg-emerald-400 ring-2 ring-[#0b0e16]"
      />
    </span>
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
