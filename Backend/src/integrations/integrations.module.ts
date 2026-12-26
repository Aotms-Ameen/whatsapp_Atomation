import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module";
import { WorkspacesModule } from "../workspaces/workspaces.module";
import { GoogleSheetsController } from "./google-sheets.controller";
import { GoogleSheetsService } from "./google-sheets.service";

/**
 * Third-party tool connections for the standalone Integrations module.
 * Google Sheets is the first; every other catalog card still opens the tool's
 * own site.
 */
@Module({
  imports: [AuthModule, WorkspacesModule],
  controllers: [GoogleSheetsController],
  providers: [GoogleSheetsService],
})
export class IntegrationsModule {}
