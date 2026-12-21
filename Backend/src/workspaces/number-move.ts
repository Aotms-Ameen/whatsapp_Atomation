/**
 * Moving AOTMS's own WhatsApp number, with its history, into AOTMS's workspace.
 *
 * A number belongs to one workspace and disconnecting keeps its row, so the
 * connect screen can never take a number from another workspace. This is the
 * only way across, and it is deliberately not general: it knows one number, so
 * no mistake here can reach a client's.
 */
export const AOTMS_NUMBER = {
  phoneNumberId: "1558179670701873",
  /** Checked against Meta's display form before anything is offered. */
  digits: "918019974443",
} as const;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** True unless Meta's display form names some other number. */
export function isAotmsNumber(display: string | null): boolean {
  const digits = (display ?? "").replace(/\D/g, "");
  return digits === "" || digits === AOTMS_NUMBER.digits;
}

export interface NumberMovePlan {
  accountId: string;
  from: string;
  to: string;
  movedBy: string;
}

/** Raised inside the block; the service turns each into a sentence. */
export const MOVE_CHANGED = "NUMBER_MOVE_CHANGED";
export const MOVE_CAMPAIGN = "NUMBER_MOVE_CAMPAIGN";
export const MOVE_INCOMPLETE = "NUMBER_MOVE_INCOMPLETE";

/**
 * The whole move as one statement.
 *
 * One `DO` block is atomic on its own: Postgres applies all of it or none, in
 * one round trip. That matters because the runtime URL goes through Supabase's
 * transaction pooler, where a long interactive transaction is the part that
 * breaks. A `DO` block takes no parameters, so the four ids are checked to be
 * UUIDs and written in; nothing else is interpolated.
 *
 * Nothing is deleted. A customer who is also in a campaign, on another number,
 * or already in the target workspace keeps their old contact row, and the chat
 * is pointed at the target workspace's row for the same person.
 */
