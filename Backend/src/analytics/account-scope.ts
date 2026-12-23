import { BadRequestException, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";

import type { PrismaService } from "../prisma/prisma.service";
import { defaultAccount } from "../whatsapp/default-account";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Every column the analytics services read off an account row. Kept in one
 * place so the resolver has a concrete return type instead of a select generic.
 */
const ANALYTICS_ACCOUNT_SELECT = {
  id: true,
  workspaceId: true,
  status: true,
  graphVersion: true,
  businessAccountId: true,
  accessTokenCipher: true,
  currency: true,
  insightsEnabledAt: true,
} satisfies Prisma.WhatsAppAccountSelect;

export type AnalyticsAccount = Prisma.WhatsAppAccountGetPayload<{
  select: typeof ANALYTICS_ACCOUNT_SELECT;
}>;

/** The same columns, for a caller that loads its own rows. */
export const ANALYTICS_ACCOUNT_FIELDS = ANALYTICS_ACCOUNT_SELECT;

/**
 * The account an analytics request names, or the workspace default when it
 * names none.
 *
 * A named id must belong to the caller's workspace. A malformed or foreign id
 * answers 404 exactly like a missing row, so nothing leaks about another
 * workspace, and a disconnected number answers 400 because it has no working
 * token left. An unnamed request keeps the legacy default-account behaviour.
 */
export async function resolveAnalyticsAccount(
  prisma: PrismaService,
  workspaceId: string,
  accountId: string | null | undefined,
): Promise<AnalyticsAccount | null> {
  const wanted = accountId?.trim();

  if (!wanted) {
    return defaultAccount(prisma, workspaceId, ANALYTICS_ACCOUNT_SELECT);
  }

  if (!UUID_RE.test(wanted)) {
    throw new NotFoundException({
      code: "NUMBER_MISSING",
      message: "That WhatsApp number does not exist.",
    });
  }

  const row = await prisma.whatsAppAccount.findFirst({
    where: { id: wanted, workspaceId },
    select: ANALYTICS_ACCOUNT_SELECT,
  });

  if (!row) {
    throw new NotFoundException({
      code: "NUMBER_MISSING",
      message: "That WhatsApp number does not exist.",
    });
  }

  if (row.status === "DISCONNECTED") {
    throw new BadRequestException({
      code: "NUMBER_DISCONNECTED",
      message:
        "That WhatsApp number is disconnected. Reconnect it before using it.",
    });
  }

  return row;
}
