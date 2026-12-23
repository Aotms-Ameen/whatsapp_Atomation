import { BadGatewayException, BadRequestException, Injectable, Logger } from "@nestjs/common";

import type { AuthClaims } from "../auth/auth.types";
import { SecretBox } from "../common/crypto/secret-box";
import { PrismaService } from "../prisma/prisma.service";
import {
  MetaGraph,
  MetaRequestError,
  MetaTransportError,
  type PricingPoint,
  type WabaAnalyticsPoint,
} from "../whatsapp/meta-graph";
import {
  isRateLimitError,
  MetaRateLimitService,
  rateLimitCooldownMessage,
} from "../whatsapp/meta-rate-limit";
import { WorkspacesService } from "../workspaces/workspaces.service";
import { resolveAnalyticsAccount } from "./account-scope";
import type {
  AnalyticsHour,
  AnalyticsOverview,
  AnalyticsPoint,
  AnalyticsPricing,
  AnalyticsTotals,
} from "./analytics.view";

/** The window every headline figure covers. */
const WINDOW_DAYS = 28;
const DAY_SECONDS = 86_400;

/**
 * How long one workspace's answer is reused. Meta's analytics lag by minutes
 * and the dashboard no longer polls live reads every minute, so ten minutes
 * of reuse keeps the screen responsive without spending WABA quota on it.
 */
const CACHE_TTL_MS = 10 * 60_000;

/** A cached answer may be served stale during a cooldown for up to a day. */
const CACHE_MAX_AGE_MS = 24 * 60 * 60_000;

const NO_TOKEN =
  "The stored access token cannot be read. Reconnect the number and try again.";

/** Product class Meta uses for messages a customer started. */
const INCOMING = [100];

/**
 * The Overview screen's data, read live from the connected Meta account.
 *
 * Nothing here is stored live: analytics are a projection of Meta's own
 * numbers, and a local copy would only be a copy that drifts. The six reads are
 * run together and judged separately, because Meta answering one of them with
 * an error says nothing about the other five — a blank spend panel must not
 * take the volume trend with it. When no read succeeds at all — or the #80008
 * circuit breaker is open — the last good cached answer is served with
 * `stale: true`; without one, the daily figures stored by the sync job are
 * served instead of a screen of zeroes or another Meta call.
 */
