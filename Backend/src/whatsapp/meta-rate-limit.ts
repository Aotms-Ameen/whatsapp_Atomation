import { Injectable, Logger, Optional } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

/**
 * Meta's WABA-level call throttle: (#80008) too many calls to this WhatsApp
 * Business account. Distinct from a per-number messaging limit: every read we
 * make against the WABA spends the same quota, and retrying while it is active
 * only extends the wait.
 */
export const META_RATE_LIMIT_CODE = 80008;

/** Usage percentage at which Meta's own headers say we are out of quota. */
const USAGE_THRESHOLD_PERCENT = 100;

/** Default pause after #80008 when Meta's headers give no better estimate. */
const DEFAULT_COOLDOWN_MS = 30 * 60_000;

/** Default pause when the usage headers report the quota is exhausted. */
const DEFAULT_USAGE_COOLDOWN_MS = 5 * 60_000;

/** Never trust a header to lock an account out for longer than a day. */
const MAX_COOLDOWN_MS = 24 * 60 * 60_000;

/**
 * The only response headers read. They carry numbers and timestamps, never a
 * token, and are copied at a bounded length so a malformed proxy response
 * cannot balloon memory or logs.
 */
const RATE_LIMIT_HEADERS = [
  "x-business-use-case-usage",
  "x-app-usage",
  "x-ad-account-usage",
  "retry-after",
] as const;

const HEADER_VALUE_LIMIT = 600;

/**
 * A sanitized snapshot of Meta's rate-limit headers for one response.
 * Every numeric field is nullable because Meta may send only part of them.
 */
export interface MetaRateLimitUsage {
  capturedAt: number;
  /** Whitelisted header names and their bounded raw values. */
  headers: Record<string, string>;
  /** Highest of call_count / total_cputime / total_time across entries. */
  peakPercent: number | null;
  /** `retry-after` expressed in milliseconds from capture time. */
  retryAfterMs: number | null;
  /** Largest `estimated_time_to_regain_access` across entries, in minutes. */
  estimatedRegainAccessMinutes: number | null;
}

export interface BreakerOpenState {
  openedAt: number;
  openUntil: number;
  reason: string;
}

export interface BreakerSnapshot {
  key: string;
  open: boolean;
  openUntil: number | null;
  remainingMs: number;
  reason: string | null;
  lastFailureAt: number | null;
  lastFailureCode: number | null;
  lastSuccessAt: number | null;
  lastUsage: MetaRateLimitUsage | null;
}

interface BreakerRecord {
  openedAt: number | null;
  openUntil: number | null;
  reason: string | null;
  lastFailureAt: number | null;
  lastFailureCode: number | null;
  lastSuccessAt: number | null;
  lastUsage: MetaRateLimitUsage | null;
}

/**
 * Reads Meta's rate-limit response headers without ever throwing.
 *
 * `x-business-use-case-usage` is an object keyed by business asset id, each
 * value usually an array of `{ type, call_count, total_cputime, total_time,
 * estimated_time_to_regain_access }`. `x-app-usage` and `x-ad-account-usage`
 * are single objects with the same percentage fields. Anything unexpected is
 * ignored rather than trusted.
 *
 * When `nodeKey` is supplied, only the business-use-case entry addressed to
 * that node is read. A response can carry usage for several assets; taking
 * the highest of all of them would let one busy WABA open the breaker for an
 * unrelated number or account. Without a key the old whole-header reading is
 * kept for callers that parse headers on their own.
 */
export function parseRateLimitHeaders(
  headers: Headers | null | undefined,
  now = Date.now(),
  nodeKey?: string | null,
): MetaRateLimitUsage | null {
  if (!headers) return null;

  const captured: Record<string, string> = {};

  for (const name of RATE_LIMIT_HEADERS) {
    const value = readHeader(headers, name);
    if (value !== null) captured[name] = value;
  }

  if (Object.keys(captured).length === 0) return null;

  let peakPercent: number | null = null;
  let estimatedRegainAccessMinutes: number | null = null;

  const business = parseJson(captured["x-business-use-case-usage"]);
  if (business !== null) {
    const entries = nodeKey
      ? scopedUsageEntries(business, nodeKey)
      : usageEntries(business);

    for (const entry of entries) {
      peakPercent = maxOf(peakPercent, entry.peakPercent);
      estimatedRegainAccessMinutes = maxOf(
        estimatedRegainAccessMinutes,
        entry.estimatedRegainAccessMinutes,
      );
    }
  }

  for (const name of ["x-app-usage", "x-ad-account-usage"] as const) {
    const parsed = parseJson(captured[name]);
    if (parsed === null) continue;

    for (const entry of usageEntries(parsed)) {
      peakPercent = maxOf(peakPercent, entry.peakPercent);
      estimatedRegainAccessMinutes = maxOf(
        estimatedRegainAccessMinutes,
        entry.estimatedRegainAccessMinutes,
      );
    }
  }

  const retryAfterMs = retryAfterOf(captured["retry-after"], now);

  return {
    capturedAt: now,
    headers: captured,
    peakPercent,
    retryAfterMs,
    estimatedRegainAccessMinutes,
  };
}

