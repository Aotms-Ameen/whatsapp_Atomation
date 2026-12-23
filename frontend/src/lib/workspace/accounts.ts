import { request } from "@/lib/api/http";

/**
 * The number facts every picker and scope label needs.
 *
 * The WhatsApp settings screen owns the full account row; screens in other
 * features only need to name a number and know which WABA it belongs to, so
 * this stays a narrow read of the same `GET /v1/whatsapp/accounts` route.
 */
export interface WorkspaceNumber {
  id: string;
  accountId: string;
  label: string | null;
  isDefault: boolean;
  phoneNumberId: string;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  businessAccountId: string;
  businessName: string | null;
  status: string;
  source: "MANUAL" | "EMBEDDED_SIGNUP";
}

export interface WorkspaceNumberList {
  accounts: WorkspaceNumber[];
  count: number;
  defaultAccountId: string | null;
}

/** Every number the workspace holds, default first. Any member may read it. */
export function fetchWorkspaceNumbers(): Promise<WorkspaceNumberList> {
  return request<WorkspaceNumberList>("/v1/whatsapp/accounts", {
    method: "GET",
  });
}