@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);
  private readonly cache = new Map<string, { at: number; payload: AnalyticsOverview }>();
  /** One live read per workspace at a time; concurrent polls share it. */
  private readonly pending = new Map<string, Promise<AnalyticsOverview>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly box: SecretBox,
    private readonly meta: MetaGraph,
    private readonly workspaces: WorkspacesService,
    private readonly limits: MetaRateLimitService,
  ) {}

  async overview(
    claims: AuthClaims,
    refresh: boolean,
    accountId?: string,
  ): Promise<AnalyticsOverview> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);
    // One cache line per number: the default and a selected number hold
    // different WABA figures, and a switch must not hand back the other's.
    const scope = accountId?.trim() || null;
    const key = scope ? `${workspaceId}:${scope}` : workspaceId;

    const cached = this.cachedFor(key);

    if (!refresh && cached && Date.now() - cached.at < CACHE_TTL_MS) {
      return cached.payload;
    }

    const inflight = this.pending.get(key);
    if (inflight) return inflight;

    const work = this.load(workspaceId, key, scope).finally(() => {
      this.pending.delete(key);
    });

    this.pending.set(key, work);

    return work;
  }

  private async load(
    workspaceId: string,
    key: string,
    accountId: string | null,
  ): Promise<AnalyticsOverview> {
    const target = await this.target(workspaceId, accountId);

    if (!target) return disconnected();

    const cached = this.cachedFor(key);
    const open = this.limits.openFor(target.businessAccountId);

    if (open) {
      const warning = rateLimitCooldownMessage(open.openUntil - Date.now());

      if (cached) {
        return {
          ...cached.payload,
          stale: true,
          warning: `${warning} Showing cached analytics from ${new Date(cached.at).toISOString()}.`,
        };
      }

      const stored = await this.storedOverview(workspaceId, accountId, target, warning);
      if (stored) return stored;

      throw new BadGatewayException(warning);
    }

    const end = Math.floor(Date.now() / 1000);
    const start = end - WINDOW_DAYS * DAY_SECONDS;
    const hourStart = end - DAY_SECONDS;

    const unavailable: string[] = [];
    let failure: unknown = null;
    let throttled: unknown = null;

    const read = async <T>(label: string, work: Promise<T>): Promise<T | null> => {
      try {
        return await work;
      } catch (error) {
        unavailable.push(label);
        failure = failure ?? error;
        if (isRateLimitError(error)) throttled = throttled ?? error;
        this.logger.warn(`Analytics read failed (${label}): ${explain(error)}`);
        return null;
      }
    };

    const [daily, inbound, hourly, hourlyInbound, monthly, pricing] = await Promise.all([
      read(
        "message volume",
        this.meta.getWabaAnalytics(target.version, target.businessAccountId, target.token, {
          start,
          end,
          granularity: "DAY",
        }),
      ),
      read(
        "inbound messages",
        this.meta.getWabaAnalytics(target.version, target.businessAccountId, target.token, {
          start,
          end,
          granularity: "DAY",
          productTypes: INCOMING,
        }),
      ),
      read(
        "hourly volume",
        this.meta.getWabaAnalytics(target.version, target.businessAccountId, target.token, {
          start: hourStart,
          end,
          granularity: "HALF_HOUR",
        }),
      ),
      read(
        "hourly inbound",
        this.meta.getWabaAnalytics(target.version, target.businessAccountId, target.token, {
          start: hourStart,
          end,
          granularity: "HALF_HOUR",
          productTypes: INCOMING,
        }),
      ),
      read(
        "monthly volume",
        this.meta.getWabaAnalytics(target.version, target.businessAccountId, target.token, {
          start,
          end,
          granularity: "MONTH",
        }),
      ),
      read(
        "spend",
        this.meta.getPricingAnalytics(
          target.version,
          target.businessAccountId,
          target.token,
          start,
          end,
        ),
      ),
    ]);

    // Any #80008 during the fan-out opens the breaker. Prefer the last complete
    // cached answer over a partial screen while the cooldown is active.
    if (throttled && cached) {
      return { ...cached.payload, stale: true, warning: explain(throttled) };
    }

    // Nothing came back. A cached answer, then stored daily figures, are the
    // honest screen; without either, saying Meta refused beats inventing zeroes.
    if (unavailable.length === 6) {
      if (cached) {
        return { ...cached.payload, stale: true, warning: explain(failure) };
      }

      const stored = await this.storedOverview(
        workspaceId,
        accountId,
        target,
        explain(failure),
      );
      if (stored) return stored;

      throw new BadGatewayException(explain(failure));
    }

    const payload: AnalyticsOverview = {
      connected: true,
      window: { start: isoOf(start), end: isoOf(end), days: WINDOW_DAYS },
      totals: daily && inbound ? totalsOf(daily.points, inbound.points) : null,
      daily: daily ? pointsOf(daily.points) : null,
      hourly: hourly && hourlyInbound ? mergeHours(hourly.points, hourlyInbound.points) : null,
      monthly: monthly ? pointsOf(monthly.points) : null,
      pricing: pricing ? pricingOf(pricing.points) : null,
      currency: daily?.currency ?? pricing?.currency ?? null,
      unavailable,
      syncedAt: new Date().toISOString(),
      stale: unavailable.length > 0,
      warning: unavailable.length > 0 ? explain(failure) : undefined,
    };

    if (unavailable.length === 0) this.remember(key, payload);

    return payload;
  }

  /**
   * Stored daily template figures and pricing rows, used only when Meta cannot
   * be asked. These are what the daily sync job last wrote, not estimates.
   */
  private async storedOverview(
    workspaceId: string,
    accountId: string | null,
    target: { businessAccountId: string; currency: string | null },
    warning: string,
  ): Promise<AnalyticsOverview | null> {
    const now = new Date();
    const end = Math.floor(now.getTime() / 1000);
    const start = end - WINDOW_DAYS * DAY_SECONDS;
    const fromDay = utcDay(new Date(start * 1000));
    const toDay = utcDay(now);

    let templates: {
      date: Date;
      sentCount: number;
      deliveredCount: number;
      lastSyncedAt: Date | null;
    }[] = [];
    let pricingRows: {
      pricingCategory: string;
      volume: number;
      cost: unknown;
      lastSyncedAt: Date | null;
    }[] = [];

    // A selected number reads the stored rows for its WABA: Meta reports
    // template and pricing figures per WABA, and two numbers on one WABA
    // share them. Without a selection the whole workspace stays in view.
    const rowScope = accountId ? { wabaId: target.businessAccountId } : {};

    try {
      [templates, pricingRows] = await Promise.all([
        this.prisma.templateDailyStat.findMany({
          where: {
            workspaceId,
            ...rowScope,
            date: { gte: fromDay, lte: toDay },
          },
          select: {
            date: true,
            sentCount: true,
            deliveredCount: true,
            lastSyncedAt: true,
          },
        }),
        this.prisma.pricingDailyStat.findMany({
          where: {
            workspaceId,
            ...rowScope,
            date: { gte: fromDay, lte: toDay },
          },
          select: {
            pricingCategory: true,
            volume: true,
            cost: true,
            lastSyncedAt: true,
          },
        }),
      ]);
    } catch (error) {
      this.logger.warn(
        `Stored analytics fallback failed for ${workspaceId}: ${explain(error)}`,
      );
      return null;
    }

    if (templates.length === 0 && pricingRows.length === 0) return null;

    const days = new Map<string, { sent: number; delivered: number }>();
    let latest: Date | null = null;

    for (const row of templates) {
      const at = row.date.getTime();
      const key = new Date(at).toISOString();
      const day = days.get(key) ?? { sent: 0, delivered: 0 };

      day.sent += row.sentCount;
      day.delivered += row.deliveredCount;
      days.set(key, day);

      if (row.lastSyncedAt && (!latest || row.lastSyncedAt > latest)) {
        latest = row.lastSyncedAt;
      }
    }

    const categories = new Map<string, { volume: number; cost: number; priced: boolean }>();

    for (const row of pricingRows) {
      const category = (row.pricingCategory ?? "").trim().toUpperCase();
      const cost = decimalToNumber(row.cost);

      if (category) {
        const entry = categories.get(category) ?? { volume: 0, cost: 0, priced: false };
        entry.volume += row.volume ?? 0;
        if (cost !== null) {
          entry.cost += cost;
          entry.priced = true;
        }
        categories.set(category, entry);
      }

      if (row.lastSyncedAt && (!latest || row.lastSyncedAt > latest)) {
        latest = row.lastSyncedAt;
      }
    }

    const daily = [...days.entries()]
      .map(([at, day]) => ({ start: at, sent: day.sent, delivered: day.delivered }))
      .sort((a, b) => a.start.localeCompare(b.start));

    const pricingRowsOut: AnalyticsPricing[] = [...categories.entries()]
      .map(([category, entry]) => ({
        category,
        volume: entry.volume,
        cost: entry.priced ? entry.cost : null,
      }))
      .sort((a, b) => b.volume - a.volume);

    return {
      connected: true,
      window: { start: isoOf(start), end: isoOf(end), days: WINDOW_DAYS },
      // Stored template stats do not separate inbound replies, so totals stay
      // absent rather than claiming an inbound count the database never had.
      totals: null,
      daily: daily.length > 0 ? daily : null,
      hourly: null,
      monthly: null,
      pricing: pricingRowsOut.length > 0 ? pricingRowsOut : null,
      currency: target.currency,
      unavailable: ["totals", "hourly", "monthly"],
      syncedAt: latest ? latest.toISOString() : null,
      stale: true,
      warning: `${warning} Showing stored daily analytics from the database.`,
    };
  }

  private cachedFor(workspaceId: string): { at: number; payload: AnalyticsOverview } | null {
    const cached = this.cache.get(workspaceId);

    if (!cached) return null;

    if (Date.now() - cached.at > CACHE_MAX_AGE_MS) {
      this.cache.delete(workspaceId);
      return null;
    }

    return cached;
  }

  private remember(workspaceId: string, payload: AnalyticsOverview): void {
    const cutoff = Date.now() - CACHE_MAX_AGE_MS;

    for (const [key, entry] of this.cache) {
      if (entry.at < cutoff) this.cache.delete(key);
    }

    this.cache.set(workspaceId, { at: Date.now(), payload });
  }

  /**
   * The account's Graph coordinates. Null when nothing is connected; throws
   * when the stored token cannot be decrypted, because that is a broken
   * connection rather than an empty account.
   */
  private async target(
    workspaceId: string,
    accountId: string | null,
  ): Promise<{
    version: string;
    businessAccountId: string;
    token: string;
    currency: string | null;
  } | null> {
    const row = await resolveAnalyticsAccount(this.prisma, workspaceId, accountId);

    if (!row) return null;

    const token = this.openOrNull(row.accessTokenCipher);

    if (!token) throw new BadRequestException(NO_TOKEN);

    return {
      version: row.graphVersion,
      businessAccountId: row.businessAccountId,
      token,
      currency: row.currency,
    };
  }

  private openOrNull(cipher: string | null): string | null {
    if (!cipher) return null;

    try {
      return this.box.open(cipher);
    } catch {
      return null;
    }
  }
}