/**
 * The Graph object id a request is addressed to: `/{version}/{node}/...`.
 * OAuth, app-level and upload paths are skipped because they spend a different
 * quota than the WABA/phone node the breaker is keyed on.
 */
export function graphNodeKey(url: URL): string | null {
  const segments = url.pathname.split("/").filter(Boolean);
  if (segments.length < 2) return null;

  // The Resumable Upload API is addressed by app id (`/{version}/{app-id}/uploads`)
  // and an upload session id (`/{version}/upload:...`), neither of which is WABA quota.
  if (segments.includes("uploads")) return null;

  let key: string;
  try {
    key = decodeURIComponent(segments[1]);
  } catch {
    return null;
  }

  if (
    !key ||
    key.startsWith("upload:") ||
    key === "oauth" ||
    key === "debug_token" ||
    key === "app"
  ) {
    return null;
  }

  return key;
}

/** True when Meta's answer says the WABA quota is exhausted right now. */
export function isRateLimitError(error: unknown): boolean {
  if (!isRecord(error)) return false;

  if (error.code === META_RATE_LIMIT_CODE) return true;

  if (error.status === 429) return true;

  const usage = usageOf(error);
  return usage !== null && usage.peakPercent !== null && usage.peakPercent >= USAGE_THRESHOLD_PERCENT;
}

/** The sentence shown while the breaker is open, phrased for the customer. */
export function rateLimitCooldownMessage(remainingMs: number): string {
  const minutes = Math.max(1, Math.ceil(remainingMs / 60_000));
  const unit = minutes === 1 ? "minute" : "minutes";

  return `Meta is rate-limiting this WhatsApp Business account (#80008). Live Meta reads are paused for about ${minutes} more ${unit}; cached data is being served instead.`;
}

/**
 * An in-process circuit breaker for Meta rate limits, keyed by the Graph node
 * (WABA or phone number id) a call is addressed to.
 *
 * It opens when Meta answers #80008 (or HTTP 429) and when the usage headers
 * report 100% of the call/time quota spent. While open, read-heavy features
 * skip Meta and serve cached data. Once `openUntil` passes the breaker allows
 * calls again, so an account recovers on its own without a restart.
 *
 * Deliberately advisory for outbound messaging: send paths record usage and
 * errors here but never consult `openFor`, so a limit on analytics reads can
 * never block a customer reply that Meta would still accept.
 */
@Injectable()
export class MetaRateLimitService {
  private readonly logger = new Logger(MetaRateLimitService.name);
  private readonly records = new Map<string, BreakerRecord>();
  private readonly defaultCooldownMs: number;
  private readonly usageCooldownMs: number;

  constructor(@Optional() config?: ConfigService) {
    this.defaultCooldownMs = configuredMs(
      config,
      "META_RATE_LIMIT_COOLDOWN_MS",
      DEFAULT_COOLDOWN_MS,
    );
    this.usageCooldownMs = configuredMs(
      config,
      "META_RATE_LIMIT_USAGE_COOLDOWN_MS",
      DEFAULT_USAGE_COOLDOWN_MS,
    );
  }

  /**
   * The active cooldown for a key, or null when calls may proceed. An expired
   * breaker is closed on read so recovery needs no timer.
   */
  openFor(key: string, now = Date.now()): BreakerOpenState | null {
    const record = this.records.get(key);
    if (!record || record.openUntil === null || record.openedAt === null) return null;

    if (now >= record.openUntil) {
      record.openedAt = null;
      record.openUntil = null;
      record.reason = null;
      return null;
    }

    return {
      openedAt: record.openedAt,
      openUntil: record.openUntil,
      reason: record.reason ?? "Meta rate limit",
    };
  }

