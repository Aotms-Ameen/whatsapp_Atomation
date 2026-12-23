import type { ConfigService } from "@nestjs/config";

/**
 * How many live WhatsApp numbers one workspace may hold until real per-plan
 * limits are confirmed. The cap is a safety net, not a billing rule: it is
 * read from the server environment so it cannot be bypassed by the browser.
 */
export const DEFAULT_MAX_NUMBERS_PER_WORKSPACE = 10;

export function maxNumbersPerWorkspace(
  config: Pick<ConfigService, "get">,
): number {
  try {
    const raw = config.get<string>("WHATSAPP_MAX_NUMBERS_PER_WORKSPACE");
    const parsed =
      typeof raw === "string"
        ? Number(raw)
        : typeof raw === "number"
          ? raw
          : NaN;

    if (Number.isFinite(parsed) && parsed >= 1) return Math.floor(parsed);
  } catch {
    // Fall through to the default.
  }

  return DEFAULT_MAX_NUMBERS_PER_WORKSPACE;
}