function disconnected(): AnalyticsOverview {
  return {
    connected: false,
    window: null,
    totals: null,
    daily: null,
    hourly: null,
    monthly: null,
    pricing: null,
    currency: null,
    unavailable: [],
    syncedAt: null,
    stale: false,
  };
}

/** Buckets Meta returned, oldest first. A bucket without a count held nothing. */
function pointsOf(points: WabaAnalyticsPoint[]): AnalyticsPoint[] {
  return points
    .filter((point) => point.start !== null)
    .sort((a, b) => (a.start as number) - (b.start as number))
    .map((point) => ({
      start: isoOf(point.start as number),
      sent: point.sent ?? 0,
      delivered: point.delivered ?? 0,
    }));
}

/**
 * Half-hour buckets from two reads with the same windows. The filtered read
 * only covers incoming, so anything it did not count is the business's own.
 */
function mergeHours(all: WabaAnalyticsPoint[], incoming: WabaAnalyticsPoint[]): AnalyticsHour[] {
  const buckets = new Map<number, AnalyticsHour>();

  for (const point of all) {
    if (point.start === null) continue;

    buckets.set(point.start, {
      start: isoOf(point.start),
      sent: point.sent ?? 0,
      inbound: 0,
    });
  }

  for (const point of incoming) {
    if (point.start === null) continue;

    const bucket = buckets.get(point.start);

    buckets.set(point.start, {
      start: isoOf(point.start),
      sent: bucket?.sent ?? point.sent ?? 0,
      inbound: point.sent ?? 0,
    });
  }

  return [...buckets.values()].sort(
    (a, b) => new Date(a.start).getTime() - new Date(b.start).getTime(),
  );
}

