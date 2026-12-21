-- A receipt for each time AOTMS's WhatsApp number changes workspace, so the
-- owner's Undo can put back exactly what the move changed.
--
-- `before` holds ids and switches only (which contact a chat named, who it was
-- assigned to), never a name, a phone number or message text. There are no
-- foreign keys on purpose: the receipt has to outlive what it describes, and
-- the undo checks that each thing still exists.
--
-- Hand-written like every migration here and applied by `prisma migrate deploy`.

CREATE TABLE "number_moves" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "from_workspace_id" UUID NOT NULL,
    "to_workspace_id" UUID NOT NULL,
    "moved_by_user_id" UUID NOT NULL,
    "moved_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "before" JSONB NOT NULL,
    "undone_at" TIMESTAMP(3),
    "undone_by_user_id" UUID,

    CONSTRAINT "number_moves_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "number_moves_account_id_moved_at_idx" ON "number_moves"("account_id", "moved_at");

-- As 0036 asks of every new table: closed to Supabase's Data API.
ALTER TABLE "number_moves" ENABLE ROW LEVEL SECURITY;
