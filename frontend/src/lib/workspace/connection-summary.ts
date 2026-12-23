/**
 * Words for the WhatsApp connection when the workspace may hold several
 * numbers. Every status surface (sidebar dot, overview hero, webhook pulse,
 * connection widget, shell pill) reads one answer so they cannot disagree.
 *
 * Pure and self-contained: imported by tests through Node's type stripping.
 */

export interface ConnectionCounts {
  state: "none" | "pending" | "live" | "error";
  /** Non-disconnected numbers the workspace holds. */
  count: number;
  /** How many of those are receiving Meta events. */
  liveCount: number;
  reason?: string | null;
}

function totals(status: ConnectionCounts): { total: number; live: number } {
  const total = Math.max(0, Math.floor(status.count));
  const live = Math.min(total, Math.max(0, Math.floor(status.liveCount)));

  return { total, live };
}

function plural(total: number, one: string, many: string): string {
  return total === 1 ? one : many;
}

/** The count/health line: e.g. "2 numbers connected, 1 live". */
export function connectedHeadline(status: ConnectionCounts): string {
  const { total, live } = totals(status);

  if (total === 0) return "No WhatsApp numbers connected";

  if (status.state === "live" && live > 0) {
    if (total === 1) return "1 number connected, live";
    if (live === total) return `${total} numbers connected, all live`;
    return `${total} numbers connected, ${live} live`;
  }

  if (status.state === "error") {
    return total === 1
      ? "1 number needs attention"
      : `${total} numbers connected, none live — one needs attention`;
  }

  if (status.state === "pending") {
    return total === 1
      ? "1 number saved, waiting for Meta"
      : `${total} numbers saved, waiting for Meta`;
  }

  return `${total} ${plural(total, "number", "numbers")} connected`;
}

/** Short badge text for the hero and panels. */
export function connectionStatusLabel(status: ConnectionCounts): string {
  if (status.state === "live") return "WhatsApp Live";
  if (status.state === "pending") return "Awaiting Meta Webhook";
  if (status.state === "error") return "Needs Attention";
  return "Not Connected";
}

/** Hero subtitle under the command center heading. */
export function connectionHeroCopy(status: ConnectionCounts): string {
  const { total, live } = totals(status);

  if (status.state === "live" && live > 0) {
    if (total <= 1) {
      return "Your WhatsApp Business Cloud API is connected and streaming live delivery, replies, and Meta billing.";
    }
    if (live === total) {
      return `All ${total} WhatsApp numbers are connected and streaming live delivery, replies, and Meta billing.`;
    }
    return `${live} of ${total} WhatsApp numbers are connected and streaming live delivery, replies, and Meta billing. The rest are waiting on Meta.`;
  }

  return total > 1
    ? "Connect or verify your WhatsApp Business numbers to unlock live delivery curves, instant AI replies, and automated lead follow-ups."
    : "Connect or verify your WhatsApp Business API to unlock live delivery curves, instant AI replies, and automated lead follow-ups.";
}

/** One-liner for the Webhook Pulse card and connection widget. */
export function connectionWebhookCopy(status: ConnectionCounts): string {
  const { total, live } = totals(status);

  if (status.state === "error") {
    return (
      status.reason ??
      "Meta rejected the stored credentials. Open settings to fix them."
    );
  }

  if (status.state === "live" && live > 0) {
    if (total <= 1) return "Receiving Meta webhook events normally.";
    if (live === total) {
      return `Receiving Meta webhook events on all ${total} numbers.`;
    }
    return `Receiving Meta webhook events on ${live} of ${total} numbers.`;
  }

  return total > 1
    ? "Configure your Meta webhook on every number to stream real-time events."
    : "Configure your Meta webhook to stream real-time events.";
}

/** Tooltip for the sidebar dot and the shell's WhatsApp pill. */
export function connectionTooltip(status: ConnectionCounts): string {
  const headline = connectedHeadline(status);

  if (status.state === "error" && status.reason) {
    return `WhatsApp: ${headline} — ${status.reason}`;
  }
  return `WhatsApp: ${headline}`;
}
