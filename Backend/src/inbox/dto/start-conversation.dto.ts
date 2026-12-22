import { IsUUID } from "class-validator";

/** Find or open the conversation with one address-book contact. */
export class StartConversationDto {
  @IsUUID(undefined, { message: "A contact id is required." })
  contactId!: string;
}
