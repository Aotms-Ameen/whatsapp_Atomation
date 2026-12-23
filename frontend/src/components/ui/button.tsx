import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-medium outline-none transition-[box-shadow,transform,background-color,color,border-color] duration-180 ease-out disabled:pointer-events-none disabled:opacity-50 active:translate-y-[0.5px] active:scale-[0.98] [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 focus-visible:ring-ring/40 focus-visible:ring-[3px] focus-visible:border-ring",
  {
    variants: {
      variant: {
        default:
          "bg-linear-to-b from-[#4a7cde] to-[#3662c2] text-white shadow-[-3px_-3px_8px_rgba(255,255,255,0.8),3px_4px_10px_rgba(59,105,199,0.34),inset_0_1px_0_rgba(255,255,255,0.35)] hover:-translate-y-0.5 hover:brightness-105 active:shadow-[inset_2px_2px_6px_rgba(23,45,96,0.45)] disabled:bg-secondary disabled:text-muted-foreground disabled:shadow-none",
        brand:
          "bg-linear-to-b from-[#4a7cde] to-[#3662c2] text-white shadow-[-3px_-3px_8px_rgba(255,255,255,0.8),3px_4px_12px_rgba(59,105,199,0.36),inset_0_1px_0_rgba(255,255,255,0.35)] hover:-translate-y-0.5 hover:brightness-105 active:shadow-[inset_2px_2px_6px_rgba(23,45,96,0.45)] disabled:bg-secondary disabled:text-muted-foreground disabled:shadow-none",
        /**
         * WhatsApp's send green in `brand`'s shape. It is a role
         * (`--whatsapp`), not a second brand colour: an action that submits to
         * Meta wears Meta's own green.
         */
        green:
          "bg-whatsapp text-whatsapp-foreground shadow-xs hover:-translate-y-0.5 hover:bg-whatsapp/90 hover:shadow-lg hover:shadow-whatsapp/25 disabled:bg-secondary disabled:text-muted-foreground disabled:shadow-none",
        /**
         * The marketing hero's pressable treatment, carried into the app: a
         * hairline, and a slab of its own fill sitting 4px down and right.
         * Hovering steps the plate into the slab, so the shadow collapses
         * instead of deepening — the button presses rather than floats. The
         * slab is `--brand` too, which is what makes the colour follow the
         * theme instead of a hard-coded hex.
         */
        pop: "border border-soft-black bg-brand text-brand-foreground shadow-[4px_4px_0_0_var(--brand)] hover:translate-x-1 hover:translate-y-1 hover:bg-brand hover:shadow-none focus-visible:ring-brand",
        /** The same slab, filled with `--whatsapp` so the press reads identically. */
        "green-pop":
          "border border-soft-black bg-whatsapp text-whatsapp-foreground shadow-[4px_4px_0_0_var(--whatsapp)] hover:translate-x-1 hover:translate-y-1 hover:bg-whatsapp hover:shadow-none focus-visible:ring-whatsapp",
        /**
         * Inverted pill: teal plate, white label. The highest-contrast action
         * available on the app's light sheet.
         */
        light:
          "bg-foreground text-card shadow-xs hover:-translate-y-0.5 hover:bg-foreground/90 hover:shadow-lg hover:shadow-black/20",
        /** Outline control that stays legible on the sheet. */
        inverse:
          "border border-foreground/30 text-foreground hover:-translate-y-0.5 hover:border-foreground/60 hover:bg-foreground/10",
        /** Borderless control for the sheet. */
        "inverse-ghost":
          "text-foreground/85 hover:bg-foreground/10 hover:text-foreground",
        destructive:
          "bg-destructive text-card shadow-xs hover:-translate-y-0.5 hover:bg-destructive/90 hover:shadow-md focus-visible:ring-destructive/20",
        outline:
          "border border-white/90 bg-linear-to-br from-white to-slate-100/90 text-slate-800 shadow-[-3px_-3px_8px_rgba(255,255,255,0.9),3px_4px_10px_rgba(154,170,196,0.38),inset_0_1px_0_#ffffff] hover:-translate-y-0.5 hover:text-[#3b69c7] active:shadow-[inset_2.5px_2.5px_6px_rgba(148,165,192,0.5),inset_-2.5px_-2.5px_6px_rgba(255,255,255,0.9)]",
        secondary:
          "bg-slate-100/90 text-slate-800 shadow-[-2px_-2px_6px_rgba(255,255,255,0.85),2px_3px_8px_rgba(154,170,196,0.32)] hover:-translate-y-0.5 hover:bg-slate-100 active:shadow-[inset_2px_2px_5px_rgba(148,165,192,0.45)]",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "text-brand underline-offset-4 hover:underline",
      },
      size: {
        default: "h-9 px-4 py-2 has-[>svg]:px-3",
        sm: "h-8 gap-1.5 rounded-md px-3 has-[>svg]:px-2.5",
        lg: "h-11 rounded-md px-6 text-[0.95rem] has-[>svg]:px-4",
        icon: "size-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot : "button";

  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
