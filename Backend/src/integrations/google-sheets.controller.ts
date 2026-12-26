import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";

import type { AuthClaims } from "../auth/auth.types";
import { CurrentUser } from "../auth/current-user.decorator";
import { SupabaseAuthGuard } from "../auth/supabase-auth.guard";
import { RequiresModule, Roles } from "../workspaces/workspace-roles.decorator";
import { WorkspaceRolesGuard } from "../workspaces/workspace-roles.guard";
import { CreateGoogleSheetConnectionDto, SheetUrlDto } from "./google-sheets.dto";
import { GoogleSheetsService } from "./google-sheets.service";

/**
 * Google Sheets connections for the standalone Integrations module.
 *
 * The whole surface sits behind the `integrations` module, so an owner who
 * switches Integrations off takes the screen and its endpoints away with it.
 * Reading the list is open to every member who has the module; testing,
 * connecting and removing are a manager's job. Every route resolves its
 * workspace from the token.
 */
@Controller("v1/integrations/google-sheets")
@RequiresModule("integrations")
@UseGuards(SupabaseAuthGuard, WorkspaceRolesGuard)
export class GoogleSheetsController {
  constructor(private readonly sheets: GoogleSheetsService) {}

  /** GET /api/v1/integrations/google-sheets/connections — saved connections, newest first. */
  @Get("connections")
  list(@CurrentUser() claims: AuthClaims) {
    return this.sheets.list(claims);
  }

  /** POST /api/v1/integrations/google-sheets/preview — read columns without saving. */
  @Post("preview")
  @Roles("MANAGER")
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  preview(@CurrentUser() claims: AuthClaims, @Body() dto: SheetUrlDto) {
    return this.sheets.preview(claims, dto);
  }

  /** POST /api/v1/integrations/google-sheets/connections — verify and save a sheet. */
  @Post("connections")
  @Roles("MANAGER")
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  create(@CurrentUser() claims: AuthClaims, @Body() dto: CreateGoogleSheetConnectionDto) {
    return this.sheets.create(claims, dto);
  }

  /** DELETE /api/v1/integrations/google-sheets/connections/:id — unlink a sheet. */
  @Delete("connections/:id")
  @Roles("MANAGER")
  remove(@CurrentUser() claims: AuthClaims, @Param("id", ParseUUIDPipe) id: string) {
    return this.sheets.remove(claims, id);
  }
}
