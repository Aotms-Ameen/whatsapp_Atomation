"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, Plus } from "lucide-react";

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { StatusDot, type StatusDotTone } from "@/components/ui/status-dot";
import type { ModuleKey } from "@/config/modules";
import {
  isNavItemActive,
  navForModules,
  type WorkspaceNavItem,
} from "@/config/workspace-nav";
import { useWhatsAppStatus } from "@/hooks/use-whatsapp-status";
import type { ConnectionStatus } from "@/lib/api/whatsapp-status";
import { cn } from "@/lib/utils";

/** Accent dots for secondary section items, echoing the reference's glowing markers. */
const PROJECT_DOT_TONES = [
  "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.75)]",
  "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]",
  "bg-pink-400 shadow-[0_0_8px_rgba(244,114,182,0.75)]",
  "bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.75)]",
  "bg-violet-400 shadow-[0_0_8px_rgba(167,139,250,0.75)]",
] as const;

/** The dot's colour and the words that say the same thing. */
function dotFor(
  item: WorkspaceNavItem,
  state: ConnectionStatus,
): { tone: StatusDotTone; label: string } | null {
  if (item.statusKey !== "whatsapp" || state.state === "none") return null;

  if (state.state === "live") {
    return { tone: "live", label: "WhatsApp connected and receiving events" };
  }

  if (state.state === "pending") {
    return {
      tone: "pending",
      label: "WhatsApp saved — waiting for Meta to confirm the webhook",
    };
  }

  return {
    tone: "error",
    label: `WhatsApp error: ${state.reason ?? "Meta rejected the stored credentials"}`,
  };
}

/**
 * Grouped workspace navigation styled as frosted dark-glass pills with a
 * connected white liquid-notch active state that merges into the right rail.
 */