function totalsOf(all: WabaAnalyticsPoint[], incoming: WabaAnalyticsPoint[]): AnalyticsTotals {
  const sent = sumOf(all, "sent");
  const delivered = sumOf(all, "delivered");
  const inbound = sumOf(incoming, "sent");

  return {
    sent,
    delivered,
    inbound,
    outbound: Math.max(0, sent - inbound),
    deliveryRate: sent > 0 ? delivered / sent : null,
  };
}

function sumOf(points: WabaAnalyticsPoint[], key: "sent" | "delivered"): number {
  return points.reduce((total, point) => total + (point[key] ?? 0), 0);
}

/** One row per pricing category, largest volume first. */
function pricingOf(points: PricingPoint[]): AnalyticsPricing[] {
  const rows = new Map<string, { volume: number; cost: number; priced: boolean }>();

  for (const point of points) {
    // The category is now nullable on the reader: a breakdown read may leave it
    // on the group, and a point that names no category belongs to no row here.
    const category = (point.category ?? "").trim().toUpperCase();
    if (!category) continue;

    const row = rows.get(category) ?? { volume: 0, cost: 0, priced: false };

    row.volume += point.volume ?? 0;

    if (point.cost !== null) {
      row.cost += point.cost;
      row.priced = true;
    }

    rows.set(category, row);
  }

  return [...rows.entries()]
    .map(([category, row]) => ({
      category,
      volume: row.volume,
      cost: row.priced ? row.cost : null,
    }))
    .sort((a, b) => b.volume - a.volume);
}

function isoOf(seconds: number): string {
  return new Date(seconds * 1000).toISOString();
}

/** Midnight UTC for a DATE column. */
function utcDay(at: Date): Date {
  return new Date(
    Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()),
  );
}

/** Prisma Decimal, number or numeric string → number, or null when absent. */
function decimalToNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  if (typeof value === "object" && "toNumber" in value) {
    const parsed = Number((value as { toNumber: () => number }).toNumber());
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/** Meta's own sentence when it gave one, then the transport reason. */
function explain(error: unknown): string {
  if (error instanceof MetaRequestError) return error.explanation;
  if (error instanceof MetaTransportError) return error.message;

  return error instanceof Error ? error.message : "Unexpected failure.";
}
