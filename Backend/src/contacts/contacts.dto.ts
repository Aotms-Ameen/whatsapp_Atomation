import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsString,
  Length,
  ValidateNested,
} from "class-validator";

import { MAX_IMPORT_ROWS, RecipientRowDto } from "../campaigns/dto/add-recipients.dto";

/** A spreadsheet cell arrives as text; a stray newline is not a value. */
const trimmed = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;

/**
 * One contact typed by hand. `phone` is only loosely checked here: the number
 * is cleaned and validated by `normaliseWaId`, which can explain a bad one far
 * better than a validation message can.
 */
export class CreateContactDto {
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @Length(0, 120, { message: "A name is at most 120 characters." })
  name?: string;

  @Transform(trimmed)
  @IsString({ message: "A phone number arrives as text." })
  @Length(1, 40, { message: "A phone number is 1 to 40 characters." })
  phone!: string;

  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @Length(0, 160, { message: "An email is at most 160 characters." })
  email?: string;

  /** The customer's own reference: membership, order, CRM id. */
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @Length(0, 120, { message: "An identity is at most 120 characters." })
  identity?: string;

  /** Free-form address-book labels. Cleaned and capped by the service. */
  @IsOptional()
  @IsArray({ message: "Labels arrive as a list." })
  @ArrayMaxSize(50, { message: "Keep labels to 50 entries or fewer." })
  @IsString({ each: true, message: "Each label arrives as text." })
  tags?: string[];
}

/** An edit sends only the fields it wants changed. Empty text clears a label. */
export class UpdateContactDto {
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @Length(0, 120, { message: "A name is at most 120 characters." })
  name?: string;

  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @Length(1, 40, { message: "A phone number is 1 to 40 characters." })
  phone?: string;

  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @Length(0, 160, { message: "An email is at most 160 characters." })
  email?: string;

  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @Length(0, 120, { message: "An identity is at most 120 characters." })
  identity?: string;

  @IsOptional()
  @IsArray({ message: "Labels arrive as a list." })
  @ArrayMaxSize(50, { message: "Keep labels to 50 entries or fewer." })
  @IsString({ each: true, message: "Each label arrives as text." })
  tags?: string[];
}

/**
 * One sheet row for the workspace address book. Same phone/name/email/identity
 * shape as a campaign row, plus free-form labels the import merges in.
 */
export class ImportContactRowDto extends RecipientRowDto {
  @IsOptional()
  @IsArray({ message: "Labels arrive as a list." })
  @ArrayMaxSize(50, { message: "Keep labels to 50 entries or fewer." })
  @IsString({ each: true, message: "Each label arrives as text." })
  tags?: string[];
}

/** The same row shape campaign lists use, so a sheet imports identically. */
export class ImportContactsDto {
  @IsArray({ message: "Send the rows as a list." })
  @ArrayMinSize(1, { message: "Add at least one row." })
  @ArrayMaxSize(MAX_IMPORT_ROWS, {
    message: `One import carries at most ${MAX_IMPORT_ROWS} rows. Split the file and add the rest.`,
  })
  @ValidateNested({ each: true })
  @Type(() => ImportContactRowDto)
  contacts!: ImportContactRowDto[];
}
