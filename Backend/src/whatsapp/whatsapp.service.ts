import { randomBytes } from "node:crypto";

import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Prisma, WhatsAppStatus } from "@prisma/client";

import type { AuthClaims } from "../auth/auth.types";
import { SecretBox } from "../common/crypto/secret-box";
import { PrismaService } from "../prisma/prisma.service";
import { WorkspacesService } from "../workspaces/workspaces.service";
import { CoexistenceStarter } from "./coexistence.starter";
import { defaultAccount } from "./default-account";
import type { ConnectWhatsAppDto } from "./dto/connect-whatsapp.dto";
import type { EmbeddedSignupDto } from "./dto/embedded-signup.dto";
import type { CreateQrCodeDto, UpdateQrCodeDto } from "./dto/qr-code.dto";
import type { RenameAccountDto } from "./dto/rename-account.dto";
import { maxNumbersPerWorkspace } from "./number-limit";
import {
  MetaGraph,
  MetaRequestError,
  MetaShapeError,
  MetaTransportError,
  type BusinessDetails,
  type BusinessPhoneNumber,
  type BusinessProfileDetails,
  type PhoneNumberDetails,
  type QrCodeDetails,
} from "./meta-graph";
import { MetaRateLimitService } from "./meta-rate-limit";

export type CheckKey =
  | "accessToken"
  | "phoneNumberId"
  | "appId"
  | "appSecret"
  | "graphVersion"
  | "businessAccountId"
  | "verifyToken"
  | "subscription";

export type CheckState = "ok" | "failed" | "skipped";

export interface CheckResult {
  key: CheckKey;
  label: string;
  state: CheckState;
  /** Always written for a human: the toast and the panel show this verbatim. */
  detail: string;
}

import type {
  ConnectionState,
  ConnectionStage,
} from "../common/channels/connection.types";

// Re-exported so every existing `import { ConnectionStage } from
// "./whatsapp.service"` keeps working. The re-export alone does not bind the
// names in this file, which is why the import above sits beside it.
export type { ConnectionState, ConnectionStage };

export interface WebhookFacts {
  /** What to paste into Meta, or null when the API has no public URL set. */
  callbackUrl: string | null;
  /** Set by Meta's GET handshake. */
  verifiedAt: string | null;
  lastEventAt: string | null;
  eventCount: number;
  /** Ours, and only useful inside Meta — so it is shown in full by design. */
  verifyToken: string | null;
  /**
   * The last GET this workspace's token answered, and the last that matched no
   * workspace at all. Together they separate "Meta never called" from "Meta
   * called with an older token" — two states the screen used to report as one
   * silence.
   */
  lastAttemptAt: string | null;
  lastUnmatchedAt: string | null;
  /** Last four characters of that stranger's token, to compare with ours. */
  lastUnmatchedHint: string | null;
}

/**
 * What the handshake trace can say about one connection, spread into the
 * public webhook facts so a screen reads one object rather than two shapes of
 * the same truth. Empty when the account has no trace to read.
 */
interface HandshakeTrace {
  lastAttemptAt: string | null;
  lastUnmatchedAt: string | null;
  lastUnmatchedHint: string | null;
}

const NO_TRACE: HandshakeTrace = {
  lastAttemptAt: null,
  lastUnmatchedAt: null,
  lastUnmatchedHint: null,
};

/**
 * What the connection screen knows about the 24-hour synchronisation.
 *
 * Computed from the stamps rather than stored as a status, because "requested
 * but not finished" is a real state that no single timestamp names.
 */
export interface CoexistenceSyncView {
  /** False means the card is absent: the number has no business-app data. */
  onBizApp: boolean;
  /** When Meta accepted the history request; null means it was never asked. */
  requestedAt: string | null;
  /** Meta's own id, which its support asks for. Not a webhook key. */
  requestId: string | null;
  doneAt: string | null;
  /** Meta's sentence: a refusal, a decline, a dead token. */
  error: string | null;
  /** True only while something is still unrequested and the window is open. */
  retryAllowed: boolean;
}

export interface PublicAccount {
  id: string;
  /** Same value as `id`; the inbox and conversation APIs call it accountId. */
  accountId: string;
  phoneNumberId: string;
  /** What the workspace calls this number; null means the screen shows digits. */
  label: string | null;
  /** The number readers that name none resolve to. At most one is true. */
  isDefault: boolean;
  businessAccountId: string;
  graphVersion: string;
  /**
   * The Meta app that issued the token. Shown in full: it is not a secret, and
   * it is the one value a customer has to correct when image uploads fail.
   */
  appId: string | null;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  qualityRating: string | null;
  businessName: string | null;
  status: string;
  /** Which path created this row; the detail panel words itself by it. */
  source: string;
  /** True when the number is also in use in the WhatsApp Business app. */
  onBizApp: boolean;
  /** The 24-hour synchronisation, in the shape the screen reads. */
  sync: CoexistenceSyncView;
  /** When the business token lapses, ISO-formatted. Null means never or unknown. */
  tokenExpiresAt: string | null;
  lastVerifiedAt: string | null;
  lastCheckAt: string | null;
  failureReason: string | null;
  accessTokenHint: string;
  verifyTokenHint: string;
  appSecretHint: string | null;
  webhook: WebhookFacts;
}

export interface ConnectResult {
  ok: boolean;
  summary: string;
  checks: CheckResult[];
  account: PublicAccount | null;
}

/**
 * What the browser needs to launch Meta's dialog. `enabled` is false until the
 * operator's platform app exists in the API's environment; the screen then
 * leads with the manual path instead.
 */
export interface SignupConfigPayload {
  enabled: boolean;
  appId: string | null;
  configId: string | null;
  graphVersion: string;
}

export interface EmbeddedConnectResult {
  account: PublicAccount;
  summary: string;
}

/** The env values the one-click dialog cannot run without. */
interface PlatformApp {
  appId: string;
  appSecret: string;
  configId: string;
}

export interface ConnectionPayload {
  account: PublicAccount | null;
  stage: ConnectionStage;
  callbackUrl: string | null;
}

export interface StatusNumber {
  id: string;
  accountId: string;
  label: string | null;
  isDefault: boolean;
  phoneNumberId: string;
  businessAccountId: string;
  /** Meta's pretty form, e.g. "+91 90000 12345". */
  display: string | null;
  businessName: string | null;
  verifiedName: string | null;
  quality: string | null;
  /** Meta's handshake — or the subscription one-click setup takes — landed. */
  receiving: boolean;
  /** When the business token lapses. Null means never-expiring or unknown. */
  tokenExpiresAt: string | null;
}

export interface StatusPayload {
  state: ConnectionState;
  /** Only meaningful for `error`: the sentence the dot's tooltip shows. */
  reason: string | null;
  /**
   * Filled whenever a number is stored, so the Overview can name the channel
   * without also asking for the whole connection. Null while there is none.
   */
  number: StatusNumber | null;
  /** Every live number, for the aggregate sidebar dot and selectors. */
  accounts: StatusNumber[];
  /** How many live numbers the workspace holds. */
  count: number;
  /** How many of those are currently receiving. */
  liveCount: number;
}

/** Safe public facts about one number — never a token, hint or verify secret. */
export interface AccountSummary {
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
  source: string;
  qualityRating: string | null;
  tokenExpiresAt: string | null;
  lastVerifiedAt: string | null;
  lastEventAt: string | null;
  /** The same proof `StatusNumber.receiving` carries: handshake or a delivery. */
  receiving: boolean;
  onBizApp: boolean;
  sync: CoexistenceSyncView;
  failureReason: string | null;
}

export interface AccountListPayload {
  accounts: AccountSummary[];
  count: number;
  defaultAccountId: string | null;
}

/**
 * What a customer sees when they open the chat. Three of these live on the
 * phone node and are therefore already stored; the rest exist only on the
 * profile edge and are read live, because there is no column for them.
 */
export interface BusinessProfileFacts {
  verifiedName: string | null;
  displayPhoneNumber: string | null;
  qualityRating: string | null;
  about: string | null;
  address: string | null;
  description: string | null;
  email: string | null;
  websites: string[];
  /** Meta's category, e.g. `RETAIL`. */
  vertical: string | null;
  pictureUrl: string | null;
}

export interface BusinessProfilePayload {
  /** False means no number is stored, so there is nothing to show. */
  connected: boolean;
  /** True only when the facts came from Meta on this request. */
  live: boolean;
  /** Why the live read is missing. The stored facts are still returned. */
  problem: string | null;
  profile: BusinessProfileFacts | null;
}

/** One QR code or short link, flattened to what a screen can render. */
export interface QrCodeFacts {
  code: string;
  prefilledMessage: string;
  /** `https://wa.me/message/{code}` — what goes on a poster or a bio. */
  shortLink: string;
  /** Meta's CDN rendering. Null on an update reply, which omits it. */
  imageUrl: string | null;
}

export interface QrCodeListPayload {
  /** False means no number is stored, so the page asks for a connection. */
  connected: boolean;
  /** Meta's ceiling per number, so the page can state a denominator. */
  limit: number;
  codes: QrCodeFacts[];
}

/**
 * Meta's documented ceiling per business phone number. Repeated here so the
 * page can say "3 of 2,000" instead of inventing its own limit.
 */
const QR_LIMIT = 2_000;

/** `whatsapp_accounts.id` is a Postgres uuid; anything else would raise P2023. */
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** How long the number picker may sit open before the owner starts again. */
const SELECTION_TTL_MS = 15 * 60_000;

