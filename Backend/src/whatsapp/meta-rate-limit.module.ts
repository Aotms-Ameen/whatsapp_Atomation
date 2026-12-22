import { Module } from "@nestjs/common";

import { MetaRateLimitService } from "./meta-rate-limit";

/**
 * Its own leaf module so every Graph client — the WhatsApp one and the inbox
 * one — can share the same breaker without importing each other's module and
 * creating a cycle.
 */
@Module({
  providers: [MetaRateLimitService],
  exports: [MetaRateLimitService],
})
export class MetaRateLimitModule {}
