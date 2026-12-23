import { Transform } from "class-transformer";
import {
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from "class-validator";

/**
 * Meta's dialog posts its result to the browser, which then forwards the three
 * values here. They are trimmed first so a stray space from copy-paste is not
 * reported as an invalid code.
 */
const trimmed = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;

/**
 * What the browser collected from Meta's Embedded Signup dialog. No token and
 * no secret: the code is traded for a token server-side, so the customer never
 * handles a credential at all.
 */
export class EmbeddedSignupDto {
  /**
   * Single-use, expires in minutes. Absent only on a continuation request that
   * carries `selectionToken` instead — Meta has already spent the code there.
   */
  @ValidateIf((input: EmbeddedSignupDto) => !input.selectionToken)
  @Transform(trimmed)
  @IsString()
  @MinLength(10, { message: "The signup code looks truncated. Try the button again." })
  @MaxLength(2048, { message: "The signup code is too long to be a Meta code." })
  code?: string;

  /** WhatsApp Business Account id chosen inside the dialog. */
  @ValidateIf((input: EmbeddedSignupDto) => !input.selectionToken)
  @Transform(trimmed)
  @IsString()
  @Matches(/^\d{5,25}$/, { message: "Business account ID is numeric, e.g. 1022..." })
  wabaId?: string;

  /**
   * Continuation token returned with `NUMBER_CHOICE_REQUIRED` when the WABA
   * holds several numbers and the dialog named none. It carries the already
   * exchanged token in sealed form so the spent signup code is never reused.
   */
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @MaxLength(8192, { message: "The number selection token is too long." })
  selectionToken?: string;

  /**
   * The number's id, not the number itself.
   *
   * Optional because a coexistence finish — a number that stays in use in the
   * WhatsApp Business app — reports the business account only. The server then
   * resolves the number from the authorised account.
   */
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @Matches(/^\d{5,25}$/, { message: "Phone number ID is numeric, e.g. 1098..." })
  phoneNumberId?: string;
}
