import { IsString, MaxLength, MinLength } from "class-validator";

/** The CRM session token the browser got from the CRM's own sign-in. */
export class CrmExchangeDto {
  @IsString()
  @MinLength(20)
  @MaxLength(4096)
  crmToken!: string;
}

/** The CRM's short-lived ticket for reading who may not use WhatsApp. */
export class CrmAccessSyncDto {
  @IsString()
  @MinLength(20)
  @MaxLength(4096)
  ticket!: string;
}
