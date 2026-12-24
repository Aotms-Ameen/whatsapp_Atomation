# Master Prompt — Multiple WhatsApp Connections & Multiple Inboxes

> **Status:** Implementation brief / master prompt. No code has been written for this feature yet.
> **Repo:** `c:\Users\raman\Videos\Automation` (NestJS 11 + Prisma 6 backend in `Backend/`, Next.js 16 + React 19 frontend in `frontend/`).
> **How to use:** Review this document. Then tell the coding agent:
> *"Read `master prompt multiple inbox.md` and start at Phase 0. Do not write code until you report your findings and get approval for the decisions listed in Phase 0."*

---

## 1. Mission

Today the product behaves like **one workspace = one WhatsApp number = one inbox**. The owner connects one number and every conversation, campaign, template, QR code and report reads that one number.

The goal is:

- **One workspace can connect multiple WhatsApp Business numbers** (2, 3, or more), each connected through **Meta Embedded Signup** (manual credentials remain a fallback).
- **Each connected number has its own inbox**, bound to that number. A customer writing to Number A appears only in Number A's inbox; replying in that thread sends from Number A. A customer writing to Number B appears only in Number B's inbox.
- **The same customer writing to two different numbers gets two separate threads** — one per number — while sharing one contact record in the workspace.
- The existing first connection keeps working exactly as it does today. Connecting a second number must **never silently replace or overwrite the first**.
- One number belongs to exactly **one workspace** globally. It cannot be connected to two workspaces.

**Not in scope (unless separately requested):** Instagram, white-label branding, moving numbers between workspaces, changing Meta billing, or letting one phone number serve two inboxes (Meta does not allow one number to be attached to two separate connections/inboxes).

---

## 2. Verified current state (what already exists vs. what is missing)

The schema was already prepared for many numbers per workspace in earlier migrations (`0016`, `0019`). The UI and most APIs are still single-default-number. This is why the feature is mostly "expose and scope what exists" plus a few real gaps.

### 2.1 Data model — already multi-number capable

| Area | Current reality | Gap |
|---|---|---|
| `WhatsAppAccount` | `workspaceId` is **not unique**; one workspace can hold many rows. `phoneNumberId` is **globally unique**. `label`, `isDefault`, `status`, `businessAccountId`, `appId`, `source`, `accessTokenCipher`, `verifyTokenCipher`, `appSecretCipher`, `tokenExpiresAt`, coexistence sync fields all exist. Partial unique index allows one default per workspace. | No gap. Use existing fields. |
| `ChannelAccount` | Every connected account has a 1:1 identity row (`channel`, `externalId`, `label`, `workspaceId`). Unique on `(channel, externalId)`. | Keep in sync with WhatsApp labels. |
| `Conversation` | Has `accountId` pointing at `ChannelAccount`; unique `(accountId, contactId)`. Inbox store already writes the receiving account. | `ConversationView` does not return the account/number to the UI. |
| `Contact` | Workspace-scoped unique `(workspaceId, waId)` — one contact shared by all number threads. | No gap. |
| `Campaign` | `whatsappAccountId` exists; engine already pins the sending number on first send. | No sender picker in the campaign form; creation cannot choose a number explicitly. |
| `Agent` | Bound to a `channelAccountId`; agent creation already accepts an optional account id and defaults to the default number. | Verify worker replies always use the conversation's number; add/verify number picker in agent UI. |
| `MessageTemplate` | Scoped only by `workspaceId` (`(workspaceId, metaId)`, `(workspaceId, name, language)`). Sync and creation read the default account. Meta actually scopes templates to a **WABA** (`businessAccountId`). | Add WABA scope (`businessAccountId`) via additive migration, backfill to default account's WABA, scope sync/list/create/picker per WABA. |
| Analytics stats | `TemplateDailyStat` / `PricingDailyStat` already carry `whatsappAccountId`; sync loops all accounts. | Dashboard/report endpoints read default account only; no number filter in UI. |
| `LeadAlert` | Alert send already looks up the conversation's own account (`conversation.accountId`). | Verify across multi-number cases; no change expected. |

### 2.2 Backend — partially multi-number, mostly default-only API

What already works:

- `defaultAccount()` (`Backend/src/whatsapp/default-account.ts`) resolves the workspace's default number (`isDefault desc`, then oldest `createdAt`), excluding `DISCONNECTED` rows.
- Embedded Signup (`connectEmbedded`) upserts by `phoneNumberId`; a new number creates a second row and `seedsDefault()` marks only the first live number as default. Connecting a second number already does **not** overwrite the first at DB level.
- `heldNumber()` blocks a number owned by another workspace with `409 NUMBER_TAKEN`.
- `disconnect()` soft-disconnects only the default row, keeps history, and `promoteDefault()` promotes the oldest remaining live number.
- `InboxService.list()` already accepts an optional `accountId` filter (validated as UUID) and scopes `where.accountId`. Replying/sending resolves the conversation's own account.
- Webhook delivery loads accounts matching `phoneNumberId` **or** `businessAccountId`, verifies the platform app secret or per-row app secret, stores messages only for the account matching `phone_number_id`, and routes template/account updates by WABA id. Coexistence payloads are parsed per number.
- `CampaignsEngine.accountFor()` uses the campaign's pinned `whatsappAccountId` or falls back to the default; campaign creation form has no picker.
- Analytics sync iterates `whatsAppAccount.findMany`.

