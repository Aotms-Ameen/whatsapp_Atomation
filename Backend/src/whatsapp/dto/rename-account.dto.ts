import { Transform } from "class-transformer";
import { IsString, MaxLength } from "class-validator";

/**
 * A number's label is what the switcher and cards show, so it is trimmed and
 * capped. An empty string is accepted on purpose: it clears the label and the
 * screen falls back to the number's digits.
 */
const LABEL_MAX = 60;

const trimmed = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;

export class RenameAccountDto {
  @Transform(trimmed)
  @IsString({ message: "A number label must be text." })
  @MaxLength(LABEL_MAX, {
    message: `A number label can be at most ${LABEL_MAX} characters.`,
  })
  label!: string;
}
