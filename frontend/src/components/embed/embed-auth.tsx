"use client";

import { useEffect } from "react";

import { friendly } from "@/components/auth/form-bits";
import { request } from "@/lib/api/http";
import {
  EMBED_AUTH_READY,
  EMBED_AUTH_REQUEST,
  EMBED_AUTH_RESULT,
  parentOrigin,
} from "@/lib/embed";
import { createClient } from "@/lib/supabase/client";

type Op = "sign-in" | "session" | "sign-out";

interface SessionAnswer {
  signedIn: boolean;
  email?: string | null;
  /** The workspace this account works in, when the API answers in time. */
  workspace?: string | null;
}

const MAX_FIELD = 320;

/**
 * Listens to the one parent that may use it (an https aotms.com page framing
 * this one) and answers each request once, to that origin only. Credentials
 * are passed straight to Supabase and never stored or logged here.
 */
export function EmbedAuth() {
  useEffect(() => {
    const origin = parentOrigin();
    if (!origin) return;

    const supabase = createClient();

    const reply = (id: string, body: Record<string, unknown>) => {
      window.parent.postMessage({ type: EMBED_AUTH_RESULT, id, ...body }, origin);
    };

    async function session(): Promise<SessionAnswer> {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return { signedIn: false };

      let workspace: string | null = null;
      try {
        const view = await request<{ name?: unknown }>("/v1/workspaces", {
          method: "GET",
        });
        workspace = typeof view?.name === "string" ? view.name : null;
      } catch {
        // No workspace yet, or the API is waking up: the sign-in still stands.
      }
      return { signedIn: true, email: user.email ?? null, workspace };
    }

    async function handle(op: Op, data: Record<string, unknown>) {
      if (op === "session") return { ok: true, ...(await session()) };

      if (op === "sign-out") {
        await supabase.auth.signOut();
        return { ok: true, signedIn: false };
      }

      const email = typeof data.email === "string" ? data.email.trim() : "";
      const password = typeof data.password === "string" ? data.password : "";
      if (!email || !password || email.length > MAX_FIELD || password.length > MAX_FIELD) {
        return { ok: false, error: "invalid", message: "Enter your email and password." };
      }

      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        const invalid = error.code === "invalid_credentials" || /invalid login credentials/i.test(error.message);
        return {
          ok: false,
          error: invalid ? "invalid" : "refused",
          message: friendly(error.message),
        };
      }
      return { ok: true, ...(await session()) };
    }

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== origin || event.source !== window.parent) return;
      const data = event.data as Record<string, unknown> | null;
      if (!data || data.type !== EMBED_AUTH_REQUEST || typeof data.id !== "string") return;

      const id = data.id.slice(0, 64);
      const op = data.op;
      if (op !== "sign-in" && op !== "session" && op !== "sign-out") {
        reply(id, { ok: false, error: "unknown" });
        return;
      }

      handle(op, data)
        .then((body) => reply(id, body))
        .catch(() => reply(id, { ok: false, error: "unavailable", message: "Sign-in is not available right now. Try again in a minute." }));
    };

    window.addEventListener("message", onMessage);
    window.parent.postMessage({ type: EMBED_AUTH_READY }, origin);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  return null;
}
