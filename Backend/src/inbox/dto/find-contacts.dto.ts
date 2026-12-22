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

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  take?: number;
}
