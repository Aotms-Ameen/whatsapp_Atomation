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

      {!login && <Link data-embed-chrome className="absolute left-6 top-6 inline-flex items-center gap-2 text-sm" href="/">
        <ArrowLeft size={16} aria-hidden="true" /> Back to site
      </Link>}

      {login && <aside className="ap-intro" aria-label="WhatsApp CRM">
        <div className="ap-tag"><MessageCircle size={22}/> WhatsApp CRM</div>
        <h2>From “Hi” to <em>“Booked!”</em></h2>
        <p>Turn WhatsApp enquiries into appointments. Your team can reply, assign chats and follow up in one inbox.</p>
        <div className="ap-demo wa-story" aria-label="Sample WhatsApp booking">
          <header><span className="wa-avatar">P</span> Priya <small>Sample chat</small></header>
          <div className="ap-msg">Hi! Can I book a demo?</div>
          <div className="ap-msg out">Of course. Tomorrow at 11 AM? ✓✓</div>
          <div className="ap-msg">Perfect. See you then!</div>
          <div className="ap-msg out">You’re booked! I’ll send a reminder. ✓✓</div>
          <div className="wa-booked">✓ Demo booked <strong>Tomorrow · 11 AM</strong></div>
        </div>
      </aside>}
      <div className={login ? "ap-signin" : "relative z-10 flex w-full max-w-sm flex-col items-center gap-8 justify-self-center"}>
        <div className={login ? "ap-signin-heading" : undefined}>
        <Image
          alt={site.logo.alt}
          className="h-8 w-auto"
          height={site.logo.height}
          priority
          src={site.logo.src}
          width={site.logo.width}
        />

        {login && <span>Sign in</span>}
        </div>
        {children}
      </div>
    </main>
  );
}