/**
 * Sealed continuation state for a multi-number choice. Carries the already
 * exchanged token so the spent single-use signup code is never replayed.
 */
interface SelectionPayload {
  v: 1;
  workspaceId: string;
  wabaId: string;
  version: string;
  token: string;
  numbers: string[];
  exp: number;
}

/** The inputs, in the order the form asks for them. */
const FORM_ORDER: CheckKey[] = [
  "accessToken",
  "phoneNumberId",
  "appId",
  "appSecret",
  "graphVersion",
  "businessAccountId",
];

/** The verify token is generated, so it is reported last rather than asked for. */
const CHECK_ORDER: CheckKey[] = [...FORM_ORDER, "verifyToken", "subscription"];

/**
 * Checks that report on the setup rather than on an input. None of them can
 * refuse a connection: the credentials themselves are already proven by Graph,
 * and a refusal here is a warning the customer acts on, not a failed save.
 */
const ADVISORY: ReadonlySet<CheckKey> = new Set<CheckKey>([
  "appId",
  "appSecret",
  "verifyToken",
  "subscription",
]);

const LABELS: Record<CheckKey, string> = {
  accessToken: "Access token",
  phoneNumberId: "Phone number ID",
  appId: "App ID",
  appSecret: "App secret",
  graphVersion: "Graph version",
  businessAccountId: "Whatsapp Account ID",
  verifyToken: "Verify token",
  subscription: "Webhook subscription",
};

const UNREADABLE_SECRET =
  "The stored credentials can no longer be decrypted — the encryption key changed. Reconnect.";

/** Why a one-click connection needs nothing pasted into Meta's console. */
const DIRECT_DELIVERY =
  "Meta delivers events here directly — there is nothing to paste into Meta's console.";

/**
 * Everything the API discloses about a stored row. The cipher columns stay
 * server-side; what leaves is a last-four hint, which is enough for a human to
 * recognise which token is installed and useless to anyone else.
 */
const ACCOUNT_SELECT = {
  /// Never disclosed; selected so the handshake trace can be looked up by it.
  id: true,
  label: true,
  isDefault: true,
  phoneNumberId: true,
  businessAccountId: true,
  graphVersion: true,
  appId: true,
  displayPhoneNumber: true,
  verifiedName: true,
  qualityRating: true,
  businessName: true,
  status: true,
  source: true,
  onBizApp: true,
  stateSyncAt: true,
  stateSyncRequestId: true,
  historySyncAt: true,
  historySyncRequestId: true,
  historySyncDoneAt: true,
  historySyncError: true,
  lastVerifiedAt: true,
  lastCheckAt: true,
  tokenExpiresAt: true,
  failureReason: true,
  webhookVerifiedAt: true,
  lastEventAt: true,
  eventCount: true,
  accessTokenCipher: true,
  verifyTokenCipher: true,
  appSecretCipher: true,
} satisfies Prisma.WhatsAppAccountSelect;

type AccountRow = Prisma.WhatsAppAccountGetPayload<{ select: typeof ACCOUNT_SELECT }>;

/** What a sync retry reads: the two request stamps and the window's anchor. */
const SYNC_SELECT = {
  id: true,
  phoneNumberId: true,
  graphVersion: true,
  accessTokenCipher: true,
  onBizApp: true,
  stateSyncAt: true,
  historySyncAt: true,
  historySyncRequestId: true,
  historySyncDoneAt: true,
  historySyncError: true,
  lastVerifiedAt: true,
} satisfies Prisma.WhatsAppAccountSelect;

type SyncRow = Prisma.WhatsAppAccountGetPayload<{ select: typeof SYNC_SELECT }>;

/** The subset the status path needs; a page load should not read secrets. */
const STATUS_SELECT = {
  id: true,
  label: true,
  isDefault: true,
  phoneNumberId: true,
  businessAccountId: true,
  graphVersion: true,
  displayPhoneNumber: true,
  verifiedName: true,
  qualityRating: true,
  businessName: true,
  status: true,
  failureReason: true,
  tokenExpiresAt: true,
  webhookVerifiedAt: true,
  lastEventAt: true,
  lastCheckAt: true,
  accessTokenCipher: true,
} satisfies Prisma.WhatsAppAccountSelect;

type StatusRow = Prisma.WhatsAppAccountGetPayload<{ select: typeof STATUS_SELECT }>;

/** Only what the profile card needs; the cipher column never leaves the API. */
const PROFILE_SELECT = {
  phoneNumberId: true,
  graphVersion: true,
  displayPhoneNumber: true,
  verifiedName: true,
  qualityRating: true,
  status: true,
  accessTokenCipher: true,
} satisfies Prisma.WhatsAppAccountSelect;

type ProfileRow = Prisma.WhatsAppAccountGetPayload<{ select: typeof PROFILE_SELECT }>;

/** The list route's selection: public facts only, no credential ciphers at all. */
const LIST_SELECT = {
  id: true,
  label: true,
  isDefault: true,
  phoneNumberId: true,
  businessAccountId: true,
  graphVersion: true,
  displayPhoneNumber: true,
  verifiedName: true,
  qualityRating: true,
  businessName: true,
  status: true,
  source: true,
  onBizApp: true,
  stateSyncAt: true,
  stateSyncRequestId: true,
  historySyncAt: true,
  historySyncRequestId: true,
  historySyncDoneAt: true,
  historySyncError: true,
  lastVerifiedAt: true,
  lastEventAt: true,
  tokenExpiresAt: true,
  failureReason: true,
  webhookVerifiedAt: true,
  createdAt: true,
} satisfies Prisma.WhatsAppAccountSelect;

type ListRow = Prisma.WhatsAppAccountGetPayload<{ select: typeof LIST_SELECT }>;

/**
 * Which input a Meta rejection actually indicts. Separating these is the whole
 * point of the module: "invalid token" and "wrong id" need different fixes.
 */
type Blame =
  | "accessToken"
  | "expired"
  | "graphVersion"
  | "node"
  | "transport"
  | "unknown";

const ok = (detail: string): CheckResultState => ({ state: "ok", detail });
const failed = (detail: string): CheckResultState => ({ state: "failed", detail });
const skipped = (detail: string): CheckResultState => ({ state: "skipped", detail });

type CheckResultState = { state: CheckState; detail: string };

/** `wa_` + 32 hex: unmistakably ours, short enough to paste, impossible to guess. */
function generateVerifyToken(): string {
  return `wa_${randomBytes(16).toString("hex")}`;
}

