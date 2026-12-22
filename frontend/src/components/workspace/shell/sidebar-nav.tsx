"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, Plus } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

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

const GLASS_SPRING = {
  type: "spring" as const,
  stiffness: 420,
  damping: 34,
  mass: 0.72,
};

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
 * Grouped workspace navigation with zero default row background ("bg null")
 * and a Framer Motion shared-layout frosted blur-glass hover pill that glides
 * smoothly across modules, paired with the connected white active notch.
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
  const [hoveredHref, setHoveredHref] = useState<string | null>(null);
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
      <nav
        aria-label="Workspace"
        onMouseLeave={() => setHoveredHref(null)}
        className="flex flex-col items-center gap-1.5 py-2"
      >
        {groups.flatMap((group) =>
          group.items.map((item) => {
            const isActive = isNavItemActive(item.href, pathname);
            const isHovered = hoveredHref === item.href && !isActive;
            const dot = dotFor(item, whatsapp);

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                onMouseEnter={() => setHoveredHref(item.href)}
                onFocus={() => setHoveredHref(item.href)}
                title={item.title}
                aria-label={item.title}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "relative grid size-10 place-items-center rounded-full bg-transparent transition-colors duration-200",
                  isActive
                    ? "text-slate-900"
                    : "text-white/75 hover:text-white",
                )}
              >
                {isActive ? (
                  <motion.span
                    layoutId="sidebar-active-collapsed"
                    transition={GLASS_SPRING}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full bg-white shadow-[0_8px_18px_-8px_rgba(255,255,255,0.7)]"
                  />
                ) : null}

                <AnimatePresence>
                  {isHovered ? (
                    <motion.span
                      layoutId="sidebar-hover-glass-collapsed"
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.9 }}
                      transition={GLASS_SPRING}
                      aria-hidden="true"
                      className="aurora-nav-pill-hover absolute inset-0 rounded-full"
                    />
                  ) : null}
                </AnimatePresence>

                <motion.span
                  whileTap={{ scale: 0.9 }}
                  className="relative z-10 grid place-items-center"
                >
                  <item.icon className="size-[18px]" aria-hidden="true" />
                </motion.span>
                {dot ? (
                  <StatusDot
                    className="absolute right-1.5 top-1.5 z-20"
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

  const renderNavItem = (item: WorkspaceNavItem) => {
    const isActive = isNavItemActive(item.href, pathname);
    const isHovered = hoveredHref === item.href && !isActive;
    const dot = dotFor(item, whatsapp);

    return (
      <li key={item.href} className="relative">
        <Link
          href={item.href}
          onClick={onNavigate}
          onMouseEnter={() => setHoveredHref(item.href)}
          onFocus={() => setHoveredHref(item.href)}
          aria-current={isActive ? "page" : undefined}
          className={cn(
            "group/item relative flex h-11 items-center gap-3 pl-4 text-[14px] leading-tight outline-none focus-visible:ring-2 focus-visible:ring-sky-300/60",
            isActive
              ? "mr-0 rounded-l-full rounded-r-none pr-5 font-semibold text-slate-900"
              : "mr-2.5 rounded-full bg-transparent pr-3.5 font-medium text-white/80 transition-colors duration-200 hover:text-white",
          )}
        >
          {/* Active solid white connected notch pill with smooth spring */}
          {isActive ? (
            <motion.span
              layoutId="sidebar-active-notch"
              transition={GLASS_SPRING}
              aria-hidden="true"
              className="aurora-nav-active pointer-events-none absolute inset-0 z-0 rounded-l-full rounded-r-none"
            />
          ) : null}

          {/* Gliding Framer Motion blur-glass hover pill (bg null when idle) */}
          <AnimatePresence>
            {isHovered ? (
              <motion.span
                layoutId="sidebar-hover-glass"
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={GLASS_SPRING}
                aria-hidden="true"
                className="aurora-nav-pill-hover pointer-events-none absolute inset-0 z-0 rounded-full"
              />
            ) : null}
          </AnimatePresence>

          <motion.span
            whileHover={isActive ? undefined : { scale: 1.08 }}
            whileTap={{ scale: 0.94 }}
            transition={{ duration: 0.16 }}
            className="relative z-10 grid shrink-0 place-items-center"
            aria-hidden="true"
          >
            <item.icon
              className={cn(
                "size-[17px] transition-colors duration-200",
                isActive
                  ? "text-slate-900"
                  : "text-white/75 group-hover/item:text-white",
              )}
            />
          </motion.span>

          <span className="relative z-10 min-w-0 flex-1 truncate">
            {item.title}
          </span>

          {dot ? (
            <StatusDot
              className="relative z-10 ml-auto"
              label={dot.label}
              tone={dot.tone}
            />
          ) : null}
        </Link>
      </li>
    );
  };

  return (
    <nav
      aria-label="Workspace"
      onMouseLeave={() => setHoveredHref(null)}
      className="py-3 pl-2.5 pr-0"
    >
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
              <ul className="space-y-1.5">{group.items.map(renderNavItem)}</ul>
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
                  "group/nav flex flex-1 items-center gap-1.5 rounded-md py-1 text-[10.5px] font-semibold tracking-[0.16em] text-white/45 uppercase transition-colors hover:text-white/85",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/50",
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
              <ul className="space-y-1.5">{group.items.map(renderNavItem)}</ul>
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
