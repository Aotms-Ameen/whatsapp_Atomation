"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight } from "lucide-react";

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
 * Grouped workspace navigation. Groups collapse, the group holding the current
 * route is always open, and the active item is marked with `aria-current`.
 *
 * The items are the modules the owner switched on for the caller's role — not
 * the static route list — so a screen the API would refuse is never offered.
 * While the answer is in flight (`modules === null`) the sidebar shows a few
 * placeholder rows instead of guessing, which would flash every item first.
 *
 * Open state is controlled with per-group overrides rather than `defaultOpen`,
 * because the sidebar does not remount between routes: without this, jumping to
 * a page inside a collapsed group (from the command palette, for example) would
 * leave the active link hidden.
 */
export function SidebarNav({
  modules,
  crmLinked = false,
  onNavigate,
}: {
  modules: readonly ModuleKey[] | null;
  /** AOTMS's own workspace: adds the "AOTMS CRM" group. */
  crmLinked?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const whatsapp = useWhatsAppStatus();

  if (modules === null) return <NavSkeleton />;

  const groups = navForModules(modules, crmLinked);

  if (groups.length === 0) {
    return (
      <p className="px-3 py-6 text-[13px] text-muted-foreground">
        The owner has not enabled any modules for your role yet.
      </p>
    );
  }

  return (
    <nav aria-label="Workspace" className="px-3 pb-4">
      {groups.map((group) => {
        const groupActive = group.items.some((item) =>
          isNavItemActive(item.href, pathname),
        );
        const open =
          groupActive || (overrides[group.label] ?? group.defaultOpen);

        return (
          <Collapsible
            key={group.label}
            open={open}
            onOpenChange={(value) =>
              setOverrides((current) => ({ ...current, [group.label]: value }))
            }
            className="py-1"
          >
            <CollapsibleTrigger
              className={cn(
                "group/nav flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-[11px] font-semibold tracking-[0.14em] text-muted-foreground/85 uppercase",
                "transition-[background-color,background-image,color,box-shadow] duration-200 ease-out hover:nav-hover hover:text-foreground motion-reduce:transition-none",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
              )}
            >
              <group.icon
                className="size-3.5 shrink-0 opacity-70 transition-opacity duration-200 ease-out group-hover/nav:opacity-100 motion-reduce:transition-none"
                aria-hidden="true"
              />
              <span className="truncate">{group.label}</span>
              <ChevronRight
                className="ml-auto size-4 shrink-0 transition-transform duration-300 ease-out group-data-[state=open]/nav:rotate-90 motion-reduce:transition-none"
                aria-hidden="true"
              />
            </CollapsibleTrigger>

            <CollapsibleContent>
              <ul className="mt-1 space-y-1">
                {group.items.map((item) => {
                  const isActive = isNavItemActive(item.href, pathname);
                  const dot = dotFor(item, whatsapp);

                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={onNavigate}
                        aria-current={isActive ? "page" : undefined}
                        className={cn(
                          "group/item flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-[14.5px] leading-tight transition-[background-color,background-image,color,box-shadow,translate,scale] duration-200 ease-out motion-reduce:transition-none",
                          isActive
                            ? "nav-active font-medium text-brand"
                            : "text-muted-foreground hover:nav-hover hover:text-foreground motion-safe:hover:-translate-y-px motion-safe:active:translate-y-0 motion-safe:active:scale-[0.985]",
                        )}
                      >
                        <span
                          className={cn(
                            "grid size-8 shrink-0 place-items-center rounded-lg transition-colors duration-200 ease-out motion-reduce:transition-none",
                            isActive
                              ? "bg-brand-soft text-brand"
                              : "text-muted-foreground/80 group-hover/item:bg-white/80 group-hover/item:text-foreground group-hover/item:shadow-[inset_0_1px_0_#fff]",
                          )}
                          aria-hidden="true"
                        >
                          <item.icon className="size-[18px]" />
                        </span>
                        <span className="min-w-0 flex-1 truncate">{item.title}</span>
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
            </CollapsibleContent>
          </Collapsible>
        );
      })}
    </nav>
  );
}

/** Placeholder rows for the one request the sidebar waits on. */
function NavSkeleton() {
  return (
    <div aria-hidden="true" className="space-y-2 px-3 py-4">
      {[0, 1, 2, 3, 4].map((row) => (
        <div
          key={row}
          className="h-10 animate-pulse rounded-xl bg-white/50"
        />
      ))}
    </div>
  );
}