@Injectable()
export class WhatsAppService {
  private readonly callbackUrl: string | null;
  private readonly statusTtlMs: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly workspaces: WorkspacesService,
    private readonly meta: MetaGraph,
    private readonly box: SecretBox,
    private readonly config: ConfigService,
    private readonly coexistence: CoexistenceStarter,
    @Optional() private readonly limits?: MetaRateLimitService,
  ) {
    this.callbackUrl = config.get<string>("WHATSAPP_WEBHOOK_PUBLIC_URL") ?? null;
    this.statusTtlMs = config.get<number>("WHATSAPP_STATUS_TTL_MS") ?? 300_000;
  }

  /**
   * Runs the Graph checks against Meta, and only writes when they all pass.
   *
   * A rejected credential must never reach the database: persisting it would
   * make the next webhook delivery fail for a reason no screen explains.
   */
  async connect(
    claims: AuthClaims,
    input: ConnectWhatsAppDto,
  ): Promise<ConnectResult> {
    // Tenant first: the account row is owned by the workspace, and `userId` is
    // kept only to record who pasted the credentials.
    const { userId, workspaceId } = await this.workspaces.primaryFor(claims);

    const version = input.graphVersion;
    const token = input.accessToken;
    const phoneId = input.phoneNumberId;
    const businessId = input.businessAccountId;

    const checks = new Map<CheckKey, CheckResultState>();
    for (const key of CHECK_ORDER) {
      checks.set(key, skipped("Not reached."));
    }

    // Neither of these can be confirmed by Graph: the app secret is only proven
    // by a signature we have not received yet, and the verify token is ours.
    // They are reported as accepted-for-format rather than faked as verified.
    //
    // The app id is reported the same way, and for a related reason: the token
    // proves which app issued it only when an upload is attempted, so a wrong
    // id would pass every Graph read here and fail at the first image. Leaving
    // it blank is allowed — a text-only template never names the app.
    checks.set(
      "appId",
      input.appId
        ? ok("Accepted — image uploads are addressed by this app.")
        : ok("Not given. Text templates work; an image header needs it."),
    );
    checks.set(
      "appSecret",
      ok("Format accepted — the first signed delivery is the real proof."),
    );
    checks.set(
      "verifyToken",
      ok("Generated for this workspace. Copy it into Meta's webhook setup."),
    );

    let phone: PhoneNumberDetails | null = null;
    let business: BusinessDetails | null = null;
    let blocker: string | null = null;

    try {
      phone = await this.meta.getPhoneNumber(version, phoneId, token);
      checks.set("accessToken", ok("Accepted by Meta Graph."));
      checks.set("graphVersion", ok(`Graph ${version} answered.`));
      checks.set("phoneNumberId", ok(describePhone(phone)));
    } catch (error) {
      const verdict = blame(error, version, phoneId);

      switch (verdict.kind) {
        // Code 100 quoting the id means Meta routed the version and accepted
        // the token; only this one id is at fault, so keep going.
        case "node":
          checks.set("accessToken", ok("Accepted by Meta Graph."));
          checks.set("graphVersion", ok(`Graph ${version} answered.`));
          checks.set("phoneNumberId", failed(verdict.detail));
          break;

        case "accessToken":
          checks.set("accessToken", failed(verdict.detail));
          checks.set(
            "graphVersion",
            skipped("Not verified — the token was rejected first."),
          );
          checks.set(
            "phoneNumberId",
            skipped("Not verified — the token was rejected first."),
          );
          blocker = "The access token was rejected, so nothing else could be checked.";
          break;

        case "graphVersion":
          checks.set("graphVersion", failed(verdict.detail));
          checks.set(
            "accessToken",
            skipped("Not verified — Meta rejected the version first."),
          );
          checks.set(
            "phoneNumberId",
            skipped("Not usable until the version is right."),
          );
          blocker = verdict.detail;
          break;

        default:
          // Transport or an unclassifiable refusal: blame no input for it.
          checks.set("accessToken", skipped(verdict.detail));
          checks.set("graphVersion", skipped("Not verified."));
          checks.set("phoneNumberId", skipped("Not verified."));
          blocker = verdict.detail;
          break;
      }
    }

    if (blocker) {
      checks.set("businessAccountId", skipped(blocker));
      checks.set("subscription", skipped(blocker));
    } else {
      try {
        business = await this.meta.getBusinessAccount(version, businessId, token);
        checks.set("businessAccountId", ok(describeBusiness(business)));
      } catch (error) {
        checks.set("businessAccountId", failed(blame(error, version, businessId).detail));
      }

      // Meta delivers an event only to apps subscribed to the account, and a
      // hand-made connection subscribes nothing by itself — so this is what
      // stops a verified callback URL from receiving zero messages.
      try {
        await this.meta.ensureSubscribed({
          version,
          businessAccountId: businessId,
          token,
        });
        checks.set(
          "subscription",
          ok("This app is subscribed to the WhatsApp account, so deliveries will arrive."),
        );
      } catch (error) {
        checks.set(
          "subscription",
          failed(
            `Meta refused the subscription: ${blame(error, version, businessId).detail}`,
          ),
        );
      }
    }

    const ordered: CheckResult[] = CHECK_ORDER.map((key) => ({
      key,
      label: LABELS[key],
      ...(checks.get(key) ?? skipped("Not checked.")),
    }));

    // An advisory failure is shown but does not refuse the connection: the
    // credentials are proven, and a warning the customer can act on is worth
    // more than a save that keeps failing after Meta said yes.
    const allOk = ordered.every(
      (check) =>
        check.state === "ok" ||
        (check.state === "failed" && ADVISORY.has(check.key)),
    );

    if (!allOk || !phone || !business) {
      const firstFailure = ordered.find((check) => check.state === "failed");
      return {
        ok: false,
        summary:
          firstFailure?.detail ??
          "Meta could not verify these details. Nothing was saved.",
        checks: ordered,
        account: null,
      };
    }

    // One row per number, and a number answers for one workspace. `previous` is
    // this number's own row: reconnecting keeps the handshake it already
    // passed, since rotating our own token behind the customer's back would
    // silently turn a working webhook into a 403 until they visit Meta again.
    const previous = await this.heldNumber(phoneId, workspaceId);
    await this.assertCanAddNumber(workspaceId, previous);

    const verifyToken =
      (previous ? this.openOrNull(previous.verifyTokenCipher) : null) ??
      generateVerifyToken();

    const verifiedAt = new Date();

    const values = {
      phoneNumberId: phoneId,
      businessAccountId: businessId,
      graphVersion: version,
      // Leaving the field blank keeps the app id the row already had: an edit
      // that only rotates the token must not quietly break image uploads.
      appId: input.appId ?? previous?.appId ?? null,
      displayPhoneNumber: phone.display_phone_number ?? null,
      verifiedName: phone.verified_name ?? null,
      qualityRating: phone.quality_rating ?? null,
      businessName: business.name ?? null,
      status: "VERIFIED",
      // Credentials saved from the form are a manual connection from here on,
      // even when the row was first created through Meta's signup dialog. The
      // detail panel reads this to decide whose webhook secret and verify token
      // apply, and the next reconnect opens the credentials form directly.
      source: "MANUAL",
      lastVerifiedAt: verifiedAt,
      lastCheckAt: verifiedAt,
      failureReason: null,
      accessTokenCipher: this.box.seal(token),
      verifyTokenCipher: this.box.seal(verifyToken),
      appSecretCipher: this.box.seal(input.appSecret),
      // Reconnecting a number that was disconnected clears the mark, so the
      // screen stops calling it disconnected, and re-arms the sync kinds Meta
      // re-granted by that new onboarding.
      disconnectedAt: null,
      ...reconnectReset(previous),
    } as const;

    // `webhookVerifiedAt` is deliberately absent: a created row starts with
    // none, and an updated one keeps the handshake it already passed.
    const isDefault = await this.seedsDefault(workspaceId, previous !== null);

    const row = await this.prisma.whatsAppAccount.upsert({
      where: { phoneNumberId: phoneId },
      create: {
        user: { connect: { id: userId } },
        workspace: { connect: { id: workspaceId } },
        // `whatsapp_accounts.id` is a foreign key to its channel identity
        // row, so the parent must be created in the same write.
        channel: {
          create: {
            workspaceId,
            userId,
            channel: "WHATSAPP",
            externalId: phoneId,
          },
        },
        isDefault,
        ...values,
      },
      update: values,
      select: ACCOUNT_SELECT,
    });

    // `isDefault` rides only on the create side, so reviving a disconnected row
    // would otherwise leave the workspace's only number unmarked. Promotion is
    // the same resolver disconnect uses, and it does nothing when a live default
    // already exists.
    await this.promoteDefault(workspaceId);

    const number = phone.display_phone_number ?? `id ${phoneId}`;

    return {
      ok: true,
      summary: this.callbackUrl
        ? `Connected ${number}. Next: paste the callback URL and verify token into Meta.`
        : `Connected ${number}. The API's webhook URL is not configured yet, so Meta cannot reach it — set WHATSAPP_WEBHOOK_PUBLIC_URL.`,
      checks: ordered,
      account: this.toPublic(row, await this.traceFor(row.id)),
    };
  }

  /** Whether this deployment has a platform Meta app to run the dialog with. */
  signupConfig(): SignupConfigPayload {
    const app = this.platformApp();

    return {
      enabled: app !== null,
      appId: app?.appId ?? null,
      configId: app?.configId ?? null,
      graphVersion: this.graphVersion,
    };
  }

  /**
   * The one-click path. Meta's dialog already collected consent, so the work
   * left is making the result ours: trade the code for a token, prove the
   * number belongs to the account they authorised, subscribe our app, and
   * record when the token lapses.
   *
   * Every step is attempted before anything is written. A row saved halfway
   * would sit in "pending" forever and no screen would explain why.
   */
  async connectEmbedded(
    claims: AuthClaims,
    input: EmbeddedSignupDto,
  ): Promise<EmbeddedConnectResult> {
    const app = this.platformApp();

    if (!app) {
      throw new ServiceUnavailableException(
        "One-click setup is not enabled on this server yet. Use credentials instead.",
      );
    }

    const { userId, workspaceId } = await this.workspaces.primaryFor(claims);
    let version = this.graphVersion;

    // A dialog that names the WABA lets an already-open breaker short-circuit
    // before the single-use code is spent or any Graph node is called.
    if (!input.selectionToken) this.assertNotRateLimited(input.wabaId);
    this.assertNotRateLimited(input.phoneNumberId);

    let token: string;
    let wabaId: string;
    let phoneNumberId = input.phoneNumberId;

    if (input.selectionToken) {
      // Meta's signup code is single-use, so the choice round-trip carries the
      // already-exchanged credential in sealed form rather than replaying it.
      const selection = this.openSelection(input.selectionToken, workspaceId);

      token = selection.token;
      wabaId = selection.wabaId;
      version = selection.version;

      if (!phoneNumberId) {
        throw new BadRequestException(
          "Choose which WhatsApp number to connect from the list Meta returned.",
        );
      }

      if (!selection.numbers.includes(phoneNumberId)) {
        throw new BadRequestException(
          "That number is not part of the WhatsApp Business account you authorised. Pick one from the list.",
        );
      }
    } else {
      if (!input.code || !input.wabaId) {
        throw new BadRequestException(
          "The signup code and WhatsApp Business account are required.",
        );
      }

      wabaId = input.wabaId;
      token = await this.exchangeCode(app, input.code);
    }

    // The dialog returns the number for every finish except a coexistence one,
    // which reports the account alone. A named number is proven by reading its
    // own node, so the WABA-level listing — the call Meta throttles with
    // #80008 — runs only when the number has to be discovered.
    if (!phoneNumberId) {
      this.assertNotRateLimited(wabaId);

      const owned = await this.ownedNumbers(version, wabaId, token);

      if (owned.length === 0) {
        throw new BadRequestException(
          "The account you authorised has no phone number in it. Add the number in the WhatsApp Business app and connect again.",
        );
      }

      if (owned.length > 1) {
        throw new ConflictException({
          code: "NUMBER_CHOICE_REQUIRED",
          message:
            "The WhatsApp Business account you authorised has several numbers. Choose which one to connect.",
          numbers: owned.map((number) => ({
            phoneNumberId: number.id,
            displayPhoneNumber: number.displayPhoneNumber,
            verifiedName: number.verifiedName,
          })),
          selectionToken: this.sealSelection({
            workspaceId,
            wabaId,
            version,
            token,
            numbers: owned.map((number) => number.id),
          }),
        });
      }

      phoneNumberId = owned[0].id;
    }

    this.assertNotRateLimited(phoneNumberId);
    const phone = await this.readPhone(version, phoneNumberId, token);
    this.assertNotRateLimited(wabaId);
    const businessName = await this.readBusinessName(version, wabaId, token);

    this.assertNotRateLimited(wabaId);

    try {
      await this.meta.ensureSubscribed({
        version,
        businessAccountId: wabaId,
        token,
        appId: app.appId,
      });
    } catch (error) {
      if (isThrottled(error)) throw throttled();

      throw new BadGatewayException(
        `Meta accepted the connection but would not send events to this app, so nothing would ever arrive: ${explain(error)}`,
      );
    }

    const { expiresAt } = await this.readTokenExpiry(app, version, token);
    const verifiedAt = new Date();

    const previous = await this.heldNumber(phoneNumberId, workspaceId);
    await this.assertCanAddNumber(workspaceId, previous);

    const values = {
      phoneNumberId,
      businessAccountId: wabaId,
      graphVersion: version,
      appId: app.appId,
      displayPhoneNumber: phone.display_phone_number ?? null,
      verifiedName: phone.verified_name ?? null,
      qualityRating: phone.quality_rating ?? null,
      businessName,
      onBizApp: phone.is_on_biz_app === true,
      status: "VERIFIED",
      source: "EMBEDDED_SIGNUP",
      lastVerifiedAt: verifiedAt,
      lastCheckAt: verifiedAt,
      tokenExpiresAt: expiresAt === 0 ? null : new Date(expiresAt * 1000),
      failureReason: null,
      accessTokenCipher: this.box.seal(token),
      // Meta verifies the handshake with the platform token, so this row's
      // secret is never pasted anywhere. It is still written, because the hint
      // on the connection screen reads it for both kinds of connection.
      verifyTokenCipher: this.box.seal(generateVerifyToken()),
      // Deliveries are signed by the platform app secret, not a customer one.
      appSecretCipher: null,
      // `subscribed_apps` is the proof the manual path gets from Meta's GET
      // handshake, so this connection is live the moment it succeeds.
      webhookVerifiedAt: verifiedAt,
      // A reconnect clears the mark disconnect left, and re-arm the two sync
      // kinds only when this row really was disconnected.
      disconnectedAt: null,
      ...reconnectReset(previous),
    } as const;

    const isDefault = await this.seedsDefault(workspaceId, previous !== null);

    const row = await this.prisma.whatsAppAccount.upsert({
      where: { phoneNumberId },
      create: {
        user: { connect: { id: userId } },
        workspace: { connect: { id: workspaceId } },
        // `whatsapp_accounts.id` is a foreign key to its channel identity
        // row, so the parent must be created in the same write.
        channel: {
          create: {
            workspaceId,
            userId,
            channel: "WHATSAPP",
            externalId: phoneNumberId,
          },
        },
        isDefault,
        ...values,
      },
      update: values,
      select: ACCOUNT_SELECT,
    });

    // A revived row keeps its stored `isDefault`, which disconnect cleared. See
    // the manual path: promotion is what puts the workspace back on its number.
    await this.promoteDefault(workspaceId);

    // The 24-hour clock starts at onboarding, so the two calls are made here
    // rather than when the screen is next opened. Awaited because a person is
    // waiting for the verdict, and these take about as long as the six Graph
    // reads above. `begin` itself decides whether they are legal.
    await this.coexistence.begin({
      id: row.id,
      phoneNumberId: row.phoneNumberId,
      graphVersion: row.graphVersion,
      accessTokenCipher: row.accessTokenCipher,
      onBizApp: row.onBizApp,
      stateSyncAt: row.stateSyncAt,
      historySyncAt: row.historySyncAt,
    });

    const number = phone.display_phone_number ?? `id ${phoneNumberId}`;

    return {
      account: this.toPublic(row),
      summary: phone.is_on_biz_app
        ? `Connected ${number}. It stays usable in the WhatsApp Business app, and what you send there now appears in this inbox too. ${DIRECT_DELIVERY}`
        : `Connected ${number}. ${DIRECT_DELIVERY}`,
    };
  }

  /**
   * Every number the authorised WABA owns, or a rate-limit/bad-gateway
   * sentence. The list carries display facts, so a multi-number coexistence
   * finish can show a picker without a second fan-out of Graph reads.
   */
  private async ownedNumbers(
    version: string,
    businessAccountId: string,
    token: string,
  ): Promise<BusinessPhoneNumber[]> {
    try {
      return await this.meta.listBusinessPhoneNumbers({
        version,
        businessAccountId,
        token,
      });
    } catch (error) {
      if (isThrottled(error)) throw throttled();

      throw new BadGatewayException(
        `Meta would not list the authorised account's numbers: ${explain(error)}`,
      );
    }
  }

  /**
   * Seals the continuation state for a multi-number choice. The raw access
   * token never leaves the server; the browser only carries ciphertext it
   * cannot read or forge.
   */
  private sealSelection(input: {
    workspaceId: string;
    wabaId: string;
    version: string;
    token: string;
    numbers: string[];
  }): string {
    const payload: SelectionPayload = {
      v: 1,
      ...input,
      exp: Date.now() + SELECTION_TTL_MS,
    };

    return this.box.seal(JSON.stringify(payload));
  }

  /**
   * Opens a choice token and proves it belongs to this workspace and has not
   * expired. Anything unreadable, tampered or foreign is refused the same way
   * so a probe learns nothing about another tenant's token.
   */
  private openSelection(token: string, workspaceId: string): SelectionPayload {
    let payload: SelectionPayload;

    try {
      payload = JSON.parse(this.box.open(token)) as SelectionPayload;
    } catch {
      throw selectionExpired();
    }

    if (
      !payload ||
      payload.v !== 1 ||
      payload.workspaceId !== workspaceId ||
      typeof payload.wabaId !== "string" ||
      typeof payload.version !== "string" ||
      typeof payload.token !== "string" ||
      !Array.isArray(payload.numbers) ||
      payload.numbers.some((id) => typeof id !== "string") ||
      typeof payload.exp !== "number" ||
      payload.exp <= Date.now()
    ) {
      throw selectionExpired();
    }

    return payload;
  }

  /**
   * Refuses a call while the Graph node it targets is already cooling down
   * from #80008. Keys are Graph node ids, so a throttled WABA never blocks a
   * different WABA or a phone-number read, and a throttled phone never blocks
   * its WABA.
   */
  private assertNotRateLimited(key: string | null | undefined): void {
    if (!key || !this.limits) return;

    const remaining = this.limits.remainingMs(key);
    if (remaining > 0) throw throttled(remaining);
  }

  /** Every number the workspace holds, default first — safe public facts only. */
  async listAccounts(claims: AuthClaims): Promise<AccountListPayload> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);

    const rows = await this.prisma.whatsAppAccount.findMany({
      where: { workspaceId },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
      select: LIST_SELECT,
    });

    return {
      accounts: rows.map(accountSummary),
      count: rows.length,
      defaultAccountId: rows.find((row) => row.isDefault)?.id ?? null,
    };
  }

  /** Read-only: an account cannot exist before its user row does. */
  async connection(claims: AuthClaims): Promise<ConnectionPayload> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);

    const row = await defaultAccount(this.prisma, workspaceId, ACCOUNT_SELECT);

    if (!row) {
      return { account: null, stage: "details", callbackUrl: this.callbackUrl };
    }

    return this.connectionFor(row);
  }

  /**
   * Per-number connection facts. A disconnected row is answered too, so its
   * management card can show what it was rather than pretend it never existed.
   */
  async accountConnection(
    claims: AuthClaims,
    accountId: string,
  ): Promise<ConnectionPayload> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);
    const row = await this.ownedAccount(workspaceId, accountId, ACCOUNT_SELECT);

    return this.connectionFor(row);
  }

  private async connectionFor(row: AccountRow): Promise<ConnectionPayload> {
    return {
      account: this.toPublic(row, await this.traceFor(row.id)),
      stage: stageOf(row),
      callbackUrl: this.callbackUrl,
    };
  }

  /**
   * Renames a number in both identity tables. Empty clears the label so the
   * screen falls back to the digits; the label is cosmetic and never a key.
   */
  async renameAccount(
    claims: AuthClaims,
    accountId: string,
    input: RenameAccountDto,
  ): Promise<{ account: AccountSummary }> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);
    const row = await this.ownedAccount(workspaceId, accountId, LIST_SELECT);
    const trimmed = input.label.trim();

    if (trimmed.length > 60) {
      throw new BadRequestException("A number label can be at most 60 characters.");
    }

    const value = trimmed.length === 0 ? null : trimmed;

    await this.prisma.$transaction([
      this.prisma.whatsAppAccount.update({
        where: { id: row.id },
        data: { label: value },
      }),
      this.prisma.channelAccount.updateMany({
        where: { id: row.id, workspaceId },
        data: { label: value },
      }),
    ]);

    return { account: accountSummary({ ...row, label: value }) };
  }

  /**
   * Moves the workspace default. Clearing first and setting second respects the
   * partial unique index (`one default per workspace`); both writes share one
   * transaction so a failure cannot leave the workspace without a default.
   */
  async setDefaultAccount(
    claims: AuthClaims,
    accountId: string,
  ): Promise<{ account: AccountSummary }> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);
    const row = await this.ownedAccount(workspaceId, accountId, LIST_SELECT);

    if (row.status === "DISCONNECTED") {
      throw new BadRequestException(
        "That WhatsApp number is disconnected. Reconnect it before making it the default.",
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.whatsAppAccount.updateMany({
        where: { workspaceId, isDefault: true, id: { not: row.id } },
        data: { isDefault: false },
      });
      await tx.whatsAppAccount.updateMany({
        where: { id: row.id, workspaceId, status: { not: "DISCONNECTED" } },
        data: { isDefault: true },
      });
    });

    return { account: accountSummary({ ...row, isDefault: true }) };
  }

  /** Re-checks one number against Meta and updates only that row. */
  async checkAccount(
    claims: AuthClaims,
    accountId: string,
  ): Promise<StatusPayload> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);
    const row = await this.ownedAccount(workspaceId, accountId, STATUS_SELECT, {
      liveOnly: true,
    });

    return this.recheck(row);
  }

  /**
   * Asks Meta again for whatever the synchronisation is still missing.
   *
   * The only honest retry. Inside the 24-hour window Meta can still say yes,
   * and a transport failure that stole the first attempt is the customer's
   * problem only if nothing lets them fix it.
   */
  async syncNow(claims: AuthClaims): Promise<{ sync: CoexistenceSyncView }> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);
    const row = await defaultAccount(this.prisma, workspaceId, SYNC_SELECT);

    if (!row) {
      throw new BadRequestException("Connect a number first.");
    }

    return this.runSync(workspaceId, row);
  }

  /** Coexistence retry for one named number; other numbers are untouched. */
  async syncAccount(
    claims: AuthClaims,
    accountId: string,
  ): Promise<{ sync: CoexistenceSyncView }> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);
    const row = await this.ownedAccount(workspaceId, accountId, SYNC_SELECT, {
      liveOnly: true,
    });

    return this.runSync(workspaceId, row);
  }

  private async runSync(
    workspaceId: string,
    row: SyncRow,
  ): Promise<{ sync: CoexistenceSyncView }> {
    if (!row.onBizApp) {
      throw new BadRequestException(
        "This number is not used in the WhatsApp Business app, so there is no history to sync.",
      );
    }

    // Something is still unrequested. Both accepted is a no-op answered with
    // the current state, not an error: a screen may repeat itself.
    const pending = !row.stateSyncAt || !row.historySyncAt;

    if (pending && !withinSyncWindow(row.lastVerifiedAt)) {
      throw new BadRequestException(
        "Meta only accepts this within 24 hours of connecting. The customer has to disconnect and connect again from the WhatsApp Business app.",
      );
    }

    if (pending) {
      await this.coexistence.begin(row);
    }

    const after = await this.prisma.whatsAppAccount.findFirst({
      where: { id: row.id, workspaceId },
      select: SYNC_SELECT,
    });

    return { sync: syncViewOf(after ?? row) };
  }

  /**
   * The read-only half of the business profile: what Meta says customers see.
   *
   * Deliberately never throws for a bad read. The three phone facts are stored
   * and stay true even when Graph is unreachable, so a failure is reported as
   * `problem` beside them rather than replacing the whole card with an error.
   */
  async profileFor(
    claims: AuthClaims,
    accountId?: string,
  ): Promise<BusinessProfilePayload> {
    if (accountId) return this.profileForAccount(claims, accountId);

    const { workspaceId } = await this.workspaces.primaryFor(claims);

    const row = await defaultAccount(this.prisma, workspaceId, PROFILE_SELECT);

    if (!row) {
      return { connected: false, live: false, problem: null, profile: null };
    }

    return this.profileForRow(row);
  }

  /** Business profile for one named number: live read with stored fallback. */
  async profileForAccount(
    claims: AuthClaims,
    accountId: string,
  ): Promise<BusinessProfilePayload> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);
    const row = await this.ownedAccount(workspaceId, accountId, PROFILE_SELECT);

    if (row.status === "DISCONNECTED") {
      return {
        connected: false,
        live: false,
        problem:
          "This WhatsApp number is disconnected. Reconnect it to read its live profile.",
        profile: profileFrom(row, null),
      };
    }

    return this.profileForRow(row);
  }

  private async profileForRow(row: ProfileRow): Promise<BusinessProfilePayload> {
    const token = this.openOrNull(row.accessTokenCipher);

    if (!token) {
      return {
        connected: true,
        live: false,
        problem: UNREADABLE_SECRET,
        profile: profileFrom(row, null),
      };
    }

    try {
      const live = await this.meta.getBusinessProfile(
        row.graphVersion,
        row.phoneNumberId,
        token,
      );

      return {
        connected: true,
        live: true,
        problem: null,
        profile: profileFrom(row, live),
      };
    } catch (error) {
      return {
        connected: true,
        live: false,
        problem: blame(error, row.graphVersion, row.phoneNumberId).detail,
        profile: profileFrom(row, null),
      };
    }
  }

  /**
   * The number's QR codes and short links. An unconnected workspace gets an
   * empty list rather than an exception, because "connect a number" is a valid
   * state for this screen; a Graph failure is thrown, because a list that
   * silently reads empty would look like the codes were deleted.
   */
  async qrCodes(
    claims: AuthClaims,
    accountId?: string,
  ): Promise<QrCodeListPayload> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);

    const row = accountId
      ? await this.ownedAccount(workspaceId, accountId, PROFILE_SELECT, {
          liveOnly: true,
        })
      : await defaultAccount(this.prisma, workspaceId, PROFILE_SELECT);

    if (!row) return { connected: false, limit: QR_LIMIT, codes: [] };

    const token = this.openOrNull(row.accessTokenCipher);

    if (!token) throw new BadRequestException(UNREADABLE_SECRET);

    try {
      const codes = await this.meta.listQrCodes(
        row.graphVersion,
        row.phoneNumberId,
        token,
      );

      return { connected: true, limit: QR_LIMIT, codes: codes.map(qrFrom) };
    } catch (error) {
      throw this.graphFailure(error, row.graphVersion, row.phoneNumberId);
    }
  }

  async createQrCode(
    claims: AuthClaims,
    input: CreateQrCodeDto,
    accountId?: string,
  ): Promise<{ code: QrCodeFacts }> {
    const target = await this.graphTarget(claims, accountId ?? input.accountId);

    try {
      const created = await this.meta.createQrCode(
        target.version,
        target.phoneNumberId,
        target.token,
        { message: input.prefilledMessage, format: input.format ?? "SVG" },
      );

      return { code: qrFrom(created) };
    } catch (error) {
      throw this.graphFailure(error, target.version, target.phoneNumberId);
    }
  }

  /**
   * Changes the prefilled message only. Meta answers without `qr_image_url`, so
   * the returned facts carry a null image and the client keeps the one it has;
   * the printed code itself is unchanged by an edit.
   */
  async updateQrCode(
    claims: AuthClaims,
    code: string,
    input: UpdateQrCodeDto,
    accountId?: string,
  ): Promise<{ code: QrCodeFacts }> {
    const target = await this.graphTarget(claims, accountId ?? input.accountId);

    try {
      const updated = await this.meta.updateQrCode(
        target.version,
        target.phoneNumberId,
        target.token,
        code,
        input.prefilledMessage,
      );

      return { code: qrFrom(updated) };
    } catch (error) {
      throw this.graphFailure(error, target.version, target.phoneNumberId);
    }
  }

  /** Retires a code for good: anyone scanning it afterwards sees "expired". */
  async removeQrCode(
    claims: AuthClaims,
    code: string,
    accountId?: string,
  ): Promise<{ removed: boolean }> {
    const target = await this.graphTarget(claims, accountId);

    try {
      await this.meta.deleteQrCode(
        target.version,
        target.phoneNumberId,
        target.token,
        code,
      );

      return { removed: true };
    } catch (error) {
      throw this.graphFailure(error, target.version, target.phoneNumberId);
    }
  }

  /**
   * Trades Meta's one-shot signup code for a token. The code expires within
   * minutes and works once, so the error tells the customer to retry the
   * button rather than to go hunting for a setting.
   */
  private async exchangeCode(app: PlatformApp, code: string): Promise<string> {
    try {
      return await this.meta.exchangeCode({
        version: this.graphVersion,
        clientId: app.appId,
        clientSecret: app.appSecret,
        code,
      });
    } catch (error) {
      throw new BadGatewayException(
        `Meta did not accept the signup code: ${explain(error)} Codes are single-use, so try the button again.`,
      );
    }
  }

  private async readPhone(
    version: string,
    phoneNumberId: string,
    token: string,
  ): Promise<PhoneNumberDetails> {
    try {
      return await this.meta.getPhoneNumber(version, phoneNumberId, token);
    } catch (error) {
      if (isThrottled(error)) throw throttled();

      throw new BadGatewayException(
        `Meta accepted the account but would not describe number ${phoneNumberId}: ${explain(error)}`,
      );
    }
  }

  private async readBusinessName(
    version: string,
    businessAccountId: string,
    token: string,
  ): Promise<string | null> {
    try {
      const business = await this.meta.getBusinessAccount(
        version,
        businessAccountId,
        token,
      );

      return business.name ?? null;
    } catch {
      // A missing display name is cosmetic; the connection is already proven.
      return null;
    }
  }

  /**
   * Mandatory, by product decision: a stored token whose lifetime is unknown is
   * the silent two-month death this feature exists to prevent, so an
   * unreadable expiry refuses the connection instead of storing null.
   */
  private async readTokenExpiry(
    app: PlatformApp,
    version: string,
    token: string,
  ): Promise<{ expiresAt: number }> {
    let debug: { isValid: boolean; expiresAt: number | null };

    try {
      debug = await this.meta.debugToken({
        version,
        appId: app.appId,
        appSecret: app.appSecret,
        token,
      });
    } catch (error) {
      throw new BadGatewayException(
        `Meta accepted the connection but would not confirm when its token expires, so it was not saved: ${explain(error)}`,
      );
    }

    if (!debug.isValid || debug.expiresAt === null) {
      throw new BadGatewayException(
        "Meta accepted the connection but reported its token as invalid or of unknown lifetime, so it was not saved. Try the button again.",
      );
    }

    return { expiresAt: debug.expiresAt };
  }

  /**
   * The three values the dialog cannot run without. The app secret is in the
   * list because the code exchange, `debug_token` and delivery signatures all
   * need it.
   */
  private platformApp(): PlatformApp | null {
    const appId = this.config.get<string>("META_APP_ID");
    const appSecret = this.config.get<string>("META_APP_SECRET");
    const configId = this.config.get<string>("META_ES_CONFIG_ID");

    if (!appId || !appSecret || !configId) return null;

    return { appId, appSecret, configId };
  }

  private get graphVersion(): string {
    return this.config.get<string>("META_GRAPH_VERSION") ?? "v27.0";
  }

  /**
   * The three values a Graph call needs. Throwing here — rather than returning
   * a verdict — is right for the write paths: a mutation that could not be
   * attempted must not answer 200.
   */
  private async graphTarget(
    claims: AuthClaims,
    accountId?: string,
  ): Promise<{ version: string; phoneNumberId: string; token: string }> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);

    const row = accountId
      ? await this.ownedAccount(workspaceId, accountId, PROFILE_SELECT, {
          liveOnly: true,
        })
      : await defaultAccount(this.prisma, workspaceId, PROFILE_SELECT);

    if (!row) {
      throw new BadRequestException(
        "Connect a WhatsApp number before creating QR codes or short links.",
      );
    }

    const token = this.openOrNull(row.accessTokenCipher);

    if (!token) throw new BadRequestException(UNREADABLE_SECRET);

    return {
      version: row.graphVersion,
      phoneNumberId: row.phoneNumberId,
      token,
    };
  }

  /**
   * A Graph refusal becomes 502 with Meta's own sentence: the credentials are
   * valid enough to have been routed, so the caller is not blamed for them.
   */
  private graphFailure(
    error: unknown,
    version: string,
    node: string,
  ): BadGatewayException {
    return new BadGatewayException(blame(error, version, node).detail);
  }

  /**
   * Disconnects the number the workspace answers from — not every number it
   * owns.
   *
   * The row is kept rather than deleted. Deleting it cascades through
   * `conversations`, and every thread, message, note and follow-up the customer
   * ever collected went with it — which is why reconnecting a number used to
   * land on an empty inbox. Only the credentials are erased and the row is
   * marked DISCONNECTED: connecting the same number again upserts this same row,
   * so the history is still there.
   *
   * With several numbers, the rest stay connected and the oldest live one is
   * promoted in the disconnected row's place.
   */
  async disconnect(claims: AuthClaims): Promise<{ removed: boolean }> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);

    const target = await defaultAccount(this.prisma, workspaceId, { id: true });

    if (!target) return { removed: false };

    await this.softDisconnect(workspaceId, target.id);

    return { removed: true };
  }

  /** Soft-disconnects one named number; every other number stays connected. */
  async disconnectAccount(
    claims: AuthClaims,
    accountId: string,
  ): Promise<{ removed: boolean }> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);
    const target = await this.ownedAccount(workspaceId, accountId, {
      id: true,
      status: true,
    });

    if (target.status === "DISCONNECTED") return { removed: false };

    await this.softDisconnect(workspaceId, target.id);

    return { removed: true };
  }

  private async softDisconnect(
    workspaceId: string,
    accountId: string,
  ): Promise<void> {
    // An update, not a delete. Everything that could still reach Meta or name
    // the customer is nulled; nothing points at a row that cannot answer. The
    // workspace filter keeps it honest even if the id were ever mis-resolved.
    await this.prisma.whatsAppAccount.updateMany({
      where: { id: accountId, workspaceId },
      data: {
        status: "DISCONNECTED",
        disconnectedAt: new Date(),
        failureReason:
          "Disconnected. The chat history is kept, and connecting this number again brings it back.",
        accessTokenCipher: null,
        verifyTokenCipher: null,
        appSecretCipher: null,
        webhookVerifiedAt: null,
        isDefault: false,
      },
    });

    await this.promoteDefault(workspaceId);
  }

  /**
   * Fills the gap `disconnect` leaves. A workspace whose default is gone has
   * none until here, and every reader that names no number would already fall
   * back to the oldest row — this writes that choice down, so the stored state
   * and the resolved state cannot disagree.
   *
   * A DISCONNECTED row is never promoted, and never counts as the current
   * default: the row stays for its history, but it is not a number that can
   * answer.
   */
  private async promoteDefault(workspaceId: string): Promise<void> {
    const live = { not: "DISCONNECTED" } as const;

    const current = await this.prisma.whatsAppAccount.findFirst({
      where: { workspaceId, isDefault: true, status: live },
      select: { id: true },
    });

    if (current) return;

    const next = await this.prisma.whatsAppAccount.findFirst({
      where: { workspaceId, status: live },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });

    if (!next) return;

    await this.prisma.whatsAppAccount.update({
      where: { id: next.id },
      data: { isDefault: true },
    });
  }

  /**
   * Replaces our half of the handshake. The old token stops matching at once,
   * and the connection drops back to "pending" until Meta echoes the new one.
   */
  async rotateVerifyToken(
    claims: AuthClaims,
  ): Promise<{ rotated: boolean; verifyToken: string | null }> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);

    const row = await defaultAccount(this.prisma, workspaceId, {
      id: true,
      source: true,
    });

    if (!row) return { rotated: false, verifyToken: null };

    return this.rotateFor(row);
  }

  /** Rotates the verify token of one manual number; other numbers untouched. */
  async rotateVerifyTokenForAccount(
    claims: AuthClaims,
    accountId: string,
  ): Promise<{ rotated: boolean; verifyToken: string | null }> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);
    const row = await this.ownedAccount(
      workspaceId,
      accountId,
      { id: true, source: true },
      { liveOnly: true },
    );

    return this.rotateFor(row);
  }

  private async rotateFor(row: {
    id: string;
    source: string;
  }): Promise<{ rotated: boolean; verifyToken: string | null }> {
    // An Embedded Signup row has no token in Meta's console to rotate, and
    // minting one here would only throw the connection back to "pending".
    if (row.source === "EMBEDDED_SIGNUP") {
      return { rotated: false, verifyToken: null };
    }

    const verifyToken = generateVerifyToken();

    await this.prisma.whatsAppAccount.update({
      where: { id: row.id },
      data: {
        verifyTokenCipher: this.box.seal(verifyToken),
        webhookVerifiedAt: null,
      },
    });

    return { rotated: true, verifyToken };
  }

  /**
   * The sidebar's answer, cheap by default: inside the TTL this reads each
   * live number's stored verdict and never touches the network. Aggregate
   * state prefers any live number, so one dead token cannot blank the dot.
   */
  async status(
    claims: AuthClaims,
    options: { force?: boolean } = {},
  ): Promise<StatusPayload> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);

    const rows = await this.prisma.whatsAppAccount.findMany({
      where: { workspaceId, status: { not: "DISCONNECTED" } },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
      select: STATUS_SELECT,
    });

    if (rows.length === 0) return emptyStatus();

    const checked: StatusPayload[] = [];
    for (const row of rows) {
      const checkedRecently =
        row.lastCheckAt !== null &&
        Date.now() - row.lastCheckAt.getTime() < this.statusTtlMs;

      checked.push(
        !options.force && checkedRecently
          ? deriveStatus(row)
          : await this.recheck(row),
      );
    }

    return aggregateStatus(checked);
  }

  /** `POST /check` — the same re-check, without waiting for the TTL. */
  async recheckNow(claims: AuthClaims): Promise<StatusPayload> {
    return this.status(claims, { force: true });
  }

  /**
   * Asks Graph whether the stored token still works. A transport failure is
   * not evidence against the credentials, so it leaves the verdict alone and
   * only re-arms the TTL.
   */
  private async recheck(row: StatusRow): Promise<StatusPayload> {
    const token = this.openOrNull(row.accessTokenCipher);

    if (!token) {
      await this.recordCheck(row.id, {
        status: "FAILED",
        failureReason: UNREADABLE_SECRET,
      });

      return singleStatus(row, "error", UNREADABLE_SECRET);
    }

    try {
      const phone = await this.meta.getPhoneNumber(
        row.graphVersion,
        row.phoneNumberId,
        token,
      );

      await this.recordCheck(row.id, {
        status: "VERIFIED",
        failureReason: null,
        lastVerifiedAt: new Date(),
        displayPhoneNumber: phone.display_phone_number ?? null,
        verifiedName: phone.verified_name ?? null,
        qualityRating: phone.quality_rating ?? null,
      });

      return deriveStatus({ ...row, status: "VERIFIED", failureReason: null });
    } catch (error) {
      const verdict = blame(error, row.graphVersion, row.phoneNumberId);

      if (verdict.kind === "transport") {
        await this.recordCheck(row.id, {});
        return deriveStatus(row);
      }

      await this.recordCheck(row.id, {
        status: "FAILED",
        failureReason: verdict.detail,
      });

      return singleStatus(row, "error", verdict.detail);
    }
  }

  private recordCheck(
    id: string,
    data: Prisma.WhatsAppAccountUpdateInput,
  ): Promise<unknown> {
    return this.prisma.whatsAppAccount.update({
      where: { id },
      data: { ...data, lastCheckAt: new Date() },
    });
  }

  /**
   * The row for a number, whoever holds it — refused when that is a different
   * workspace.
   *
   * A number used to be unique per workspace, so two workspaces could register
   * the same one. The webhook looks a delivery up by the number and stores it
   * per matching row, which meant both inboxes received the message and both
   * agents answered it. `phoneNumberId` is unique now, and this is the check
   * that turns the index into a sentence instead of a P2002.
   *
   * A disconnected row is this workspace's to revive: the whole point of
   * keeping it is that reconnecting lands on the same id, and therefore on the
   * same conversations.
   */
  private async heldNumber(
    phoneNumberId: string,
    workspaceId: string,
  ): Promise<{
    appId: string | null;
    verifyTokenCipher: string | null;
    status: WhatsAppStatus;
  } | null> {
    const row = await this.prisma.whatsAppAccount.findUnique({
      where: { phoneNumberId },
      select: {
        workspaceId: true,
        appId: true,
        verifyTokenCipher: true,
        status: true,
      },
    });

    if (row && row.workspaceId !== workspaceId) {
      throw new ConflictException({
        code: "NUMBER_TAKEN",
        message:
          "This WhatsApp number is already connected to another workspace. Disconnect it there before connecting it here.",
      });
    }

    return row;
  }

  /**
   * Whether a row about to be written should carry the default flag.
   *
   * Only the first number a workspace connects becomes the default. Connecting
   * a second one must not move what campaigns, template submissions and reports
   * already answer from — switching the default is a deliberate act, not a side
   * effect of connecting.
   *
   * A disconnected row is not counted: it keeps its history but cannot answer,
   * so reconnecting a workspace's only number makes that number the default
   * again rather than leaving the workspace without one.
   */
  private async seedsDefault(
    workspaceId: string,
    numberExists: boolean,
  ): Promise<boolean> {
    if (numberExists) return false;

    const live = await this.prisma.whatsAppAccount.count({
      where: { workspaceId, status: { not: "DISCONNECTED" } },
    });

    return live === 0;
  }

  /**
   * Loads one number by id inside the caller's workspace. A malformed id is
   * refused before it reaches Prisma (an invalid uuid raises P2023), and a
   * foreign row is indistinguishable from a missing one so ids cannot be probed.
   */
  private async ownedAccount<S extends Prisma.WhatsAppAccountSelect>(
    workspaceId: string,
    accountId: string,
    select: S,
    options: { liveOnly?: boolean } = {},
  ): Promise<Prisma.WhatsAppAccountGetPayload<{ select: S }>> {
    if (!UUID_RE.test(accountId)) {
      throw new NotFoundException("That WhatsApp number does not exist.");
    }

    const row = await this.prisma.whatsAppAccount.findFirst({
      where: { id: accountId, workspaceId },
      select,
    });

    if (!row) {
      throw new NotFoundException("That WhatsApp number does not exist.");
    }

    if (options.liveOnly && (row as { status?: string }).status === "DISCONNECTED") {
      throw new BadRequestException(
        "That WhatsApp number is disconnected. Reconnect it before using it.",
      );
    }

    return row as Prisma.WhatsAppAccountGetPayload<{ select: S }>;
  }

  /**
   * Enforces the workspace cap on live numbers. Reconnecting a number that is
   * already live is a refresh, not an addition, so it is never refused here; a
   * disconnected row being revived does count because it becomes live again.
   */
  private async assertCanAddNumber(
    workspaceId: string,
    previous: { status: WhatsAppStatus } | null,
  ): Promise<void> {
    if (previous && previous.status !== "DISCONNECTED") return;

    const live = await this.prisma.whatsAppAccount.count({
      where: { workspaceId, status: { not: "DISCONNECTED" } },
    });
    const limit = maxNumbersPerWorkspace(this.config);

    if (live >= limit) {
      throw new BadRequestException({
        code: "NUMBER_LIMIT_REACHED",
        message: `This workspace already has ${live} connected WhatsApp numbers, which is the current limit (${limit}). Disconnect a number before adding another.`,
      });
    }
  }

  private toPublic(row: AccountRow, trace: HandshakeTrace = NO_TRACE): PublicAccount {
    return {
      id: row.id,
      accountId: row.id,
      phoneNumberId: row.phoneNumberId,
      label: row.label,
      isDefault: row.isDefault,
      businessAccountId: row.businessAccountId,
      graphVersion: row.graphVersion,
      appId: row.appId,
      displayPhoneNumber: row.displayPhoneNumber,
      verifiedName: row.verifiedName,
      qualityRating: row.qualityRating,
      businessName: row.businessName,
      status: row.status,
      source: row.source,
      onBizApp: row.onBizApp,
      sync: syncViewOf(row),
      tokenExpiresAt: row.tokenExpiresAt?.toISOString() ?? null,
      lastVerifiedAt: row.lastVerifiedAt?.toISOString() ?? null,
      lastCheckAt: row.lastCheckAt?.toISOString() ?? null,
      failureReason: row.failureReason,
      accessTokenHint: this.hintOf(row.accessTokenCipher),
      verifyTokenHint: this.hintOf(row.verifyTokenCipher),
      appSecretHint: row.appSecretCipher ? this.hintOf(row.appSecretCipher) : null,
      webhook: {
        callbackUrl: this.callbackUrl,
        verifiedAt: row.webhookVerifiedAt?.toISOString() ?? null,
        lastEventAt: row.lastEventAt?.toISOString() ?? null,
        eventCount: row.eventCount,
        // A signup row is verified once for the whole app in Meta's panel, so
        // there is no per-workspace token to hand back.
        verifyToken:
          row.source === "EMBEDDED_SIGNUP"
            ? null
            : this.openOrNull(row.verifyTokenCipher),
        ...trace,
      },
    };
  }

  /**
   * What the handshake trace says about this connection.
   *
   * Two rows answer the question the screen cannot answer from a null stamp:
   * has anyone called at all, and did the last caller present our token? A
   * stranger's row is global by nature — a rejected token belongs to no
   * workspace — but it is the only evidence that Meta *is* reaching us.
   */
  private async traceFor(accountId: string): Promise<HandshakeTrace> {
    const [mine, stranger] = await Promise.all([
      this.prisma.webhookAttempt.findFirst({
        where: { matchedAccountId: accountId },
        orderBy: { at: "desc" },
        select: { at: true },
      }),
      this.prisma.webhookAttempt.findFirst({
        where: { matchedAccountId: null },
        orderBy: { at: "desc" },
        select: { at: true, tokenHint: true },
      }),
    ]);

    return {
      lastAttemptAt: mine?.at.toISOString() ?? null,
      lastUnmatchedAt: stranger?.at.toISOString() ?? null,
      lastUnmatchedHint: stranger?.tokenHint ?? null,
    };
  }

  /** A rotated key makes old ciphertext unreadable; the hint degrades, not throws. */
  private hintOf(cipher: string | null): string {
    const plain = this.openOrNull(cipher);
    return plain ? this.box.hint(plain) : "••••";
  }

  private openOrNull(cipher: string | null): string | null {
    if (!cipher) return null;

    try {
      return this.box.open(cipher);
    } catch {
      return null;
    }
  }

}

