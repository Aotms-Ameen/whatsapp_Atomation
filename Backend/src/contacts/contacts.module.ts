import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module";
import { WorkspacesModule } from "../workspaces/workspaces.module";
import { ContactsController } from "./contacts.controller";
import { ContactsService } from "./contacts.service";

/**
 * The workspace contact list. Contacts are also written by the WhatsApp
 * webhook and campaign list imports; this module is the screen's own surface
 * over the same `contacts` table.
 */
@Module({
  imports: [AuthModule, WorkspacesModule],
  controllers: [ContactsController],
  providers: [ContactsService],
})
export class ContactsModule {}
