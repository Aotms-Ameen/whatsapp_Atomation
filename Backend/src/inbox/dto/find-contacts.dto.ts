import { Type } from "class-transformer";
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from "class-validator";

/**
 * Contact lookup for the inbox search box.
 *
 * An empty `search` asks for the recommended list: contacts the workspace touched
 * most recently, so a fresh address-book addition surfaces without typing.
 */
export class FindContactsDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  /**
   * The number whose threads the address book marks as already started.
   * Absent means the workspace default, which is what a single-number
   * workspace has always asked for.
   */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  accountId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  take?: number;
}