/**
 * The stamps a reconnect has to clear, and a live row must keep.
 *
 * Meta re-grants both synchronisations after an offboard/onboard, so a row that
 * comes back carrying its old stamps would look "already asked for" forever —
 * the same reason the reconnect webhook clears them. An ordinary token rotation
 * on a live row must not: a second request is not legal, and asking anyway only
 * produces an error sentence on the connection screen.
 *
 * Typed as its own six optional columns rather than `Partial<UpdateInput>`: a
 * partial input spread into `create` would also carry `isDefault`'s field-update
 * union, and Prisma refuses that on the create side.
 */
type SyncReset = {
  stateSyncAt?: Date | null;
  stateSyncRequestId?: string | null;
  historySyncAt?: Date | null;
  historySyncRequestId?: string | null;
  historySyncDoneAt?: Date | null;
  historySyncError?: string | null;
};

function reconnectReset(previous: { status: WhatsAppStatus } | null): SyncReset {
  if (previous?.status !== "DISCONNECTED") return {};

  return {
    stateSyncAt: null,
    stateSyncRequestId: null,
    historySyncAt: null,
    historySyncRequestId: null,
    historySyncDoneAt: null,
    historySyncError: null,
  };
}

/**
 * Proof that the pipe is open. The GET handshake is the tidy path, but a signed
 * delivery is stronger evidence still: it proves the callback URL, the app
 * secret and the subscription in one go. Treating only the handshake as proof
 * left a channel that was already receiving events reading "waiting" forever.
 */
