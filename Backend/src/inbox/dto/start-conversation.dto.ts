import { IsOptional, IsString, IsUUID, MaxLength } from "class-validator";

/** Find or open the conversation with one address-book contact. */
export class StartConversationDto {
  @IsUUID(undefined, { message: "A contact id is required." })
  contactId!: string;

  /**
   * The number the chat starts on. Absent means the workspace default; a named
   * number must belong to this workspace and still be connected.
   */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  accountId?: string;
}
