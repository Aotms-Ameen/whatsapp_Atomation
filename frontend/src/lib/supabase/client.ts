import { createBrowserClient, parseCookieHeader, serializeCookieHeader } from "@supabase/ssr";

import { supabaseConfig } from "@/config/supabase";

/**
 * Browser client. Safe to call repeatedly — `createBrowserClient` returns the
 * same instance for the same project, so cookie handling stays in sync across
 * components.
 */
export function createClient() {
  return createBrowserClient(supabaseConfig.url, supabaseConfig.publishableKey, {
    cookies: {
      getAll() {
        if (typeof document === "undefined") return [];
        return parseCookieHeader(document.cookie).map(({name,value}) => ({name, value: value ?? ""}));
      },
      setAll(changes) {
        if (typeof document === "undefined") return;
        const temporary = document.cookie.split("; ").includes("aotms_session_mode=browser");
        for (const {name,value,options} of changes) {
          document.cookie = serializeCookieHeader(name,value,temporary && value && options.maxAge !== 0
            ? {...options,maxAge:undefined,expires:undefined} : options);
        }
      },
    },
  });
}