function isReceiving(row: {
  webhookVerifiedAt: Date | null;
  lastEventAt: Date | null;
}): boolean {
  return row.webhookVerifiedAt !== null || row.lastEventAt !== null;
}

function stageOf(row: {
  status: string;
  webhookVerifiedAt: Date | null;
  lastEventAt: Date | null;
}): ConnectionStage {
  if (row.status === "DISCONNECTED") return "details";
  if (row.status === "FAILED") return "error";
  return isReceiving(row) ? "live" : "webhook";
}

const SYNC_WINDOW_MS = 24 * 60 * 60 * 1000;

function withinSyncWindow(at: Date | null): boolean {
  return at !== null && Date.now() - at.getTime() <= SYNC_WINDOW_MS;
}

function syncViewOf(row: {
  onBizApp: boolean;
  stateSyncAt: Date | null;
  historySyncAt: Date | null;
  historySyncRequestId: string | null;
  historySyncDoneAt: Date | null;
  historySyncError: string | null;
  lastVerifiedAt: Date | null;
}): CoexistenceSyncView {
  return {
    onBizApp: row.onBizApp,
    requestedAt: row.historySyncAt?.toISOString() ?? null,
    requestId: row.historySyncRequestId,
    doneAt: row.historySyncDoneAt?.toISOString() ?? null,
    error: row.historySyncError,
    // Once both kinds were accepted there is nothing left to ask for; once it
    // is done, asking again needs the customer to offboard and onboard.
    retryAllowed:
      row.onBizApp &&
      row.historySyncDoneAt === null &&
      (!row.stateSyncAt || !row.historySyncAt) &&
      withinSyncWindow(row.lastVerifiedAt),
  };
}