What is missing / default-only:

- No API to **list all numbers** of the workspace (safe public fields for members, full connection details for owner).
- No endpoint to **rename/label** a number, **set default**, **check a specific number**, **sync a specific number**, **disconnect a specific number**, or view a specific number's connection/details/profile.
- `GET /v1/whatsapp/connection`, `DELETE /v1/whatsapp/connection`, `POST /v1/whatsapp/check`, `POST /v1/whatsapp/connection/sync`, `POST /v1/whatsapp/verify-token/rotate`, `GET /v1/whatsapp/profile`, `GET /v1/whatsapp/status`, and QR code operations all use `defaultAccount`.
- `connectEmbedded` rejects a coexistence finish with no `phoneNumberId` when the WABA contains several numbers (`soleOwnedNumber`) instead of letting the owner pick which number to connect.
- No server-side plan/number quota check, and pricing copy still says one number per plan.
- Templates are workspace-wide, not WABA-scoped, and sync/create only via default account.
- Inbox `summary`, `contacts`, `startConversation` use default account only; `summary` counts are workspace-wide, not per number.

### 2.3 Frontend — still single-number UX

- `/workspace/whatsapp` (`WhatsAppPanel` → `WhatsAppConnection`) shows one connection card, a 4-step wizard, and when an account exists the connect card says "Connecting again replaces its access token… Replace this connection". There is no "Add another number", no number list, no per-number card.
- Other panels (`LivePanel`, `WaitingPanel`, `ErrorPanel`, `WebhookPanel`, `ConnectForm`, `EmbeddedSignup`) all operate implicitly on the single/default account.
- `/workspace/inbox` (`InboxView`) has no number switcher. `fetchSummary` returns only the default account's channel. `Conversation` has no account/number field. `fetchConversations` has no `accountId` filter in its frontend filters. The empty state says "The workspace owner has not connected the WhatsApp number yet".
- Sidebar status dot (`useWhatsAppStatus` → `/v1/whatsapp/status`) reflects the default number only.
- Marketing pricing (`frontend/src/components/marketing/pricing.tsx`, ~line 261) states: *"Each plan covers one WhatsApp number. A second number runs in its own workspace, on its own plan."* This contradicts the feature and must be updated when the product decision in Phase 0 is made.

---

## 3. Product rules and decisions

### 3.1 Fixed rules (do not change without explicit owner approval)

1. **Inbox = connected WhatsApp number.** Each `WhatsAppAccount` row (with its `ChannelAccount` identity row) is an inbox. No sharing one number across two workspaces or splitting one number into two inboxes.
2. **Tenancy:** every account lookup by id must verify `account.workspaceId === callerWorkspaceId`; foreign ids return 404 (not 403/500) to avoid leaking existence. Never accept `workspaceId` from the client.
3. **Connecting another number is additive.** Only the same `phoneNumberId` reconnecting in the same workspace refreshes that row. Never change the default number as a side effect of adding a number.
4. **Default number** is what unattended features use when nothing names a number (legacy campaigns, some reports, default inbox selection). Changing default is an explicit owner action. `isDefault` is unique per workspace among live rows.
5. **Disconnect keeps history.** Disconnect a specific number: set `DISCONNECTED`, erase credentials, clear `isDefault`, promote the oldest live number if needed. Never delete conversations/messages. Reconnecting the same number revives the same row and restores threads.
6. **Embedded Signup is the primary connection method** for every number, using the platform Meta app (`META_APP_ID`, `META_APP_SECRET`, `META_ES_CONFIG_ID`, `META_GRAPH_VERSION`). Manual credentials form stays available as fallback/coexistence. Never expose access tokens, app secrets, or verify tokens to non-owners; `toPublic` pattern remains.
7. **Owner-only management:** only workspace `OWNER` may add/reconnect/disconnect numbers, set default, rename, rotate verify token, or launch Embedded Signup. Other members read safe number status and work inboxes. (If the owner asks for Admins to manage numbers later, change the role guard in one place.)
8. **Conversation routing is by `conversation.accountId`.** Replies, AI answers, campaign sends, lead alerts and template sends must use the conversation's own account token, never another number's token.
9. **Meta template ownership is per WABA**, not per workspace or phone number. Two phone numbers in the same WABA share templates; numbers in different WABAs have different template sets.
10. **No production changes without approval:** migration files may be authored and validated locally; applying migrations to the live DB, deploying, committing, pushing, or sending real customer messages requires explicit approval each time.

### 3.2 Decisions to confirm in Phase 0 (recommended defaults in brackets)

