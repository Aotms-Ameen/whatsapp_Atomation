import type { Metadata } from "next";

import { getNavItem } from "@/config/workspace-nav";
import { QrCodesView } from "@/features/whatsapp/components/qr-codes-view";

const nav = getNavItem("/workspace/qr-codes");

export const metadata: Metadata = { title: nav.title };

/**
 * QR Codes Studio: instant content-to-QR ticket printer + Meta WhatsApp
 * official QR codes and short links.
 */
export default function QrCodesPage() {
  return (
    <div className="space-y-5">
      <QrCodesView />
    </div>
  );
}