function emptyStatus(): StatusPayload {
  return {
    state: "none",
    reason: null,
    number: null,
    accounts: [],
    count: 0,
    liveCount: 0,
  };
}

function singleStatus(
  row: StatusRow,
  state: ConnectionState,
  reason: string | null,
): StatusPayload {
  const number = numberFrom(row);

  return {
    state,
    reason,
    number,
    accounts: [number],
    count: 1,
    liveCount: state === "live" ? 1 : 0,
  };
}

function aggregateStatus(payloads: StatusPayload[]): StatusPayload {
  const numbers = payloads
    .map((payload) => payload.number)
    .filter((number): number is StatusNumber => number !== null);
  const liveCount = payloads.filter((payload) => payload.state === "live").length;
  const firstError = payloads.find((payload) => payload.state === "error");

  const state: ConnectionState =
    liveCount > 0
      ? "live"
      : firstError
        ? "error"
        : payloads.some((payload) => payload.state === "pending")
          ? "pending"
          : "none";

  return {
    state,
    reason: state === "error" ? (firstError?.reason ?? null) : null,
    number: payloads[0]?.number ?? null,
    accounts: numbers,
    count: numbers.length,
    liveCount,
  };
}

function deriveStatus(row: StatusRow): StatusPayload {
  if (row.status === "FAILED") {
    return singleStatus(
      row,
      "error",
      row.failureReason ?? "Meta no longer accepts these credentials.",
    );
  }

  return isReceiving(row)
    ? singleStatus(row, "live", null)
    : singleStatus(row, "pending", null);
}

