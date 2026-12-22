import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";

import type { AuthClaims } from "../auth/auth.types";
import { CurrentUser } from "../auth/current-user.decorator";
import { SupabaseAuthGuard } from "../auth/supabase-auth.guard";
import { RequiresModule, Roles } from "../workspaces/workspace-roles.decorator";
import { WorkspaceRolesGuard } from "../workspaces/workspace-roles.guard";
import { CreateContactDto, ImportContactsDto, UpdateContactDto } from "./contacts.dto";
import { ContactsService } from "./contacts.service";

/**
 * The workspace contact list's HTTP surface.
 *
 * The whole surface sits behind the `contacts` module, so an owner who
 * switches Contacts off for a role takes the list and its writes away with
 * it. Reading is open to every member who has the module; writing is a
 * manager's job, the same as running campaigns. Every route resolves its
 * workspace from the token, so a contact id from another tenant answers 404
 * exactly like a missing one.
 */
@Controller("v1/contacts")
@RequiresModule("contacts")
@UseGuards(SupabaseAuthGuard, WorkspaceRolesGuard)
export class ContactsController {
  constructor(private readonly contacts: ContactsService) {}

  /** GET /api/v1/contacts — the workspace's own contacts, newest first. */
  @Get()
  list(@CurrentUser() claims: AuthClaims) {
    return this.contacts.list(claims);
  }

  /** POST /api/v1/contacts — add one contact by hand. */
  @Post()
  @Roles("MANAGER")
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  create(@CurrentUser() claims: AuthClaims, @Body() dto: CreateContactDto) {
    return this.contacts.create(claims, dto);
  }

  /**
   * POST /api/v1/contacts/import — add a spreadsheet of contacts. Declared
   * before `:id` routes so `import` is never read as a contact id.
   */
  @Post("import")
  @Roles("MANAGER")
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  importContacts(@CurrentUser() claims: AuthClaims, @Body() dto: ImportContactsDto) {
    return this.contacts.importContacts(claims, dto);
  }

  /** PATCH /api/v1/contacts/:id — edit a name, number, email or identity. */
  @Patch(":id")
  @Roles("MANAGER")
  update(
    @CurrentUser() claims: AuthClaims,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateContactDto,
  ) {
    return this.contacts.update(claims, id, dto);
  }

  /** DELETE /api/v1/contacts/:id — refused once the contact has history. */
  @Delete(":id")
  @Roles("MANAGER")
  remove(@CurrentUser() claims: AuthClaims, @Param("id", ParseUUIDPipe) id: string) {
    return this.contacts.remove(claims, id);
  }
}