  remainingMs(key: string, now = Date.now()): number {
    const open = this.openFor(key, now);
    return open ? Math.max(0, open.openUntil - now) : 0;
  }

  /**
   * Records the headers of any response. Usage at or above 100% opens the
   * breaker even when the call itself succeeded, because the next call will
   * be refused.
   */
  recordUsage(
    key: string | null,
    usage: MetaRateLimitUsage | null,
    now = Date.now(),
  ): BreakerOpenState | null {
    if (!key || !usage) return null;

    const record = this.recordOf(key);
    if (!record.lastUsage || usage.capturedAt >= record.lastUsage.capturedAt) {
      record.lastUsage = usage;
    }

    if (usage.peakPercent !== null && usage.peakPercent >= USAGE_THRESHOLD_PERCENT) {
      const existing = this.openFor(key, now);
      if (existing) return existing;

      const cooldown = Math.max(this.usageCooldownMs, derivedCooldownMs(usage));
      return this.open(record, now, cooldown, `usage headers at ${usage.peakPercent}%`);
    }

    return this.openFor(key, now);
  }

  /**
   * Records a failed call. Only rate-limit failures open the breaker; any
   * other Meta error is left to the caller's normal error path.
   */
  recordError(
    key: string | null,
    error: unknown,
    now = Date.now(),
  ): BreakerOpenState | null {
    if (!key) return null;

    const usage = usageOf(error);

    if (!isRateLimitError(error)) {
      if (usage) return this.recordUsage(key, usage, now);
      return null;
    }

    const record = this.recordOf(key);
    if (usage) record.lastUsage = usage;

    record.lastFailureAt = now;
    record.lastFailureCode = codeOf(error);

    const cooldown = Math.max(this.defaultCooldownMs, derivedCooldownMs(usage));

    return this.open(
      record,
      now,
      cooldown,
      codeOf(error) === META_RATE_LIMIT_CODE
        ? "Meta error #80008"
        : "Meta rate limit",
    );
  }

  /**
   * Clears failure metadata after a successful call, but never closes a breaker
   * that is still in its cooldown — a parallel read failing with #80008 must
   * not be undone by a sibling that happened to succeed.
   */
  recordSuccess(key: string | null, now = Date.now()): void {
    if (!key) return;

    const record = this.recordOf(key);
    record.lastSuccessAt = now;

    if (this.openFor(key, now)) return;

    record.lastFailureAt = null;
    record.lastFailureCode = null;
  }

  snapshot(key: string, now = Date.now()): BreakerSnapshot {
    const record = this.records.get(key);
    const open = this.openFor(key, now);

    return {
      key,
      open: open !== null,
      openUntil: open?.openUntil ?? null,
      remainingMs: open ? Math.max(0, open.openUntil - now) : 0,
      reason: open?.reason ?? null,
      lastFailureAt: record?.lastFailureAt ?? null,
      lastFailureCode: record?.lastFailureCode ?? null,
      lastSuccessAt: record?.lastSuccessAt ?? null,
      lastUsage: record?.lastUsage ?? null,
    };
  }

  /** Drops all breaker state. Intended for tests and operator recovery. */
  reset(): void {
    this.records.clear();
  }

  private recordOf(key: string): BreakerRecord {
    let record = this.records.get(key);

    if (!record) {
      record = {
        openedAt: null,
        openUntil: null,
        reason: null,
        lastFailureAt: null,
        lastFailureCode: null,
        lastSuccessAt: null,
        lastUsage: null,
      };
      this.records.set(key, record);
    }

    return record;
  }

  private open(
    record: BreakerRecord,
    now: number,
    cooldownMs: number,
    reason: string,
  ): BreakerOpenState {
    const until = now + Math.min(Math.max(cooldownMs, 1), MAX_COOLDOWN_MS);

    if (record.openUntil === null || until > record.openUntil) {
      record.openedAt = now;
      record.openUntil = until;
      record.reason = reason;
      this.logger.warn(
        `Meta rate-limit cooldown opened for a Graph node until ${new Date(until).toISOString()} (${reason}).`,
      );
    }

    return {
      openedAt: record.openedAt ?? now,
      openUntil: record.openUntil ?? until,
      reason: record.reason ?? reason,
    };
  }
}

function readHeader(headers: Headers, name: string): string | null {
  try {
    const value = headers.get(name);
    if (typeof value !== "string") return null;

    const trimmed = value.trim();
    return trimmed ? trimmed.slice(0, HEADER_VALUE_LIMIT) : null;
  } catch {
    return null;
  }
}

