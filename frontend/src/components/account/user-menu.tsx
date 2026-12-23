"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { ChevronDown, CircleUserRound, LogOut } from "lucide-react";
import { motion } from "motion/react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { signOut } from "@/features/auth/actions";
import { invalidateWorkspaceRole } from "@/lib/api/workspace";
import { clearCrmToken } from "@/lib/auth/crm-staff";
import type { SessionUser } from "@/lib/auth/types";
import { cn } from "@/lib/utils";

const AVATAR_THEMES = [
  {
    key: "blue",
    label: "Blue",
    bg: "bg-linear-to-br from-[#4a7cde] to-[#3662c2] text-white",
    dot: "#3b69c7",
  },
  {
    key: "orange",
    label: "Light Orange",
    bg: "bg-linear-to-br from-[#fed7aa] via-[#fdba74] to-[#fb923c] text-slate-950",
    dot: "#fb923c",
  },
  {
    key: "slate",
    label: "Slate",
    bg: "bg-linear-to-br from-slate-700 to-slate-900 text-white",
    dot: "#334155",
  },
  {
    key: "emerald",
    label: "Emerald",
    bg: "bg-linear-to-br from-emerald-400 to-emerald-600 text-white",
    dot: "#10b981",
  },
] as const;

type AvatarThemeKey = (typeof AVATAR_THEMES)[number]["key"];
const AVATAR_THEME_KEY = "aotms.avatar.theme.v1";

/**
 * Two-letter fallback for accounts with no avatar (email/password sign-ups
 * never have one). Splits on the usual separators so "ops@aotms.com" gives
 * "OA" rather than "OP".
 */
function initialsOf(user: SessionUser): string {
  const source = user.name?.trim() || user.email;
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

/**
 * Interactive tactile Avatar & Account Menu for the top navbar.
 * Features a molded pill trigger with spring hover/tap physics, live online
 * indicator, rotating chevron, and a quick avatar color accent picker.
 */
export function UserMenu({
  user,
  tone = "sheet",
  popoverTheme,
}: {
  user: SessionUser;
  tone?: "sheet" | "plain";
  popoverTheme?: "day" | "band" | "ink" | "sheet";
}) {
  const label = user.name ?? user.email;
  const [open, setOpen] = React.useState(false);
  const [avatarTheme, setAvatarTheme] = React.useState<AvatarThemeKey>("blue");

  React.useEffect(() => {
    try {
      const saved = window.localStorage.getItem(
        AVATAR_THEME_KEY,
      ) as AvatarThemeKey | null;
      if (saved && AVATAR_THEMES.some((t) => t.key === saved)) {
        setAvatarTheme(saved);
      }
    } catch {
      // Ignore storage failures
    }
  }, []);

  const pickTheme = (next: AvatarThemeKey) => {
    setAvatarTheme(next);
    try {
      window.localStorage.setItem(AVATAR_THEME_KEY, next);
    } catch {
      // Ignore storage failures
    }
  };

  const activeTheme =
    AVATAR_THEMES.find((t) => t.key === avatarTheme) ?? AVATAR_THEMES[0];

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <motion.button
          type="button"
          whileHover={{ y: -1, scale: 1.03 }}
          whileTap={{ scale: 0.94 }}
          transition={{ type: "spring", stiffness: 460, damping: 28 }}
          aria-label={`Account menu for ${label}`}
          className={cn(
            "group relative inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full p-1 pr-2.5 outline-none focus-visible:ring-2 focus-visible:ring-[#3b69c7]/50 focus-visible:ring-offset-2",
            tone === "sheet"
              ? "bg-white/15 text-card ring-1 ring-white/30 backdrop-blur-md hover:bg-white/25"
              : "dash-glass-btn text-slate-700",
          )}
        >
          <span className="relative inline-flex size-8 shrink-0 items-center justify-center rounded-full">
            {user.avatarUrl ? (
              <Image
                src={user.avatarUrl}
                alt=""
                width={32}
                height={32}
                unoptimized
                className="size-8 rounded-full object-cover ring-1 ring-white/80"
              />
            ) : (
              <span
                className={cn(
                  "grid size-8 place-items-center rounded-full text-[12px] font-bold shadow-xs transition-colors duration-200",
                  tone === "sheet"
                    ? "bg-foreground text-card"
                    : activeTheme.bg,
                )}
              >
                {initialsOf(user)}
              </span>
            )}
            <span
              aria-hidden="true"
              className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full bg-emerald-500 ring-2 ring-white"
            />
          </span>

          <ChevronDown
            aria-hidden="true"
            className={cn(
              "size-3.5 text-slate-400 transition-transform duration-200 group-hover:text-slate-700",
              open && "rotate-180 text-[#3b69c7]",
            )}
          />
        </motion.button>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="end"
        className="w-60 rounded-2xl border-slate-200/85 bg-white/95 p-1.5 shadow-xl backdrop-blur-xl"
        data-theme={popoverTheme}
      >
        <DropdownMenuLabel className="px-2.5 py-2">
          <span className="block truncate text-sm font-semibold text-foreground">
            {user.name ?? "Signed in"}
          </span>
          <span className="mt-0.5 block truncate text-xs font-normal text-muted-foreground">
            {user.email}
          </span>
        </DropdownMenuLabel>

        {!user.avatarUrl && tone === "plain" ? (
          <>
            <DropdownMenuSeparator />
            <div className="px-2.5 py-2">
              <p className="mb-1.5 text-[10.5px] font-semibold tracking-wider text-slate-400 uppercase">
                Avatar Color
              </p>
              <div className="flex items-center gap-2">
                {AVATAR_THEMES.map((item) => {
                  const selected = item.key === avatarTheme;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      title={item.label}
                      aria-label={`Set avatar color to ${item.label}`}
                      aria-pressed={selected}
                      onClick={() => pickTheme(item.key)}
                      className={cn(
                        "size-6 rounded-full transition-transform hover:scale-110 active:scale-95",
                        selected && "ring-2 ring-slate-900 ring-offset-2",
                      )}
                      style={{ backgroundColor: item.dot }}
                    />
                  );
                })}
              </div>
            </div>
          </>
        ) : null}

        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="rounded-xl">
          <Link href="/workspace/profile">
            <CircleUserRound />
            Profile
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <form action={signOut}>
          <DropdownMenuItem asChild className="rounded-xl">
            <button
              className="w-full"
              onClick={() => {
                invalidateWorkspaceRole();
                clearCrmToken();
              }}
              type="submit"
            >
              <LogOut />
              Sign out
            </button>
          </DropdownMenuItem>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
