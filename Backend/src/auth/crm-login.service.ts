import {
  ForbiddenException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { PrismaService } from "../prisma/prisma.service";
import { judgeCrmProfile, type CrmProfile } from "./crm-staff";

/** What the browser needs to open its Supabase session. */
export interface CrmExchangeResult {
  email: string;
  tokenHash: string;
  verificationType: string;
}

const TIMEOUT_MS = 8_000;

const text = (value: unknown) => (typeof value === "string" ? value.trim().toLowerCase() : "");

function parseAllowedEmails(raw?: string): Set<string> {
  const source = raw && raw.trim().length > 0 ? raw : "ameen@aotms.in";
  return new Set(
    source
      .split(",")
      .map((entry) => entry.trim().toLowerCase())
      .filter(Boolean),
  );
}

/**
 * Turns a CRM session into a session on this platform, for AOTMS's own staff.
 *
 * The browser signs in to the CRM itself (password, and the CRM's own two-step
 * code when the account has one), so the password never passes through here.
 * It then hands this API the CRM token. This service:
 *
 *  1. asks the CRM who the token belongs to (`GET /auth/me`) — the CRM is the
 *     only judge of that token;
 *  2. refuses anyone who is not AOTMS staff (see `judgeCrmProfile`);
 *  3. makes sure a Supabase user exists for the same address, then asks
 *     Supabase for a one-time sign-in token for it;
 *  4. puts the person in AOTMS's workspace if they are not in it yet.
 *
 * The one-time token goes back to the browser, which redeems it with
 * `verifyOtp` and from then on is signed in like anyone else.
 */
@Injectable()
export class CrmLoginService {
  private readonly logger = new Logger(CrmLoginService.name);
  private readonly crmApi: string;
  private readonly supabaseUrl: string;
  private readonly secretKey?: string;
  private readonly workspaceId?: string;
  private readonly allowedEmails: Set<string>;

  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    this.crmApi = config.getOrThrow<string>("CRM_API_URL").replace(/\/+$/, "");
    this.supabaseUrl = config.getOrThrow<string>("SUPABASE_URL").replace(/\/+$/, "");
    this.secretKey =
      config.get<string>("SUPABASE_SECRET_KEY") ?? config.get<string>("SUPABASE_SERVICE_ROLE_KEY");
    this.workspaceId = config.get<string>("AOTMS_WORKSPACE_ID");
    this.allowedEmails = parseAllowedEmails(config.get<string>("CRM_ALLOWED_EMAILS"));
  }

  async exchange(crmToken: string): Promise<CrmExchangeResult> {
    if (!this.secretKey || !this.workspaceId) {
      throw new ServiceUnavailableException("AOTMS staff sign-in is not configured on this server.");
    }

    const verdict = judgeCrmProfile(await this.crmProfile(crmToken));
    if (!verdict.ok) {
      throw new ForbiddenException(
        verdict.reason === "client-account"
          ? "This CRM account belongs to a client business. Sign in with your business email and password instead."
          : verdict.reason === "no-access"
            ? "WhatsApp is not part of your access. Ask your admin if you need it."
            : "Your CRM account cannot sign in right now. Ask your admin to check it.",
      );
    }

    if (!this.allowedEmails.has(verdict.email.trim().toLowerCase())) {
      throw new ForbiddenException(
        "CRM access on this platform is restricted to authorised AOTMS accounts. Sign in with your business email and password instead.",
      );
    }

    const workspace = await this.prisma.workspace.findUnique({
      where: { id: this.workspaceId },
      select: { id: true },
    });
    if (!workspace) {
      this.logger.error("AOTMS_WORKSPACE_ID names a workspace that does not exist");
      throw new ServiceUnavailableException("AOTMS staff sign-in is not configured on this server.");
    }

    await this.ensureSupabaseUser(verdict.email, verdict.fullName);
    const link = await this.generateLink(verdict.email);

    const user = await this.prisma.user.upsert({
      where: { id: link.userId },
      create: { id: link.userId, email: verdict.email, fullName: verdict.fullName },
      update: { email: verdict.email },
      select: { id: true },
    });

    // An existing seat keeps its role: the workspace's owner may have changed
    // it on the Team screen, and a sign-in must not undo that.
    await this.prisma.workspaceMember.upsert({
      where: { workspaceId_userId: { workspaceId: workspace.id, userId: user.id } },
      create: {
        workspaceId: workspace.id,
        userId: user.id,
        role: verdict.role,
        designation: verdict.designation,
      },
      update: {},
    });

    return { email: verdict.email, tokenHash: link.tokenHash, verificationType: link.verificationType };
  }

  /**
   * Takes AOTMS staff who no longer have WhatsApp in the CRM off AOTMS's
   * workspace, so a session opened earlier stops working too.
   *
   * The CRM calls this with a short-lived ticket. The ticket is not trusted
   * here: it is handed back to the CRM, which answers with the addresses. Only
   * AOTMS's workspace is touched, and never its owner. Their open follow-ups go
   * to the owner and their chats become unassigned, as on the Team screen.
   */
  async syncAccess(ticket: string): Promise<{ removed: number }> {
    if (!this.workspaceId) throw new ServiceUnavailableException("AOTMS staff sign-in is not configured on this server.");

    const response = await fetch(`${this.crmApi}/auth/whatsapp-access`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ ticket }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch(() => null);
    if (response?.status === 401) throw new UnauthorizedException("Invalid or expired ticket.");
    const body = (response?.ok ? await response.json().catch(() => null) : null) as { refused?: unknown } | null;
    if (!Array.isArray(body?.refused)) throw new ServiceUnavailableException("The CRM could not be reached. Try again in a moment.");

    const refused = body.refused.map(text).filter((email): email is string => Boolean(email));
    const workspaceId = this.workspaceId;
    const workspace = await this.prisma.workspace.findUnique({ where: { id: workspaceId }, select: { ownerId: true } });
    if (!workspace || refused.length === 0) return { removed: 0 };

    const seats = await this.prisma.workspaceMember.findMany({
      where: {
        workspaceId,
        role: { not: "OWNER" },
        userId: { not: workspace.ownerId },
        user: { email: { in: refused, mode: "insensitive" } },
      },
      select: { userId: true },
    });
    const userIds = seats.map((seat) => seat.userId);
    if (userIds.length === 0) return { removed: 0 };

    const assigned = { workspaceId, assignedToUserId: { in: userIds } };
    const [gone] = await this.prisma.$transaction([
      this.prisma.workspaceMember.deleteMany({ where: { workspaceId, userId: { in: userIds }, role: { not: "OWNER" } } }),
      this.prisma.followUpTask.updateMany({ where: { ...assigned, status: "OPEN" }, data: { assignedToUserId: workspace.ownerId } }),
      this.prisma.conversation.updateMany({ where: assigned, data: { assignedToUserId: null } }),
    ]);
    this.logger.log(`Removed ${gone.count} AOTMS seat(s) without WhatsApp access in the CRM.`);
    return { removed: gone.count };
  }

  /** The CRM's profile for this token, or 401 when the CRM does not accept it. */
  private async crmProfile(crmToken: string): Promise<CrmProfile> {
    let response: Response;
    try {
      response = await fetch(`${this.crmApi}/auth/me`, {
        headers: { Authorization: `Bearer ${crmToken}`, Accept: "application/json" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.warn(`CRM could not be reached: ${error instanceof Error ? error.message : "unknown error"}`);
      throw new ServiceUnavailableException("The CRM could not be reached. Try again in a moment.");
    }

    if (response.status === 401 || response.status === 403) {
      throw new UnauthorizedException("Your CRM session has ended. Sign in again.");
    }
    if (!response.ok) {
      this.logger.warn(`CRM /auth/me answered ${response.status}`);
      throw new ServiceUnavailableException("The CRM could not confirm your account. Try again in a moment.");
    }

    const body = (await response.json().catch(() => null)) as { user?: CrmProfile } | null;
    if (!body?.user) throw new UnauthorizedException("Your CRM session has ended. Sign in again.");
    return body.user;
  }

  private adminHeaders() {
    return {
      apikey: this.secretKey!,
      Authorization: `Bearer ${this.secretKey}`,
      "Content-Type": "application/json",
    };
  }

  /**
   * Creates the Supabase user, already confirmed, if the address has none.
   * "Already registered" is the normal answer for anyone who has signed in
   * before, so it is not an error.
   */
  private async ensureSupabaseUser(email: string, fullName: string | null) {
    const response = await fetch(`${this.supabaseUrl}/auth/v1/admin/users`, {
      method: "POST",
      headers: this.adminHeaders(),
      body: JSON.stringify({
        email,
        email_confirm: true,
        user_metadata: fullName ? { full_name: fullName } : {},
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch(() => null);

    if (!response) throw new ServiceUnavailableException("Sign-in is unavailable. Try again in a moment.");
    if (response.ok || response.status === 422) return;

    this.logger.warn(`Supabase admin create user answered ${response.status}`);
    throw new ServiceUnavailableException("Sign-in is unavailable. Try again in a moment.");
  }

  /** A one-time magic-link token for the address. Nothing is emailed. */
  private async generateLink(email: string) {
    const response = await fetch(`${this.supabaseUrl}/auth/v1/admin/generate_link`, {
      method: "POST",
      headers: this.adminHeaders(),
      body: JSON.stringify({ type: "magiclink", email }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch(() => null);

    if (!response?.ok) {
      this.logger.warn(`Supabase generate_link answered ${response?.status ?? "no response"}`);
      throw new ServiceUnavailableException("Sign-in is unavailable. Try again in a moment.");
    }

    // GoTrue returns the user with the link's properties alongside; newer
    // versions nest them under `properties`. Both shapes are read.
    const body = (await response.json()) as Record<string, unknown> & {
      properties?: Record<string, unknown>;
      user?: { id?: string };
    };
    const props = body.properties ?? body;
    const userId = (body.user?.id ?? body.id) as string | undefined;
    const tokenHash = props.hashed_token as string | undefined;
    const verificationType = (props.verification_type as string | undefined) ?? "magiclink";

    if (!userId || !tokenHash) {
      this.logger.warn("Supabase generate_link answered without a user id or token");
      throw new ServiceUnavailableException("Sign-in is unavailable. Try again in a moment.");
    }
    return { userId, tokenHash, verificationType };
  }
}
