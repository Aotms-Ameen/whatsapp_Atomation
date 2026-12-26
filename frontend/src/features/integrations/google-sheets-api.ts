import { ApiError, request } from "@/lib/api/http";

export { ApiError };

/**
 * Google Sheets connections for the standalone Integrations module.
 *
 * Shapes mirror `GoogleSheetsService` on the server
 * (`Backend/src/integrations`). A connection is a verified link to a sheet tab
 * shared with "Anyone with the link" — no Google sign-in is stored.
 */
export interface GoogleSheetConnection {
  id: string;
  name: string;
  sheetId: string;
  gid: string;
  sheetRange: string;
  columns: string[];
  /** The sheet itself, for the "Open sheet" link on the row. */
  sheetUrl: string;
  createdAt: string;
}

export interface GoogleSheetPreview {
  sheetId: string;
  gid: string;
  sheetRange: string;
  columns: string[];
  sampleRows: Record<string, string>[];
}

export interface GoogleSheetDraft {
  urlOrId: string;
  name?: string;
  range?: string;
}

export function fetchGoogleSheetConnections(): Promise<{ connections: GoogleSheetConnection[] }> {
  return request<{ connections: GoogleSheetConnection[] }>(
    "/v1/integrations/google-sheets/connections",
    { method: "GET" },
  );
}

/** Read the sheet's columns without saving anything. */
export function previewGoogleSheet(draft: GoogleSheetDraft): Promise<GoogleSheetPreview> {
  return request<GoogleSheetPreview>("/v1/integrations/google-sheets/preview", {
    method: "POST",
    body: JSON.stringify(draft),
  });
}

/** Verify the sheet again and save it as a workspace connection. */
export function connectGoogleSheet(
  draft: GoogleSheetDraft,
): Promise<{ connection: GoogleSheetConnection }> {
  return request<{ connection: GoogleSheetConnection }>(
    "/v1/integrations/google-sheets/connections",
    { method: "POST", body: JSON.stringify(draft) },
  );
}

export function removeGoogleSheetConnection(id: string): Promise<{ ok: true }> {
  return request<{ ok: true }>(`/v1/integrations/google-sheets/connections/${id}`, {
    method: "DELETE",
  });
}