/** The few facts the Overview repeats about the channel. */
function numberFrom(row: StatusRow): StatusNumber {
  return {
    id: row.id,
    accountId: row.id,
    label: row.label,
    isDefault: row.isDefault,
    phoneNumberId: row.phoneNumberId,
    businessAccountId: row.businessAccountId,
    display: row.displayPhoneNumber,
    businessName: row.businessName,
    verifiedName: row.verifiedName,
    quality: row.qualityRating,
    receiving: isReceiving(row),
    tokenExpiresAt: row.tokenExpiresAt?.toISOString() ?? null,
  };
}

/** Safe public facts for the numbers list: never a token, hint or secret. */
function accountSummary(row: ListRow): AccountSummary {
  return {
    id: row.id,
    accountId: row.id,
    label: row.label,
    isDefault: row.isDefault,
    phoneNumberId: row.phoneNumberId,
    displayPhoneNumber: row.displayPhoneNumber,
    verifiedName: row.verifiedName,
    businessAccountId: row.businessAccountId,
    businessName: row.businessName,
    status: row.status,
    source: row.source,
    qualityRating: row.qualityRating,
    tokenExpiresAt: row.tokenExpiresAt?.toISOString() ?? null,
    lastVerifiedAt: row.lastVerifiedAt?.toISOString() ?? null,
    lastEventAt: row.lastEventAt?.toISOString() ?? null,
    receiving: isReceiving(row),
    onBizApp: row.onBizApp,
    sync: syncViewOf(row),
    failureReason: row.failureReason,
  };
}

