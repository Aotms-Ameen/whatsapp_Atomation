-- Google Sheets connections for the standalone Integrations module.
--
-- One row per sheet tab a workspace linked: the sheet itself stays in Google
-- Drive, this table only remembers the link, the tab and the columns read
-- when the connection was verified. The `(workspace_id, sheet_id, gid,
-- sheet_range)` uniqueness is what makes connecting the same tab twice a
-- refusal instead of a duplicate row.
--
-- Hand-written like every migration here and applied by `prisma migrate deploy`.

CREATE TABLE "google_sheet_connections" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    -- The Drive file id from docs.google.com/spreadsheets/d/<id>.
    "sheet_id" TEXT NOT NULL,
    -- The tab's numeric gid from the link, or '' when the link had none.
    "gid" TEXT NOT NULL DEFAULT '',
    -- The tab name or A1 range the user typed, or '' for the first tab.
    "sheet_range" TEXT NOT NULL DEFAULT '',
    -- Header row read when the sheet was verified, in column order.
    "columns" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "google_sheet_connections_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "google_sheet_connections_workspace_id_sheet_id_gid_sheet_range_key"
    ON "google_sheet_connections"("workspace_id", "sheet_id", "gid", "sheet_range");
CREATE INDEX "google_sheet_connections_workspace_id_created_at_idx"
    ON "google_sheet_connections"("workspace_id", "created_at");

-- Deleting a workspace takes its connections with it, like every other
-- tenant row.
ALTER TABLE "google_sheet_connections"
    ADD CONSTRAINT "google_sheet_connections_workspace_id_fkey"
    FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

-- RLS on with no policies, like every table since 0036: the Data API sees
-- nothing, while the API's postgres role keeps working.
ALTER TABLE "google_sheet_connections" ENABLE ROW LEVEL SECURITY;