export function SidebarNav({
  modules,
  crmLinked = false,
  collapsed = false,
  onNavigate,
}: {
  modules: readonly ModuleKey[] | null;
  /** AOTMS's own workspace: adds the "AOTMS CRM" group. */
  crmLinked?: boolean;
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const whatsapp = useWhatsAppStatus();

  if (modules === null) return <NavSkeleton collapsed={collapsed} />;

  const groups = navForModules(modules, crmLinked);

  if (groups.length === 0) {
    return (
      <p className="px-4 py-6 text-[13px] text-white/60">
        The owner has not enabled any modules for your role yet.
      </p>
    );
  }

  if (collapsed) {
    return (
      <nav aria-label="Workspace" className="flex flex-col items-center gap-2 py-2">
        {groups.flatMap((group) =>
          group.items.map((item) => {
            const isActive = isNavItemActive(item.href, pathname);
            const dot = dotFor(item, whatsapp);

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                title={item.title}
                aria-label={item.title}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "relative grid size-10 place-items-center rounded-full transition-all duration-200 ease-out motion-reduce:transition-none",
                  isActive
                    ? "bg-white text-slate-900 shadow-[0_8px_18px_-8px_rgba(255,255,255,0.65)]"
                    : "aurora-nav-pill text-white/80 hover:aurora-nav-pill-hover hover:text-white",
                )}
              >
                <item.icon className="size-[18px]" aria-hidden="true" />
                {dot ? (
                  <StatusDot
                    className="absolute right-1.5 top-1.5"
                    label={dot.label}
                    tone={dot.tone}
                  />
                ) : null}
              </Link>
            );
          }),
        )}
      </nav>
    );
  }

  return (
    <nav aria-label="Workspace" className="py-3 pl-2.5 pr-0">
      {groups.map((group, groupIndex) => {
        const groupActive = group.items.some((item) =>
          isNavItemActive(item.href, pathname),
        );
        const open =
          groupActive || (overrides[group.label] ?? group.defaultOpen);
        const isPrimaryGroup = groupIndex === 0;

        if (isPrimaryGroup) {
          return (
            <div key={group.label} className="mb-4">
              <ul className="space-y-2">
                {group.items.map((item) => {
                  const isActive = isNavItemActive(item.href, pathname);
                  const dot = dotFor(item, whatsapp);

                  return (
                    <li key={item.href} className="relative">
                      <Link
                        href={item.href}
                        onClick={onNavigate}
                        aria-current={isActive ? "page" : undefined}
                        className={cn(
                          "group/item flex h-11 items-center gap-3 pl-4 text-[14px] leading-tight transition-[background,color,box-shadow,margin] duration-200 ease-out motion-reduce:transition-none",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/60",
                          isActive
                            ? "aurora-nav-active mr-0 rounded-l-full rounded-r-none pr-5 font-semibold text-slate-900"
                            : "aurora-nav-pill mr-2.5 rounded-full pr-3.5 font-medium text-white/85 hover:aurora-nav-pill-hover hover:text-white",
                        )}
                      >
                        <item.icon
                          className={cn(
                            "size-[17px] shrink-0 transition-colors duration-200",
                            isActive
                              ? "text-slate-900"
                              : "text-white/75 group-hover/item:text-white",
                          )}
                          aria-hidden="true"
                        />
                        <span className="min-w-0 flex-1 truncate">
                          {item.title}
                        </span>
                        {dot ? (
                          <StatusDot
                            className="ml-auto"
                            label={dot.label}
                            tone={dot.tone}
                          />
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        }

        return (
          <Collapsible
            key={group.label}
            open={open}
            onOpenChange={(value) =>
              setOverrides((current) => ({ ...current, [group.label]: value }))
            }
            className="mb-3"
          >
            <div className="mb-1.5 mr-2.5 flex items-center justify-between px-2">
              <CollapsibleTrigger
                className={cn(
                  "group/nav flex flex-1 items-center gap-1.5 py-1 text-[10.5px] font-semibold tracking-[0.16em] text-white/45 uppercase transition-colors hover:text-white/80",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/50 rounded-md",
                )}
              >
                <span className="truncate">{group.label}</span>
                <ChevronDown
                  className="size-3.5 shrink-0 opacity-65 transition-transform duration-200 group-data-[state=closed]/nav:-rotate-90"
                  aria-hidden="true"
                />
              </CollapsibleTrigger>
              <span
                aria-hidden="true"
                className="grid size-5 place-items-center rounded-full bg-white/[0.06] text-white/55 ring-1 ring-white/10"
              >
                <Plus className="size-3" />
              </span>
            </div>

            <CollapsibleContent>
              <ul className="space-y-1.5">
                {group.items.map((item, itemIndex) => {
                  const isActive = isNavItemActive(item.href, pathname);
                  const dot = dotFor(item, whatsapp);
                  const accentDot =
                    PROJECT_DOT_TONES[
                      (groupIndex * 3 + itemIndex) % PROJECT_DOT_TONES.length
                    ];

                  return (
                    <li key={item.href} className="relative">
                      <Link
                        href={item.href}
                        onClick={onNavigate}
                        aria-current={isActive ? "page" : undefined}
                        className={cn(
                          "group/item flex h-10 items-center gap-2.5 pl-3.5 text-[13.5px] leading-tight transition-[background,color,box-shadow,margin] duration-200 ease-out motion-reduce:transition-none",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/60",
                          isActive
                            ? "aurora-nav-active mr-0 rounded-l-full rounded-r-none pr-5 font-semibold text-slate-900"
                            : "mr-2.5 rounded-2xl pr-3 font-medium text-white/75 hover:bg-white/[0.09] hover:text-white hover:ring-1 hover:ring-white/12",
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            "grid size-5 shrink-0 place-items-center rounded-md",
                            isActive
                              ? "text-slate-900"
                              : "bg-white/[0.06] ring-1 ring-white/10",
                          )}
                        >
                          {isActive ? (
                            <item.icon className="size-4" />
                          ) : (
                            <span
                              className={cn("size-2 rounded-full", accentDot)}
                            />
                          )}
                        </span>
                        <span className="min-w-0 flex-1 truncate">
                          {item.title}
                        </span>
                        {dot ? (
                          <StatusDot
                            className="ml-auto"
                            label={dot.label}
                            tone={dot.tone}
                          />
                        ) : (
                          <item.icon
                            className={cn(
                              "size-3.5 shrink-0 transition-opacity",
                              isActive
                                ? "hidden"
                                : "text-white/35 opacity-70 group-hover/item:opacity-100",
                            )}
                            aria-hidden="true"
                          />
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </CollapsibleContent>
          </Collapsible>
        );
      })}
    </nav>
  );
}

/** Placeholder rows for the one request the sidebar waits on. */
function NavSkeleton({ collapsed = false }: { collapsed?: boolean }) {
  if (collapsed) {
    return (
      <div aria-hidden="true" className="flex flex-col items-center gap-2.5 py-3">
        {[0, 1, 2, 3, 4].map((row) => (
          <div
            key={row}
            className="size-10 animate-pulse rounded-full bg-white/10"
          />
        ))}
      </div>
    );
  }

  return (
    <div aria-hidden="true" className="space-y-2.5 px-3 py-4">
      {[0, 1, 2, 3, 4].map((row) => (
        <div
          key={row}
          className="h-11 animate-pulse rounded-full bg-white/10"
        />
      ))}
    </div>
  );
}