function parseJson(value: string | undefined): unknown {
  if (!value) return null;

  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}

interface UsageFields {
  peakPercent: number | null;
  estimatedRegainAccessMinutes: number | null;
}

/**
 * The entries addressed to one Graph node only. Business-use-case headers are
 * keyed by asset id; other assets' entries say nothing about this node.
 */
function scopedUsageEntries(value: unknown, nodeKey: string): UsageFields[] {
  if (!isRecord(value)) return [];
  if (!Object.prototype.hasOwnProperty.call(value, nodeKey)) return [];

  return usageEntries(value[nodeKey]);
}

function usageEntries(value: unknown): UsageFields[] {
  if (Array.isArray(value)) {
    return value.flatMap((entry) => entryFields(entry));
  }

  if (isRecord(value)) {
    // `x-business-use-case-usage` nests arrays under each asset id, while
    // `x-app-usage` is the fields directly. Accept either shape.
    if (hasUsageFields(value)) return entryFields(value);

    const out: UsageFields[] = [];
    for (const nested of Object.values(value)) {
      out.push(...usageEntries(nested));
    }
    return out;
  }

  return [];
}

function entryFields(value: unknown): UsageFields[] {
  if (!isRecord(value)) return [];

  const peak = maxOf(
    maxOf(numberOf(value.call_count), numberOf(value.total_cputime)),
    numberOf(value.total_time),
  );

  if (peak === null && value.estimated_time_to_regain_access === undefined) {
    return [];
  }

  return [
    {
      peakPercent: peak,
      estimatedRegainAccessMinutes: numberOf(value.estimated_time_to_regain_access),
    },
  ];
}

function hasUsageFields(value: Record<string, unknown>): boolean {
  return (
    "call_count" in value ||
    "total_cputime" in value ||
    "total_time" in value ||
    "estimated_time_to_regain_access" in value
  );
}

function retryAfterOf(raw: string | undefined, now: number): number | null {
  if (!raw) return null;

  const seconds = numberOf(raw);
  if (seconds !== null) return Math.max(0, Math.round(seconds * 1000));

  const at = Date.parse(raw);
  if (!Number.isFinite(at)) return null;

  return Math.max(0, at - now);
}

function derivedCooldownMs(usage: MetaRateLimitUsage | null): number {
  if (!usage) return 0;

  const fromMinutes =
    usage.estimatedRegainAccessMinutes !== null &&
    usage.estimatedRegainAccessMinutes > 0
      ? Math.round(usage.estimatedRegainAccessMinutes * 60_000)
      : 0;

  return Math.min(
    MAX_COOLDOWN_MS,
    Math.max(fromMinutes, usage.retryAfterMs ?? 0),
  );
}

function usageOf(error: unknown): MetaRateLimitUsage | null {
  if (!isRecord(error)) return null;

  const usage = error.rateLimit;
  if (!isRecord(usage)) return null;

  const peakPercent = numberOf(usage.peakPercent);
  const retryAfterMs = numberOf(usage.retryAfterMs);
  const regain = numberOf(usage.estimatedRegainAccessMinutes);
  const capturedAt = numberOf(usage.capturedAt) ?? Date.now();

  const headers: Record<string, string> = {};
  if (isRecord(usage.headers)) {
    for (const name of RATE_LIMIT_HEADERS) {
      const value = usage.headers[name];
      if (typeof value === "string") headers[name] = value.slice(0, HEADER_VALUE_LIMIT);
    }
  }

  return {
    capturedAt,
    headers,
    peakPercent,
    retryAfterMs,
    estimatedRegainAccessMinutes: regain,
  };
}

function codeOf(error: unknown): number | null {
  if (!isRecord(error)) return null;
  const code = numberOf(error.code);
  return code === null ? null : Math.round(code);
}

function numberOf(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;

  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

function maxOf(a: number | null, b: number | null): number | null {
  if (a === null) return b;
  if (b === null) return a;
  return Math.max(a, b);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function configuredMs(
  config: ConfigService | undefined,
  key: string,
  fallback: number,
): number {
  try {
    const raw = config?.get<string>(key);
    const parsed = typeof raw === "string" ? Number(raw) : typeof raw === "number" ? raw : NaN;
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.min(MAX_COOLDOWN_MS, Math.round(parsed));
    }
  } catch {
    // Fall through to the default.
  }

  return fallback;
}
