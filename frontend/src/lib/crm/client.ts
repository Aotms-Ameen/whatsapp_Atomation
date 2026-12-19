/**
 * Calls to the AOTMS CRM's API for the "AOTMS CRM" screens.
 *
 * These screens show AOTMS's own leads and campaigns, which stay in the CRM:
 * nothing is copied into this platform. The browser calls the CRM with the CRM
 * token kept at staff sign-in (see `lib/auth/crm-staff.ts`), exactly as
 * whatsapp.aotms.com did, so the CRM's own access rules still decide what each
 * staff member may read and send.
 */

import { CRM_API_URL, storedCrmToken } from "@/lib/auth/crm-staff";

/** No CRM token in this browser, or the CRM no longer accepts it. */
export class CrmSignInNeeded extends Error {
  constructor() {
    super("Sign in again with your CRM email and password to use the AOTMS CRM screens.");
  }
}

export class CrmRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** The CRM's error body, for screens that read more than the message. */
    readonly data: Record<string, unknown> | null = null,
  ) {
    super(message);
  }
}

export async function crmRequest<T>(
  path: string,
  init: {
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    body?: unknown;
    /** Query string values; empty ones are left out. */
    params?: Record<string, string | number | undefined>;
  } = {},
): Promise<T> {
  const token = storedCrmToken();
  if (!token) throw new CrmSignInNeeded();

  let response: Response;
  try {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(init.params ?? {})) {
      if (value !== undefined && value !== "") query.set(key, String(value));
    }
    const qs = query.toString();
    const url = `${CRM_API_URL}${path}${qs ? `?${qs}` : ""}`;
    response = await fetch(url, {
      method: init.method ?? "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        ...(init.body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
    });
  } catch {
    throw new CrmRequestError("The CRM could not be reached. Check your connection and refresh.", 0);
  }

  if (response.status === 401) throw new CrmSignInNeeded();

  const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!response.ok) {
    const message =
      (typeof data?.message === "string" && data.message) ||
      (typeof data?.detail === "string" && data.detail) ||
      `The CRM answered ${response.status}.`;
    throw new CrmRequestError(message, response.status, data);
  }
  return data as T;
}
