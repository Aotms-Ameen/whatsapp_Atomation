"use client";

import { Menu, Search } from "lucide-react";

import { UserMenu } from "@/components/account/user-menu";
import type { SessionUser } from "@/lib/auth/types";
import { NotificationsMenu } from "./notifications-menu";

/**
 * Workspace header: mobile nav trigger, search (which opens the shared command
 * palette), notifications and the account avatar.
 */
export function WorkspaceTopBar({
  user,
  onOpenNav,
  onOpenSearch,
}: {
  user: SessionUser | null;
  onOpenNav: () => void;
  onOpenSearch: () => void;
}) {
  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-2 border-b border-white/55 bg-background/55 px-3 backdrop-blur-xl backdrop-saturate-150 sm:px-4 lg:px-6">
      <button
        type="button"
        onClick={onOpenNav}
        aria-label="Open navigation"
        className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-white/70 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40 motion-reduce:transition-none lg:hidden"
      >
        <Menu className="size-5" aria-hidden="true" />
      </button>

      <button
        type="button"
        onClick={onOpenSearch}
        aria-label="Search workspace"
        className="group flex h-10 min-w-0 flex-1 items-center gap-2 rounded-xl border border-white/70 bg-white/55 px-3 text-[15px] text-muted-foreground shadow-sm transition-[background-color,border-color,color,box-shadow] duration-200 ease-out hover:border-brand/25 hover:bg-white/85 hover:text-foreground hover:shadow-[0_10px_22px_-16px_var(--brand)] focus-visible:ring-2 focus-visible:ring-ring/40 motion-reduce:transition-none sm:max-w-sm"
      >
        <Search className="size-[18px] shrink-0" aria-hidden="true" />
        <span className="truncate">Search workspace</span>
      </button>

      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        <NotificationsMenu />
        <span className="mx-1 hidden h-6 w-px bg-border sm:block" aria-hidden="true" />
        {user ? <UserMenu user={user} tone="plain" /> : null}
      </div>
    </header>
  );
}
