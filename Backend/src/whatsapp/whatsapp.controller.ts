import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";

import type { AuthClaims } from "../auth/auth.types";
import { CurrentUser } from "../auth/current-user.decorator";
import { SupabaseAuthGuard } from "../auth/supabase-auth.guard";
import { RequiresModule, Roles } from "../workspaces/workspace-roles.decorator";
import { WorkspaceRolesGuard } from "../workspaces/workspace-roles.guard";
import { ConnectWhatsAppDto } from "./dto/connect-whatsapp.dto";
import { EmbeddedSignupDto } from "./dto/embedded-signup.dto";
import { CreateQrCodeDto, UpdateQrCodeDto } from "./dto/qr-code.dto";
import { RenameAccountDto } from "./dto/rename-account.dto";
import { WhatsAppService } from "./whatsapp.service";

@Controller("v1/whatsapp")
@UseGuards(SupabaseAuthGuard, WorkspaceRolesGuard)
export class WhatsAppController {
  constructor(private readonly whatsapp: WhatsAppService) {}

  /**
   * POST /api/v1/whatsapp/connect — verify the five details against Meta and
   * store them only if every check passes. The verify token is generated here.
   *
   * 200 with `ok: false` rather than a 4xx: the verdict *is* the payload, and
   * the client needs the per-check breakdown to say which field to fix.
   * A tighter ceiling than the global one because each call reaches Meta.
   */
  @Post("connect")
  @Roles("OWNER")
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  connect(
    @CurrentUser() claims: AuthClaims,
    @Body() dto: ConnectWhatsAppDto,
  ) {
    return this.whatsapp.connect(claims, dto);
  }

  /**
   * GET /api/v1/whatsapp/signup-config — whether this server can run Meta's
   * one-click dialog, plus the two ids the browser SDK needs. No Graph call.
   *
   * Owner-only: these ids launch the Facebook dialog that would replace the
   * workspace's number, so the only caller is the connect screen the owner
   * sees. A member's screen never asks, and a member who asks anyway gets the
   * same 403 as `connect` instead of a prompt to link a number.
   */
  @Get("signup-config")
  @Roles("OWNER")
  signupConfig() {
    return this.whatsapp.signupConfig();
  }

  /**
   * POST /api/v1/whatsapp/embedded-signup — the browser forwards the code and
   * the two ids Meta's dialog returned; the server does the rest.
   *
   * A coexistence finish over a WABA holding several numbers answers 409
   * `NUMBER_CHOICE_REQUIRED` with the list and a sealed `selectionToken`; the
   * browser then resubmits `{ selectionToken, phoneNumberId }` so the spent
   * single-use code is never replayed.
   *
   * Unlike `connect`, a refusal is a 4xx/5xx with one readable sentence: there
   * is no per-field breakdown to render because the customer typed nothing.
   */
  @Post("embedded-signup")
  @Roles("OWNER")
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  embeddedSignup(
    @CurrentUser() claims: AuthClaims,
    @Body() dto: EmbeddedSignupDto,
  ) {
    return this.whatsapp.connectEmbedded(claims, dto);
  }

  /**
   * GET /api/v1/whatsapp/accounts — every number the workspace holds, default
   * first. Safe public facts only: a member sees labels and health, never a
   * token, hint or verify secret.
   */
  @Get("accounts")
  accounts(@CurrentUser() claims: AuthClaims) {
    return this.whatsapp.listAccounts(claims);
  }

  /** Per-number connection details, including the verify token for manual rows. */
  @Get("accounts/:id/connection")
  @Roles("OWNER")
  accountConnection(
    @CurrentUser() claims: AuthClaims,
    @Param("id") id: string,
  ) {
    return this.whatsapp.accountConnection(claims, id);
  }

  /** PATCH /accounts/:id — rename a number; an empty label clears it. */
  @Patch("accounts/:id")
  @Roles("OWNER")
  renameAccount(
    @CurrentUser() claims: AuthClaims,
    @Param("id") id: string,
    @Body() dto: RenameAccountDto,
  ) {
    return this.whatsapp.renameAccount(claims, id, dto);
  }

  /** POST /accounts/:id/default — move the workspace default transactionally. */
  @Post("accounts/:id/default")
  @Roles("OWNER")
  @HttpCode(200)
  setDefaultAccount(
    @CurrentUser() claims: AuthClaims,
    @Param("id") id: string,
  ) {
    return this.whatsapp.setDefaultAccount(claims, id);
  }

  /** Re-check this number against Meta; other numbers are untouched. */
  @Post("accounts/:id/check")
  @Roles("OWNER")
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  checkAccount(@CurrentUser() claims: AuthClaims, @Param("id") id: string) {
    return this.whatsapp.checkAccount(claims, id);
  }

  /** Coexistence sync retry for this number only. */
  @Post("accounts/:id/sync")
  @Roles("OWNER")
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  syncAccount(@CurrentUser() claims: AuthClaims, @Param("id") id: string) {
    return this.whatsapp.syncAccount(claims, id);
  }

