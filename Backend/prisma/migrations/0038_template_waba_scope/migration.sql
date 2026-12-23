-- Templates belong to a WhatsApp Business Account (WABA) at Meta, not to a
-- whole workspace: two numbers in different WABAs have separate template sets,
-- and numbers in the same WABA share one. Add the scope and backfill existing
-- rows from the workspace's default account.
--
-- Hand-written like every migration here and applied by `prisma migrate deploy`.

ALTER TABLE "message_templates" ADD COLUMN "business_account_id" TEXT;

-- Prefer the live default account's WABA, then the oldest live account, then
-- any remaining account. Workspaces with no account stay null and are treated
-- as the default WABA until the first sync writes the scope.
UPDATE "message_templates" AS mt
SET "business_account_id" = owned."business_account_id"
FROM (
    SELECT DISTINCT ON ("workspace_id")
        "workspace_id",
        "business_account_id"
    FROM "whatsapp_accounts"
    WHERE "business_account_id" IS NOT NULL AND "business_account_id" <> ''
    ORDER BY
        "workspace_id",
        CASE WHEN "status" = 'DISCONNECTED' THEN 1 ELSE 0 END,
        "is_default" DESC,
        "created_at" ASC
) AS owned
WHERE mt."workspace_id" = owned."workspace_id"
  AND mt."business_account_id" IS NULL;

-- Meta's uniqueness is per WABA, so the old workspace-wide keys would stop a
-- workspace connecting two WABAs that both use a common template name.
DROP INDEX "message_templates_workspace_id_meta_id_key";
DROP INDEX "message_templates_workspace_id_name_language_key";

CREATE UNIQUE INDEX "message_templates_waba_meta_id_key"
    ON "message_templates"("workspace_id", "business_account_id", "meta_id");

CREATE UNIQUE INDEX "message_templates_waba_name_language_key"
    ON "message_templates"("workspace_id", "business_account_id", "name", "language");

CREATE INDEX "message_templates_waba_status_idx"
    ON "message_templates"("workspace_id", "business_account_id", "status");
