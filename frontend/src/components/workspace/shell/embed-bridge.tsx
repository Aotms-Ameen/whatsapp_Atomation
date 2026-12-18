"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";

import { EMBED_PATH_MESSAGE, parentOrigin } from "@/lib/embed";

/**
 * Tells the AOTMS WhatsApp app which workspace screen is open, so its address
 * bar and menu follow navigation that happens inside the frame (a lead card
 * opening a conversation, for example). Renders nothing, and does nothing when
 * the page is not framed by an allowed parent.
 */
export function EmbedBridge() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const query = searchParams.toString();

  useEffect(() => {
    const origin = parentOrigin();
    if (!origin) return;

    const path = query ? `${pathname}?${query}` : pathname;
    window.parent.postMessage({ type: EMBED_PATH_MESSAGE, path }, origin);
  }, [pathname, query]);

  return null;
}