  /** Business profile for this number; members may read it. */
  @Get("accounts/:id/profile")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  accountProfile(@CurrentUser() claims: AuthClaims, @Param("id") id: string) {
    return this.whatsapp.profileForAccount(claims, id);
  }

  /** Soft-disconnect this number; history stays and other numbers stay live. */
  @Delete("accounts/:id")
  @Roles("OWNER")
  disconnectAccount(
    @CurrentUser() claims: AuthClaims,
    @Param("id") id: string,
  ) {
    return this.whatsapp.disconnectAccount(claims, id);
  }

  /** New verify token for one manual number; handshake reset on that row only. */
  @Post("accounts/:id/verify-token/rotate")
  @Roles("OWNER")
  @HttpCode(200)
  rotateAccountVerifyToken(
    @CurrentUser() claims: AuthClaims,
    @Param("id") id: string,
  ) {
    return this.whatsapp.rotateVerifyTokenForAccount(claims, id);
  }

  /**
   * GET /api/v1/whatsapp/connection — the stored connection, the stage it
   * belongs to, and the two values Meta's console asks for.
   *
   * Owner-only: the payload carries the full verify token for a manually
   * connected number, so an invited member reads the connection through
   * `/status` (the safe subset) and never through this route.
   */
  @Get("connection")
  @Roles("OWNER")
  connection(@CurrentUser() claims: AuthClaims) {
    return this.whatsapp.connection(claims);
  }

  /**
   * POST /api/v1/whatsapp/connection/sync — asks Meta again for whatever the
   * 24-hour synchronisation is still missing.
   *
   * Throttled like `connect`: every accepted call reaches Graph, and Meta
   * allows each kind once, so a stray tap must not become a loop.
   */
  @Post("connection/sync")
  @Roles("OWNER")
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  syncConnection(@CurrentUser() claims: AuthClaims) {
    return this.whatsapp.syncNow(claims);
  }

  /**
   * GET /api/v1/whatsapp/profile — the business profile customers see, read
   * from Meta for the stored number. `accountId` picks one number; blank keeps
   * the default number. Throttled like `connect` because every call is a Graph
   * request rather than a database read.
   */
  @Get("profile")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  profile(
    @CurrentUser() claims: AuthClaims,
    @Query("accountId") accountId?: string,
  ) {
    return this.whatsapp.profileFor(claims, accountId);
  }

  /** POST /api/v1/whatsapp/verify-token/rotate — new token, handshake reset. */
  @Post("verify-token/rotate")
  @Roles("OWNER")
  @HttpCode(200)
  rotateVerifyToken(@CurrentUser() claims: AuthClaims) {
    return this.whatsapp.rotateVerifyToken(claims);
  }

  /**
   * QR codes and short links, all four operations on Meta's `message_qrdls`
   * edge. Throttled like `connect`: every one of these is a Graph request, and
   * a scan or a poster is the only way to learn anything from them afterwards —
   * Meta reports no scan statistics.
   */
  @Get("qr-codes")
  @RequiresModule("qr-codes")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  qrCodes(
    @CurrentUser() claims: AuthClaims,
    @Query("accountId") accountId?: string,
  ) {
    return this.whatsapp.qrCodes(claims, accountId);
  }

  @Post("qr-codes")
  @RequiresModule("qr-codes")
  @Roles("OWNER")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  createQrCode(
    @CurrentUser() claims: AuthClaims,
    @Body() dto: CreateQrCodeDto,
    @Query("accountId") accountId?: string,
  ) {
    return this.whatsapp.createQrCode(claims, dto, accountId);
  }

  /** PATCH, not PUT: the prefilled message is the only field being replaced. */
  @Patch("qr-codes/:code")
  @RequiresModule("qr-codes")
  @Roles("OWNER")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  updateQrCode(
    @CurrentUser() claims: AuthClaims,
    @Param("code") code: string,
    @Body() dto: UpdateQrCodeDto,
    @Query("accountId") accountId?: string,
  ) {
    return this.whatsapp.updateQrCode(claims, code, dto, accountId);
  }

  @Delete("qr-codes/:code")
  @RequiresModule("qr-codes")
  @Roles("OWNER")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  deleteQrCode(
    @CurrentUser() claims: AuthClaims,
    @Param("code") code: string,
    @Query("accountId") accountId?: string,
  ) {
    return this.whatsapp.removeQrCode(claims, code, accountId);
  }

  /**
   * GET /api/v1/whatsapp/status — what the sidebar dot reads. Cached for
   * WHATSAPP_STATUS_TTL_MS, so a page load is not automatically a Meta call.
   */
  @Get("status")
  status(@CurrentUser() claims: AuthClaims) {
    return this.whatsapp.status(claims);
  }

  /** POST /api/v1/whatsapp/check — the same re-check, forced past the cache. */
  @Post("check")
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  check(@CurrentUser() claims: AuthClaims) {
    return this.whatsapp.recheckNow(claims);
  }

  /** DELETE /api/v1/whatsapp/connection — forget the stored credentials. */
  @Delete("connection")
  @Roles("OWNER")
  disconnect(@CurrentUser() claims: AuthClaims) {
    return this.whatsapp.disconnect(claims);
  }
}