- **D1. Plan allowance / pricing.** [Recommended: allow multiple numbers per workspace on all plans for now with a configurable server-side cap (e.g. env/constant) and update the pricing/FAQ copy to remove the "one number per plan" claim; ask the owner for real per-plan limits before charging or hard-blocking.] Do not invent prices.
- **D2. Template scope.** [Recommended: WABA-scoped templates (`businessAccountId`) as described above; existing rows backfilled from the default account's WABA.]
- **D3. Inbox view.** [Recommended: one inbox per number with a switcher; default opens the default number's inbox. Do not build an "All numbers" merged queue in the first release; `list()` already supports omitting `accountId`, so it can be added later.]
- **D4. Member visibility.** [Recommended: all workspace members who can open Inbox see all live numbers' inboxes; agent queue rules (own + unclaimed threads) stay unchanged. Per-number member permissions are a later feature.]
- **D5. Number selection inside the Meta dialog.** [Recommended: for normal Embedded Signup use the `phone_number_id` Meta returns; for coexistence finishes without a number id, if the WABA has one number connect it, if it has several return the list and show a picker — never guess.]
- **D6. Existing manual-credential connections.** [Recommended: keep them as-is and let each one be managed like any other number; new numbers should default to Embedded Signup, with manual form still available.]

---

## 4. Target architecture and connectivity

### 4.1 High-level flow

```
Owner (browser)
  │  clicks "Add WhatsApp number" / "Connect"
  ▼
Next.js /workspace/whatsapp  ── GET /v1/whatsapp/signup-config (platform app ids)
  │  loads Facebook JS SDK, launches FB.login with META_ES_CONFIG_ID
  ▼
Meta Embedded Signup dialog (owner signs in, picks/creates WABA + phone number)
  │  returns: code, wabaId, phoneNumberId (sometimes only wabaId for coexistence)
  ▼
POST /v1/whatsapp/embedded-signup { code, wabaId, phoneNumberId? }
  │  JWT → workspaceId (never from body)
  ▼
Backend:
  1. exchange code for business token (platform app credentials)
  2. resolve phoneNumberId (if missing: list WABA numbers; one → use it; several → require selection; zero → clear error)
  3. read phone + business name + token expiry from Graph
  4. verify phone belongs to authorized WABA; block if another workspace owns the number (409 NUMBER_TAKEN)
  5. ensureSubscribed(platform app → WABA) so Meta delivers events
  6. upsert WhatsAppAccount by phoneNumberId; create ChannelAccount identity on first connect;
     isDefault only when it is the workspace's first live number
  7. start coexistence sync if number is on WhatsApp Business app
  8. return safe public account (no secrets)
```

### 4.2 How multiple numbers stay separate after connection

- **Storage:** one `WhatsAppAccount` row per number, each with its own encrypted access token, WABA id, phone number id, label, status, token expiry, coexistence sync fields, and its own `ChannelAccount` id.
- **Webhook:** one platform app callback URL receives events for every connected WABA/number. Delivery resolves candidate rows by `phone_number_id` (`messages`, coexistence payloads) or WABA id (`message_template_status_update`, `account_update`). Messages are stored only against the row whose `phoneNumberId` matches the change's `metadata.phone_number_id`. Coexistence sync payloads are filtered to the row that names that number. Signature is checked with the platform app secret (Embedded Signup rows) or the row's own app secret (manual rows).
- **Conversation:** every inbound message creates/finds a conversation keyed by `(accountId, contactId)`. Therefore the same customer on Number A and Number B has two threads, each tied to its own account.
- **Sending:** reply sends load credentials from `conversation.accountId`'s `ChannelAccount` → its `WhatsAppAccount`; AI replies and lead alerts do the same; campaigns send from their pinned `whatsappAccountId`; templates are checked against the sending account's WABA.
- **Meta facts to respect:** a phone number belongs to one WABA; a WABA can hold multiple numbers; a workspace may connect numbers from the same WABA or different WABAs. Templates, quality rating, messaging limits and conversation charges are per WABA/number on Meta's side, with the customer's own payment method. Embedded Signup may be repeated for each number; the platform app's config must allow repeat onboarding. Coexistence 24-hour history sync is per number.
- **Reconnect/token expiry:** each number's status and expiry are independent. Reconnecting one number (same `phoneNumberId`) refreshes only that row; other numbers stay live. Check per-number status; avoid one dead token marking all numbers failed.

### 4.3 Per-inbox UX model

- `/workspace/inbox` gets a **number switcher** in the conversation-list pane (dropdown on mobile, pill/dropdown header on desktop) listing each connected number: label (or verified name / display number), display phone number, status dot, and unread badge. Disconnected numbers are shown only on the management screen by default, not as active inbox choices.
- Selecting a number sets the inbox scope for: conversation list, summary/unread counts, contact search, starting a new chat, and templates shown in the composer. The selected number is reflected in the URL query so refresh/bookmark keeps the inbox (use `?accountId=<accountId>`; keep existing `?conversation=` and `?contactId=` working). If absent, resolve to the default live number; remember last choice per workspace only as a convenience.
- The thread header shows which number the conversation is on. The composer sends using that thread's account implicitly (the API already does this).
- On the management screen `/workspace/whatsapp`: list all numbers as cards (label, display number, verified name, WABA id, status, default badge, token expiry, source). Owner sees "Add WhatsApp number", per-number reconnect/check/rename/make default/disconnect and connection details; non-owners see a read-only list and status. The existing wizard/panels can be reused per selected account.
- Empty states: no numbers → "Connect your first WhatsApp number"; selected number disconnected mid-session → inline notice and fallback to another live number or empty state.

---

## 5. API contract to build (no code here, contract only)

All routes are under the existing authenticated workspace context; caller's workspace is derived from the JWT via `workspaces.primaryFor`. Existing routes remain backward compatible and operate on the default number unless an account id is supplied.

### 5.1 WhatsApp number management

| Method & path | Role | Purpose |
|---|---|---|
| `GET /v1/whatsapp/accounts` | any workspace member with whatsapp/inbox access | List all numbers with safe public fields: `id` (account id used everywhere as `accountId`), `label`, `isDefault`, `phoneNumberId`, `displayPhoneNumber`, `verifiedName`, `businessAccountId`, `businessName`, `status`, `source`, `qualityRating`, `tokenExpiresAt`, `lastVerifiedAt`, `lastEventAt`, `onBizApp`, `sync`, `failureReason`. Never include token/verify/secret values for non-owners; no `verifyTokenCipher` hints that leak credentials to members. |
| `GET /v1/whatsapp/accounts/:id/connection` | OWNER | Per-number connection payload equivalent to current `GET /connection` (account, stage, callbackUrl, webhook facts incl. verify token for manual rows). |
| `PATCH /v1/whatsapp/accounts/:id` | OWNER | Rename label (trimmed, 1–60 chars; empty clears to null). Update both `WhatsAppAccount.label` and its `ChannelAccount.label` for consistency. |
| `POST /v1/whatsapp/accounts/:id/default` | OWNER | Make this live number the workspace default. Transactional: clear current default, set this one; reject `DISCONNECTED` (409/400 with clear sentence). |
| `POST /v1/whatsapp/accounts/:id/check` | OWNER | Re-check this number against Meta (replaces `POST /check` default-only for targeted use). Returns status for this number and updates only this row. |
| `POST /v1/whatsapp/accounts/:id/sync` | OWNER | Coexistence sync retry for this number only. |
| `GET /v1/whatsapp/accounts/:id/profile` | member | Business profile for this number (Graph live read with fallback to stored facts), same payload shape as current profile. |
| `DELETE /v1/whatsapp/accounts/:id` | OWNER | Soft-disconnect this specific number; preserve history; clear credentials; promote default if needed; other numbers untouched. |
| Existing `POST /v1/whatsapp/embedded-signup` | OWNER | Keep route. Adds or refreshes the number in caller's workspace. If `phoneNumberId` missing and WABA has multiple numbers: do not guess — return 409/422 with code `NUMBER_CHOICE_REQUIRED` and the list of selectable numbers (ids + display numbers), or accept a follow-up selection field; frontend shows picker and resubmits. If number belongs to another workspace: 409 `NUMBER_TAKEN`. Existing number in same workspace: refresh credentials without duplicating; preserve label, default, and history. |
| Existing `POST /v1/whatsapp/connect` | OWNER | Manual fallback; already creates another row for a new `phoneNumberId`; keep. |
| Existing `GET /v1/whatsapp/connection`, `GET /v1/whatsapp/status`, `POST /v1/whatsapp/check`, `DELETE /v1/whatsapp/connection`, `POST /v1/whatsapp/verify-token/rotate`, `GET /v1/whatsapp/profile` | as today | Preserve behavior against the default number for backward compatibility. Extend `status` (or add a companion) to report aggregate health + per-number list so the sidebar dot reflects "any live" / count. |
| QR code routes `/v1/whatsapp/qr-codes…` | as today | Accept optional `accountId` query/body; absent = default. Verify account belongs to workspace; use that row's token/graphVersion for Graph calls; Meta QR codes are per phone number. |

### 5.2 Inbox routes

| Method & path | Change |
|---|---|
| `GET /v1/inbox/numbers` (new) | Inbox switcher payload: for each non-disconnected number in workspace — `accountId`, `label`, `displayPhoneNumber`, `verifiedName`, `isDefault`, `live` (webhook verified), `unread`, counts by status (open/pending/closed/total). Optionally include disconnected with status if management UI needs it. |
| `GET /v1/inbox/summary?accountId=` | Accept optional `accountId`. With id: channel + counts + unread scoped to that account only. Without id: current behavior (default channel, workspace-wide counts) kept for compatibility. |
| `GET /v1/inbox/conversations` | Already supports `accountId`; keep and validate ownership (foreign/invalid UUID → 400/404 consistent with existing `Unknown number filter`). |
| `GET /v1/inbox/conversations/:id/messages` | `ConversationView` gains safe account summary: `account: { id, label, displayPhoneNumber, verifiedName }` (select via relation) so the thread header and any grouped views can show the number. |
| `GET /v1/inbox/contacts` | Accept optional `accountId`; look up existing thread on that account; absent = default (current behavior). |
| `POST /v1/inbox/conversations` | Accept optional `accountId` in DTO; start chat on that number; absent = default. Validate account belongs to workspace and is not disconnected. |
| Send routes | Already use the conversation's own account; add regression tests proving two numbers send with their own tokens. |

### 5.3 Other modules

- **Templates:** add `businessAccountId` (WABA) scope to `MessageTemplate`; list/sync/create accept/select account (or WABA); template picker filters to the active conversation's/campaign sender's WABA; sending validates template WABA matches the sender account's WABA.
- **Campaigns:** create/update DTO accepts optional `whatsappAccountId`; form shows Sender number picker (default preselected) and filters templates to that WABA; engine continues to pin. Existing campaigns with null stay pinned on first send.
- **Analytics:** list endpoints accept optional `accountId`; dashboard/report filter defaults to default number (or "All numbers" if easy, but not required); sync handles all numbers independently.
- **Agents / Chatbot:** verify agent creation/editing exposes number picker; verify AI reply worker and bot cards operate on the conversation's account only; no cross-number token use.
- **Pricing/FAQ:** update "one WhatsApp number" claim per D1 decision, and add a short FAQ line explaining multiple numbers/inboxes and that each number is a separate inbox.

---

## 6. Step-by-step implementation plan

Work in this order. After each phase, run the listed verification and report results. Stop for approval before schema migrations on live DB, before committing/pushing, and before deploying.

### Phase 0 — Discover and confirm decisions (no code)

1. Read and confirm the current behavior in:
   - Backend: `Backend/prisma/schema.prisma`, `Backend/src/whatsapp/whatsapp.controller.ts`, `whatsapp.service.ts`, `default-account.ts`, `whatsapp-webhook.service.ts`, `meta-rate-limit.ts`, `Backend/src/inbox/inbox.controller.ts`, `inbox.service.ts`, `inbox.view.ts`, `inbox.sender.ts`, `dto/list-conversations.dto.ts`, `Backend/src/templates/templates.service.ts`, `Backend/src/campaigns/campaigns.service.ts`, `campaigns.engine.ts`, `Backend/src/analytics/analytics.service.ts`, `analytics.sync.ts`, `analytics.report.ts`, `Backend/src/agents/agents.service.ts`.
   - Frontend: `frontend/src/features/whatsapp/components/*`, `frontend/src/features/inbox/components/inbox-view.tsx`, `frontend/src/features/inbox/api.ts`, `frontend/src/app/(app)/workspace/inbox/page.tsx`, `frontend/src/app/(app)/workspace/whatsapp/page.tsx`, `frontend/src/hooks/use-whatsapp-status.ts`, `frontend/src/lib/api/whatsapp-status.ts`, `frontend/src/features/templates/*`, `frontend/src/features/campaigns/components/campaign-form.tsx`, `frontend/src/components/marketing/pricing.tsx`.
2. Check migration status read-only (which of `0016`, `0019`, `0037` are applied in the target environment) and note that `0016`/`0019` already define the multi-number schema.
3. Confirm Meta app setup: platform app env vars present, Embedded Signup config allows onboarding additional numbers/WABAs, webhook callback URL and verify token configured. Do not change Meta console.
4. Present findings and ask the owner to confirm D1–D6 (or accept the recommended defaults). Report any discrepancy between this brief and the actual code.
5. **Stop** until the owner approves the decisions and Phase 1 plan.

### Phase 1 — Schema and migration (additive only)

1. Add WABA scope to `MessageTemplate`: nullable `businessAccountId` column, relation/index, and adjust uniqueness so templates are unique per workspace + WABA + Meta id / name + language. Because Meta templates are per WABA, two WABAs in one workspace must be allowed to share a template name.
2. Backfill existing rows: set `businessAccountId` from the workspace's default `WhatsAppAccount.businessAccountId` where available; leave null only when the workspace has no account. Plan behavior for legacy null rows (treat as default WABA; hide when no match, or show only for default account).
3. If D1 requires it, add the number-limit source (prefer a small central helper/config over a new table until prices are confirmed).
4. Do not add new columns for fields that already exist (multi-number on `WhatsAppAccount`, `label`, `isDefault`, `Campaign.whatsappAccountId`, `Agent.channelAccountId`, analytics `whatsappAccountId` are already present).
5. Author the Prisma migration and validate locally (`prisma validate`, `prisma generate`, diff review). **Do not apply to production without explicit approval.**
6. Update backend tests that construct templates/expect single-account assumptions.

Verification: Prisma validate/generate; backend typecheck; affected template tests updated; report migration SQL summary (not full code dump).

### Phase 2 — Backend number management API

1. In `whatsapp.service.ts`, add an account-context resolver that loads a row by `id` **and** `workspaceId` (404 when missing/foreign, 409/400 when disconnected for live-only actions). Use it in every new method.
2. Add service methods: list accounts (safe public fields), per-account connection, rename label (sync `ChannelAccount.label`), set default (transactional swap respecting partial unique index), per-account check, per-account coexistence sync, per-account profile, per-account disconnect (soft, promote default), per-account verify-token rotate if manual.
3. Add controller routes and DTOs in `whatsapp.controller.ts` / `dto/`. Keep all new mutating routes `@Roles("OWNER")`; keep list/profile read access for members. Ensure `GET /accounts` never exposes verify tokens or secret hints to non-owners; return `accountId` (the `WhatsAppAccount.id` / `ChannelAccount.id`, which are the same value) as the canonical inbox identifier.
4. Refactor existing default-only methods to delegate to the new account-scoped ones using `defaultAccount`, keeping current response shapes and behavior.
5. Extend `status` (or add `GET /v1/whatsapp/accounts/status`) to expose per-number status plus aggregate (`state` remains backward compatible; add `accounts` array / count). Keep sidebar contract working.
6. Ensure `graphTarget`/QR code methods accept an optional account id and scope Graph calls to that account's credentials.
7. Tests (existing harness style under `Backend/src/**/*.test.ts`): list shows multiple numbers; foreign id rejected; rename; set default swaps atomically and rejects disconnected; disconnect specific leaves others live and promotes default; per-account check only touches one row; tokens never leak in list for members; `heldNumber` 409 still holds.

Verification: `Backend` `npm run typecheck` and `npm test` (or the repo's compiled Node test harness) green.

### Phase 3 — Embedded Signup multi-number connectivity (backend + wizard)

1. Confirm/rework `connectEmbedded`:
   - Always target caller workspace from JWT; never trust body workspace.
   - Resolve `phoneNumberId` from Meta event; when absent (coexistence/business-account-only finish) list WABA numbers: one → use it; many → return a structured `NUMBER_CHOICE_REQUIRED` response with selectable numbers (never guess); zero → clear sentence.
   - If the resolved number belongs to another workspace → 409 `NUMBER_TAKEN`; same workspace → update existing row (keep id, label, isDefault, history, disconnected revival).
   - New number in same workspace → insert second row with `isDefault=false`; `ChannelAccount` create; `ensureSubscribed` per WABA; token expiry per row; coexistence sync started per row; `source=EMBEDDED_SIGNUP`.
   - Return the created/updated account including `accountId` (id), `label`, `isDefault`.
   - Support a selection input for the multi-number WABA case (e.g., selected `phoneNumberId` after `NUMBER_CHOICE_REQUIRED`) and throttle/circuit-breaker behavior per WABA/account (review `meta-rate-limit.ts` so one throttled WABA does not block unrelated numbers and vice versa).
2. Update frontend `whatsapp/components/api.ts` types and `embedded-signup.tsx` to handle `NUMBER_CHOICE_REQUIRED`: present the list of numbers from Meta and resubmit with chosen number; show `NUMBER_TAKEN` clearly; after success emit the new/updated account id.
3. Add tests: second number creates second row and keeps first; reconnect same number doesn't duplicate; coexistence single-number works; coexistence multi-number demands selection; cross-workspace number 409; subscription and expiry stored per account.

Verification: backend typecheck/tests; frontend tsc; pure helper tests if any.

### Phase 4 — Inbox backend per-number scoping

1. Add `GET /v1/inbox/numbers` (in `inbox.controller.ts` / `inbox.service.ts`) returning each live number with inbox stats; use a single grouped query for unread/status counts to avoid N+1.
2. Extend `summary` to accept optional `accountId`: validate ownership, scope counts/unread to that account, return that account's channel facts. Keep existing no-param behavior unchanged.
3. Extend `ConversationView` and its select to include safe account fields (`account: { id, label, displayPhoneNumber, verifiedName }`) so every conversation knows its number.
4. Extend `contacts` and `startConversation` DTO/service to accept optional `accountId`; default behavior unchanged; validate account belongs to workspace and is live.
5. Verify sends/templates/AI/lead alerts use conversation account (read `inbox.sender.ts`, agent worker, `crm/lead.alerts.ts`); add regression tests where two accounts exist and sending uses the conversation's account token.
6. Tests: `numbers` endpoint counts; `summary` per account; list filter per account isolation; foreign accountId 404/400; startConversation on chosen account; same contact on two accounts creates two threads; agent queue unchanged.

Verification: backend typecheck/tests.

### Phase 5 — Inbox frontend with number switcher

1. Update `frontend/src/features/inbox/api.ts`: add `numbers` endpoint client and types (`InboxNumber`, `accountId` in filters, `account` in `Conversation`, `accountId` in start/contacts inputs).
2. Update `frontend/src/app/(app)/workspace/inbox/page.tsx` and `InboxView`:
   - Read `accountId` from search params (alongside existing `conversation`, `contactId`), pass to `InboxView`.
   - On load, fetch numbers list + summary; resolve selected account: URL param if valid/live, else remembered id if valid/live, else default, else first live, else null.
   - Add a compact switcher in the list pane header: number label/display, status dot, unread badge; disabled/neutral state while loading; dropdown on mobile/pills on desktop consistent with existing design tokens. Include an "Add number" entry for owners linking to `/workspace/whatsapp`.
   - On switch: update URL query (`accountId`), refetch summary + conversations + contacts for that account, reset/keep thread safely (if current conversation doesn't belong to selected number, clear open thread; if it does, keep it), reset pagination/cursor, preserve other filters.
   - Pass accountId to `fetchConversations`, `fetchContacts`/address-book search, and `startConversation` (so "new chat" uses selected number). Show selected number in thread header via `conversation.account`.
   - Handle no numbers (existing empty state updated to mention owner can connect multiple numbers), disconnected selected number fallback, and per-number unread badges.
3. Keep pure selection/resolution logic in a testable helper and add `frontend/tests/*.test.mjs` tests (resolution precedence, URL handling, fallback when account disappears).
4. Run `node node_modules/typescript/bin/tsc -p tsconfig.json --noEmit`, `npm test`, ESLint on changed files; run `npm run build` when routes/types change.

Verification: tsc, frontend tests, lint, screenshots/manual check described in Phase 9.

### Phase 6 — WhatsApp management screen frontend

1. Rework `/workspace/whatsapp` (`WhatsAppPanel`, `WhatsAppConnection`) into a **numbers list** view:
   - Non-owner: read-only cards for each number (label, number, verified name, WABA id, status dot, live/receiving, default badge, token expiry) with existing "Managed by the owner" note.
   - Owner: cards plus primary "Add WhatsApp number" button (Embedded Signup), per-number actions (Rename, Make default, Check again, Reconnect, Disconnect, view connection details/callback URL/verify token for manual rows), and empty state.
   - Reuse existing panels (`EmbeddedSignup`, `ConnectForm`, `LivePanel`, `ErrorPanel`, `WaitingPanel`, `WebhookPanel`) by passing an explicit `accountId`/account target instead of assuming default. Only the selected number's card opens its wizard/details.
   - Change misleading "Replace this connection" copy: when reconnecting the same number show refresh/reconnect wording; adding another number is an additive action. If the Meta dialog returns an already-connected number from this workspace, treat as refresh; from another workspace, show `NUMBER_TAKEN`.
   - After add/connect/disconnect/rename/make-default, refresh the list and notify sidebar status (`notifyWhatsAppStatus`).
2. Update `useWhatsAppStatus` / `whatsapp-status.ts` if aggregate shape changes; sidebar dot should be live when at least one number is live (with optional count in tooltip), and no-number state still says connect.
3. Add/extend pure helper tests if list/sorting/resolution logic is extracted.

Verification: frontend tsc/lint/tests; manual review.

### Phase 7 — Scope the remaining modules to the selected/bound number

1. **Templates (WABA scope):**
   - Backend: extend `templates.service.ts` and controller to accept optional `accountId`; resolve WABA from account (or default); sync from that WABA's `businessAccountId` via that account's token; list returns templates for that WABA; create/submit uses selected account's WABA/token and stores `businessAccountId`. Template status webhook events match WABA and update all rows in that workspace+WABA.
   - Frontend: template screens show number/WABA context; inbox composer template picker filters to active conversation account's WABA; campaign form template options filter to sender account's WABA.
   - Backfill/migration compatibility: existing null-WABA rows treated as default account's WABA until re-synced.
2. **Campaigns:** add optional `whatsappAccountId` to campaign create/update; campaign form adds Sender dropdown (live numbers, default preselected) and filters template picker by sender WABA; list/detail show sending number; backend validates account belongs to workspace/live and template matches WABA; engine pinning unchanged.
3. **QR codes:** add number selector on QR codes screen; API accepts `accountId`; Graph calls use that account; list per number.
4. **Business profile:** per-number Meta profile card on WhatsApp screen/profile; API accepts `accountId`. Keep workspace business profile (company name, timezone, support number) workspace-scoped.
5. **Analytics:** add optional `accountId` to analytics/report endpoints and a number selector on analytics screen (default account or all where already supported); sync remains per account with independent failures; ensure `analytics.sync.ts` does not let one account's error abort others.
6. **Agents/chatbot:** verify `channelAccountId` binding surfaces number picker in AI assistant UI; verify auto-reply worker sends via conversation's account and uses only the agent bound to that channel; add tests if missing.
7. **Overview/dashboard/sidebar:** show connected numbers count/health (e.g., "2 numbers connected, 1 live"); replace single-number copy where the workspace may have several.
8. **Pricing/FAQ/plan limits:** update marketing copy per D1; if limits confirmed, enforce server-side on add-number before/after Meta validation with a clear plan-limit error; never rely on frontend hiding only.
9. **Other consumers:** verify `qr-codes-view.tsx`, `dashboard-board.tsx`, `analytics-view.tsx`, `templates-view.tsx`, `campaigns` copy and empty states; `number-move.service.ts` remains single-AOTMS-number behavior unless asked to change.

Verification after each sub-area: backend typecheck/tests; frontend tsc/tests/lint.

### Phase 8 — Tests, manual Meta verification, rollout

1. **Automated:**
   - Backend: add/update harness tests for accounts list/rename/default/disconnect/check, embedded multi-number & coexistence selection, inbox numbers/summary/start/contacts with accountId, template WABA scope, campaign sender/template validation, analytics account filter. Run `npm run typecheck` and `npm test` in `Backend`.
   - Frontend: selection/URL helpers tests in `frontend/tests`; run `npm test`, tsc, ESLint on changed files, and `npm run build` (routes/types).
2. **Manual Meta test (only after owner approval; no real customer sends without approval):**
   - Connect Number 1 via Embedded Signup on a clean/test workspace; verify live.
   - Add Number 2 via Embedded Signup (same workspace); verify list shows both, Number 1 remains live and default unchanged.
   - Send a test message to Number 1 and one to Number 2; verify each lands only in its own inbox and thread header shows the correct number.
   - Reply from each inbox; verify the customer receives from the matching number.
   - Same customer sends to both numbers → two threads, one contact.
   - Disconnect Number 2 → Number 1 stays live; reconnect Number 2 → history returns.
   - Try connecting a number owned by another workspace → clear `NUMBER_TAKEN` error.
   - Verify template picker/campaign sender/QR code/profile/analytics respect selected number.
   - Verify non-owner cannot see management actions and API returns 403 on mutations.
3. **Rollout:**
   - Migration is additive; apply only with explicit approval; take a backup/verify rollback plan.
   - Backward compatibility check: existing single-number workspace and existing legacy routes/UI bookmarks keep working.
   - Report changed files, migration name, test results, and any known limitations honestly.

---

## 7. Edge cases and guardrails checklist

- [ ] Same number connected in two workspaces → `409 NUMBER_TAKEN`, nothing written.
- [ ] Reconnect same number in same workspace → update same row/id; label/default/history preserved; no duplicate threads.
- [ ] Add second number → first number's token, status, default flag, conversations and campaigns unchanged.
- [ ] Disconnect default with other live numbers → oldest live promoted; disconnect last live → workspace has no channel, inbox empty state, campaigns stop with existing "no channel" reason.
- [ ] Disconnected number keeps threads/assets but is excluded from send paths and default resolution; reconnecting revives it.
- [ ] Coexistence finish returns only WABA id: one number → auto; multiple → explicit picker (`NUMBER_CHOICE_REQUIRED`), never guess.
- [ ] Webhook: template status / account update events carry WABA id, not phone id; don't drop them; when multiple workspace rows share one WABA, apply to the right scope without duplicating rows or cross-account writes.
- [ ] Webhook for unknown/disconnected number → ignored safely with log, no 500 to Meta.
- [ ] Platform app signature vs manual row secret both still accepted; Embedded Signup rows have `appSecretCipher=null`.
- [ ] Token expiry / error 190 status is per number; reconnecting one number doesn't mark another failed.
- [ ] Rate limit #80008 and circuit breaker are scoped so one WABA's cooldown doesn't silently break other numbers; check existing `meta-rate-limit` module behavior.
- [ ] Foreign `accountId` in any query/body returns 404/400 without leaking whether another workspace owns it.
- [ ] Tokens/secrets never leaked in list endpoints or non-owner responses; only owner connection route returns verify token; tokens remain AES-256-GCM encrypted at rest.
- [ ] New number's Meta subscription is ensured; coexistence sync starts only for `onBizApp` numbers.
- [ ] Template WABA mismatch is rejected before sending to Meta; campaigns/templates/QR/profile/analytics never silently use another number's credentials.
- [ ] Deleting/disconnecting a number does not erase campaigns/messages/analytics history.
- [ ] UI: switching inbox while a thread is open cannot send from the wrong number; composer always uses open conversation's account.
- [ ] Pricing/FAQ no longer claims one number per plan once multiple numbers are enabled.
- [ ] All existing tests for single-number behavior still pass; update only tests whose assumptions intentionally changed.

---

## 8. Definition of Done

1. An owner can connect a first number and then add a second/third number via Embedded Signup from `/workspace/whatsapp`, with clear per-number cards and no accidental replacement of the existing connection.
2. Each connected number appears as its own inbox in `/workspace/inbox`; messages are stored in and displayed from the correct inbox only; replies send from that inbox's number; unread counts and empty/loading/error states are per number.
3. Same contact on two numbers yields two threads; one contact record remains in the workspace address book.
4. Disconnect/reconnect/default/rename/check works per number; one number's failure or disconnect never takes down another; default promotion is deterministic and transactional.
5. Templates are WABA-scoped; campaigns let the sender pick a number and validate template compatibility; QR codes, business profile and analytics honor the selected number; agents/chatbots remain correctly bound per number.
6. Existing single-number workspaces and all legacy routes behave exactly as before; foreign workspace access is blocked; secrets stay server-side.
7. Backend typecheck + tests pass; frontend tests, tsc, lint on touched files, and `npm run build` pass; manual Meta verification checklist completed or explicitly deferred in the report; pricing/FAQ copy matches the confirmed plan decision.
8. Work is committed only after owner approval, using a conventional commit message; no production migration/deploy without separate explicit approval.

---

## 9. Kickoff prompt (what to send the agent after reviewing this file)

> Read `master prompt multiple inbox.md` in this repository and implement the feature exactly as described. Start with Phase 0: inspect the current code and migration state, then report your findings and the Phase 0 decisions you need (D1–D6) before writing any code. After approval, proceed phase by phase, running the listed tests and reporting results. Do not apply migrations to production, deploy, commit, push, or send real customer WhatsApp messages without explicit approval. Use Meta Embedded Signup for every additional number and keep each number bound to its own inbox.
