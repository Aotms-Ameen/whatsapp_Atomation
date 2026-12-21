import { Suspense, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, MessageCircle } from "lucide-react";

import { EmbedBridge } from "@/components/workspace/shell/embed-bridge";
import { site } from "@/config/site";

import './product-login.css';

export function AuthShell({ children, login = false }: { children: ReactNode; login?: boolean }) {
  return (
    <main
      data-product={login ? "whatsapp" : undefined}
      className={login ? "relative isolate ap-login" : "relative isolate flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-background px-5 py-16"}
      data-theme="sheet"
    >
      {/* Framed in whatsapp.aotms.com, tells the parent the frame is on a
          sign-in screen, so a business whose session ended goes back to
          whatsapp.aotms.com's own login instead of this one. */}
      <Suspense fallback={null}>
        <EmbedBridge />
      </Suspense>

      {/* A wash of the brand orange rather than grey: on white a neutral scrim
          reads as dirt. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[420px] bg-[radial-gradient(60%_100%_at_50%_0%,rgba(213,54,12,0.06),transparent_70%)]"
      />

      {/* Hidden inside whatsapp.aotms.com, where the frame has no site to go back to. */}
      <Link
        data-embed-chrome
        className="absolute left-4 top-4 z-10 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-all duration-200 hover:-translate-y-0.5 hover:bg-secondary hover:text-foreground sm:left-6 sm:top-6"
        href="/"
      >
        <ArrowLeft className="size-3.5" aria-hidden="true" />
        Back to site
      </Link>

      {login && <aside className="ap-intro" aria-label="WhatsApp CRM">
        <div className="ap-tag"><MessageCircle size={22}/> WhatsApp CRM</div>
        <h2>One inbox for every customer chat.</h2>
        <p>Assign conversations, reply to enquiries and keep track of follow-ups with your team.</p>
        <div className="ap-demo">
          <header><MessageCircle size={21}/> Priya <small>Sample chat</small></header>
          <div className="ap-msg">Can I book a demo for tomorrow?</div>
          <div className="ap-msg out">Of course. Does 11 AM work for you? ✓✓</div>
          <div className="ap-msg">Yes, thank you!</div>
          <div className="ap-msg out">Booked for 11 AM. See you then! ✓✓</div>
        </div>
      </aside>}
      <div className="relative z-10 flex w-full max-w-sm flex-col items-center gap-8 justify-self-center">
        {/* No plate behind the mark any more: the ivory one existed because the
            wordmark's orange vanished on the old burnt field, and on white it
            would only be a rectangle around a white box. */}
        <Image
          alt={site.logo.alt}
          className="h-8 w-auto"
          height={site.logo.height}
          priority
          src={site.logo.src}
          width={site.logo.width}
        />

        {children}
      </div>
    </main>
  );
}
