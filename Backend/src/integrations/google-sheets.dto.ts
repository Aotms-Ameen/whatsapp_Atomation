import { Transform } from "class-transformer";
import { IsOptional, IsString, Length } from "class-validator";

/** A pasted link arrives with stray spaces more often than not. */
const trimmed = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;

/** A Google Sheet link or id, plus the tab/range to read when it is not the first tab. */
export class SheetUrlDto {
  @Transform(trimmed)
  @IsString({ message: "Paste the Google Sheet link or ID." })
  @Length(1, 2000, { message: "A Google Sheet link or ID is at most 2000 characters." })
  urlOrId!: string;

  @IsOptional()
  @Transform(trimmed)
  @IsString({ message: "A tab or range arrives as text." })
  @Length(0, 200, { message: "A tab or range is at most 200 characters." })
  range?: string;
}

export class CreateGoogleSheetConnectionDto extends SheetUrlDto {
  @IsOptional()
  @Transform(trimmed)
  @IsString({ message: "A connection name arrives as text." })
  @Length(0, 120, { message: "A connection name is at most 120 characters." })
  name?: string;
}
