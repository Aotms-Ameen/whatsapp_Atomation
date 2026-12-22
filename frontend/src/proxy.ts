import { NextResponse, type NextRequest } from "next/server";

import { updateSession } from "@/lib/supabase/proxy";

/**
 * Next 16 renamed `middleware.ts` to `proxy.ts`. This file must sit beside
 * `app/`, so it lives at `src/proxy.ts`.
 */
export async function proxy(request: NextRequest) {
  // Enable only after the new host passes login and messaging tests.
  // Never forward a retired site's cookies or credentials to another host.
  if (process.env.RETIRE_AUTOMATION_HOST === "true" &&
      request.nextUrl.hostname === "automation.aotms.com") {
    return new Response("This site has been retired.", {
      status: 410,
      headers: { "Cache-Control": "no-store" },
    });
  }
  // Use the same entry point as the CRM product picker. Keep query parameters
  // for invitations and leave the existing /login session checks in charge.
  if (
    (request.method === "GET" || request.method === "HEAD") &&
    request.nextUrl.hostname === "whatsapp.aotms.com" &&
    request.nextUrl.pathname === "/"
  ) {
    const login = request.nextUrl.clone();
    login.pathname = "/login";
    return NextResponse.redirect(login, 307);
  }
  return updateSession(request);
}

export const config = {
  /**
   * Skip Next internals and static assets. Without this the session refresh
   * would run on every image and font request.
   */
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml)$).*)",
  ],
};