export function numberMoveSql(plan: NumberMovePlan): string {
  for (const id of [plan.accountId, plan.from, plan.to, plan.movedBy]) {
    if (!UUID.test(id)) throw new Error("A number move needs four UUIDs.");
  }
  if (plan.from.toLowerCase() === plan.to.toLowerCase()) {
    throw new Error("The number is already in that workspace.");
  }

  return `
DO $move$
DECLARE
  acct  uuid := '${plan.accountId}';
  src   uuid := '${plan.from}';
  dst   uuid := '${plan.to}';
  mover uuid := '${plan.movedBy}';
  was_default boolean;
BEGIN
  -- Two presses, or a reconnect in between, meet here.
  SELECT is_default INTO was_default FROM whatsapp_accounts
    WHERE id = acct AND workspace_id = src FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION '${MOVE_CHANGED}'; END IF;

  IF EXISTS (
    SELECT 1 FROM campaigns WHERE workspace_id = src
      AND status IN ('RUNNING', 'SCHEDULED')
      AND (whatsapp_account_id = acct OR whatsapp_account_id IS NULL)
  ) THEN RAISE EXCEPTION '${MOVE_CAMPAIGN}'; END IF;

  -- The number first, so nothing is filed under the old workspace meanwhile.
  UPDATE whatsapp_accounts SET
      workspace_id = dst,
      is_default = NOT EXISTS (
        SELECT 1 FROM whatsapp_accounts d WHERE d.workspace_id = dst AND d.is_default),
      -- This row is deleted with the account that connected it. It must not go
      -- when someone from the old workspace leaves.
      user_id = mover,
      updated_at = now()
    WHERE id = acct;
  UPDATE channel_accounts SET workspace_id = dst, user_id = mover, updated_at = now()
    WHERE id = acct;

  IF was_default THEN
    UPDATE whatsapp_accounts SET is_default = true, updated_at = now() WHERE id = (
      SELECT id FROM whatsapp_accounts
        WHERE workspace_id = src AND status <> 'DISCONNECTED'
        ORDER BY created_at LIMIT 1);
  END IF;

  -- Customers still needed where they are: copied.
  INSERT INTO contacts (id, workspace_id, wa_id, profile_name, phone_display, email,
      external_id, tags, handle, last_seen_at, created_at, updated_at)
    SELECT gen_random_uuid(), dst, c.wa_id, c.profile_name, c.phone_display, c.email,
        c.external_id, c.tags, c.handle, c.last_seen_at, c.created_at, now()
      FROM contacts c
      WHERE c.workspace_id = src
        AND EXISTS (SELECT 1 FROM conversations v WHERE v.contact_id = c.id AND v.account_id = acct)
        AND (EXISTS (SELECT 1 FROM campaign_recipients r WHERE r.contact_id = c.id)
          OR EXISTS (SELECT 1 FROM conversations o WHERE o.contact_id = c.id AND o.account_id <> acct))
        AND NOT EXISTS (SELECT 1 FROM contacts d WHERE d.workspace_id = dst AND d.wa_id = c.wa_id);

  -- Everybody else the target does not know yet: moved.
  UPDATE contacts c SET workspace_id = dst, updated_at = now()
    WHERE c.workspace_id = src
      AND EXISTS (SELECT 1 FROM conversations v WHERE v.contact_id = c.id AND v.account_id = acct)
      AND NOT EXISTS (SELECT 1 FROM contacts d WHERE d.workspace_id = dst AND d.wa_id = c.wa_id);

  -- Chats whose customer stayed behind now name the same person in the target.
  UPDATE conversations v SET contact_id = d.id
    FROM contacts c JOIN contacts d ON d.workspace_id = dst AND d.wa_id = c.wa_id
    WHERE v.account_id = acct AND v.contact_id = c.id AND c.workspace_id = src;

  -- Chatbots are tied to the number, so they come along, switched off.
  UPDATE agents SET workspace_id = dst, is_active = false, updated_at = now()
    WHERE channel_account_id = acct;
  UPDATE bot_flows SET workspace_id = dst
    WHERE agent_id IN (SELECT id FROM agents WHERE channel_account_id = acct);
  UPDATE agent_runs SET workspace_id = dst
    WHERE agent_id IN (SELECT id FROM agents WHERE channel_account_id = acct);
  UPDATE agent_runs SET status = 'SKIPPED', reason = 'no-agent', updated_at = now()
    WHERE status IN ('QUEUED', 'CLAIMED')
      AND agent_id IN (SELECT id FROM agents WHERE channel_account_id = acct);

  UPDATE conversations v SET
      workspace_id = dst,
      assigned_to_user_id = (SELECT m.user_id FROM workspace_members m
        WHERE m.workspace_id = dst AND m.user_id = v.assigned_to_user_id),
      agent_id = (SELECT a.id FROM agents a
        WHERE a.id = v.agent_id AND a.channel_account_id = acct)
    WHERE v.account_id = acct;

  UPDATE messages m SET workspace_id = dst
    FROM conversations v WHERE v.id = m.conversation_id AND v.account_id = acct;
  UPDATE follow_up_tasks t SET
      workspace_id = dst,
      assigned_to_user_id = (SELECT m.user_id FROM workspace_members m
        WHERE m.workspace_id = dst AND m.user_id = t.assigned_to_user_id)
    FROM conversations v WHERE v.id = t.conversation_id AND v.account_id = acct;
  UPDATE lead_alerts l SET workspace_id = dst
    FROM conversations v WHERE v.id = l.conversation_id AND v.account_id = acct;
  UPDATE channel_jobs SET workspace_id = dst WHERE channel_account_id = acct;

  -- Anything still pointing across two workspaces undoes all of the above.
  IF EXISTS (
    SELECT 1 FROM conversations v JOIN contacts c ON c.id = v.contact_id
      WHERE v.account_id = acct AND (v.workspace_id <> dst OR c.workspace_id <> dst)
  ) OR EXISTS (
    SELECT 1 FROM messages m JOIN conversations v ON v.id = m.conversation_id
      WHERE v.account_id = acct AND m.workspace_id <> dst
  ) THEN RAISE EXCEPTION '${MOVE_INCOMPLETE}'; END IF;
END
$move$;`;
}
