import { IsOptional, IsString, MaxLength } from "class-validator";

/**
 * The summary's optional number scope.
 *
 * Absent counts every number the caller can open, which is the answer a
 * single-number workspace has always received; naming a number scopes the
 * counters to its own threads and returns that number's channel facts.
 */
export class SummaryQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  accountId?: string;
}