function describePhone(phone: PhoneNumberDetails): string {
  const number = phone.display_phone_number ?? `id ${phone.id}`;
  const name = phone.verified_name ? ` · ${phone.verified_name}` : "";
  const quality = phone.quality_rating ? ` · quality ${phone.quality_rating}` : "";

  return `${number}${name}${quality}`;
}

function describeBusiness(business: BusinessDetails): string {
  const name = business.name ?? `id ${business.id}`;
  const status = business.verification_status
    ? ` · ${business.verification_status}`
    : "";

  return `${name}${status}`;
}

/**
 * Stored phone facts plus whatever the live read returned. Blank strings become
 * null so the card can decide between "nothing set" and "nothing fetched".
 */
function profileFrom(
  row: ProfileRow,
  live: BusinessProfileDetails | null,
): BusinessProfileFacts {
  return {
    verifiedName: row.verifiedName,
    displayPhoneNumber: row.displayPhoneNumber,
    qualityRating: row.qualityRating,
    about: live?.about?.trim() || null,
    address: live?.address?.trim() || null,
    description: live?.description?.trim() || null,
    email: live?.email?.trim() || null,
    websites: (live?.websites ?? []).map((site) => site.trim()).filter(Boolean),
    vertical: live?.vertical?.trim() || null,
    pictureUrl: live?.profile_picture_url?.trim() || null,
  };
}

/**
 * Meta's short link is `https://wa.me/message/{code}`. It is rebuilt from the
 * code when the reply omits it, because the code is the one part every reply
 * carries and the pattern is fixed rather than customer-specific.
 */
function qrFrom(details: QrCodeDetails): QrCodeFacts {
  const code = details.code.trim();

  return {
    code,
    prefilledMessage: details.prefilled_message?.trim() ?? "",
    shortLink: details.deep_link_url?.trim() || `https://wa.me/message/${code}`,
    imageUrl: details.qr_image_url?.trim() || null,
  };
}

/** One sentence a customer can act on, without Meta's error envelope. */
function explain(error: unknown): string {
  if (error instanceof MetaShapeError || error instanceof MetaTransportError) {
    return error.message;
  }

  if (error instanceof MetaRequestError) {
    return error.explanation;
  }

  return error instanceof Error ? error.message : "Unexpected failure.";
}

/** Meta's WABA-level call throttle: (#80008) too many calls to this account. */
const META_THROTTLED = 80008;

function isThrottled(error: unknown): boolean {
  return error instanceof MetaRequestError && error.code === META_THROTTLED;
}

/**
 * #80008 is a quota on the whole WhatsApp Business account, not a fault in the
 * request. The customer gets the one thing that helps — wait — and the UI gets
 * a code it can put the Connect button on a cool-down for.
 *
 * When the circuit breaker already knows how long is left, the sentence says
 * that instead of the default half hour.
 */
function throttled(remainingMs?: number): BadGatewayException {
  const minutes = remainingMs
    ? Math.max(1, Math.ceil(remainingMs / 60_000))
    : 30;
  const wait = minutes === 1 ? "about 1 minute" : `about ${minutes} minutes`;

  return new BadGatewayException({
    code: "META_RATE_LIMIT",
    message: `Meta is rate-limiting this WhatsApp Business account (#80008). Wait ${wait} before trying again — retrying sooner keeps the limit in place.`,
  });
}

/**
 * A number choice is good for fifteen minutes and is bound to the workspace
 * that asked. Anything else — tampered, foreign, expired — means start over.
 */
function selectionExpired(): BadRequestException {
  return new BadRequestException({
    code: "SELECTION_EXPIRED",
    message:
      "The number choice expired. Start the Meta connection again to pick a number.",
  });
}

/**
 * Meta tells you which thing it refused through its error code plus the id it
 * quotes in the message. Observed live: no token ⇒ 400/104, rejected token ⇒
 * 401/400/190, unknown object or version ⇒ 400/100 with the offender quoted.
 */
function blame(
  error: unknown,
  version: string,
  node: string,
): { kind: Blame; detail: string } {
  if (error instanceof MetaTransportError) {
    return { kind: "transport", detail: error.message };
  }

  if (error instanceof MetaRequestError) {
    const message = error.body.message.trim() || `HTTP ${error.status}`;

    // 190 is "invalid token"; 463 is specifically "session expired". A revoked
    // token and an expired one need different fixes, so they must not share a
    // sentence.
    if (error.code === 190 && error.body.error_subcode === 463) {
      return {
        kind: "expired",
        detail:
          "Meta says this connection's token has expired. Reconnect it with the one-click button on this screen.",
      };
    }

    if (error.code === 190) {
      return {
        kind: "accessToken",
        detail: `Meta rejected the access token: ${message}`,
      };
    }

    if (error.code === 104) {
      return {
        kind: "accessToken",
        detail: "Meta received no usable access token for this request.",
      };
    }

    if (error.code === 100) {
      // The quoted id decides it: the version is the culprit only when Meta
      // quotes the version itself.
      if (message.includes(version)) {
        return {
          kind: "graphVersion",
          detail: `Meta does not serve API version ${version}.`,
        };
      }

      if (message.includes(node)) {
        return {
          kind: "node",
          detail: "Meta found no object with this id, or the token cannot access it.",
        };
      }
    }

    return {
      kind: error.status === 401 || error.status === 403 ? "accessToken" : "unknown",
      detail: `Meta refused the request: ${message}`,
    };
  }

  return {
    kind: "unknown",
    detail: error instanceof Error ? error.message : "Unexpected failure.",
  };
}
