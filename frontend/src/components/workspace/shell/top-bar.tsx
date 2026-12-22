"use client";

import { Menu, Search } from "lucide-react";

import { UserMenu } from "@/components/account/user-menu";
import type { SessionUser } from "@/lib/auth/types";
import { cn } from "@/lib/utils";
import { NotificationsMenu } from "./notifications-menu";

/**
 * Workspace header: mobile nav trigger, search (which opens the shared command
 * palette), notifications and the account avatar. Uses a clean white-transparent
 * frosted glass style so it blends seamlessly with the white curved sidebar rail
 * and Overview dashboard.
 */
export function WorkspaceTopBar({
  user,
  tone = "white-glass",
  onOpenNav,
  onOpenSearch,
}: {
  user: SessionUser | null;
  tone?: "light" | "white-glass";
  onOpenNav: () => void;
  onOpenSearch: () => void;
}) {
  return (
    <header
      className={cn(
        "sticky top-0 z-30 flex h-15 shrink-0 items-center gap-2 border-b px-3 backdrop-blur-xl backdrop-saturate-150 sm:px-4 lg:px-6",
        tone === "white-glass"
          ? "border-slate-200/70 bg-white/75 text-slate-900"
          : "border-white/55 bg-background/55",
      )}
    >
      <button
        type="button"
        onClick={onOpenNav}
        aria-label="Open navigation"
        className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100/80 hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-ring/40 motion-reduce:transition-none lg:hidden"
      >
        <Menu className="size-5" aria-hidden="true" />
      </button>

      <button
        type="button"
        onClick={onOpenSearch}
        aria-label="Search workspace"
        className="group flex h-10 min-w-0 flex-1 items-center gap-2 rounded-full border border-slate-200/80 bg-white/65 px-3.5 text-[14px] text-slate-500 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-md transition-[background-color,border-color,color,box-shadow] duration-200 ease-out hover:border-blue-300/70 hover:bg-white/95 hover:text-slate-900 hover:shadow-sm focus-visible:ring-2 focus-visible:ring-ring/40 motion-reduce:transition-none sm:max-w-sm"
      >
        <Search className="size-[17px] shrink-0" aria-hidden="true" />
        <span className="truncate">Search workspace...</span>
        <kbd className="ml-auto hidden rounded-md border border-slate-200 bg-slate-50/90 px-1.5 py-0.5 font-sans text-[10px] font-medium text-slate-500 sm:inline-block">
          ⌘K
        </kbd>
      </button>

      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        <NotificationsMenu />
        <span
          className="mx-1 hidden h-6 w-px bg-slate-200/80 sm:block"
          aria-hidden="true"
        />
        {user ? <UserMenu user={user} tone="plain" /> : null}
      </div>
    </header>
  );
}
