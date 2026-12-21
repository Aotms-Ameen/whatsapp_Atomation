import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from "@nestjs/common";

import type { AuthClaims } from "../auth/auth.types";
import { PrismaService } from "../prisma/prisma.service";
import {
  AOTMS_NUMBER,
  MOVE_CAMPAIGN,
  MOVE_CHANGED,
  isAotmsNumber,
  numberMoveSql,
} from "./number-move";
import { WorkspacesService } from "./workspaces.service";

/** Counts and a workspace name only: never a customer, a message or a member. */
export interface NumberMoveView {
  /**
   * `missing`: no workspace holds the number, so it can simply be connected.
   * `here`: AOTMS already has it. `blocked`: a campaign is still sending.
   */
  state: "missing" | "here" | "ready" | "blocked";
  number: string;
  name: string | null;
  connected: boolean;
  from: { id: string; name: string } | null;
  chats: number;
  messages: number;
  chatbots: number;
  members: number;
  /** Members of the old workspace who are not on AOTMS's team. */
  membersOutside: number;
}

const SHOWN_NUMBER = "+91 80199 74443";

@Injectable()
export class NumberMoveService {
  private readonly logger = new Logger(NumberMoveService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly workspaces: WorkspacesService,
  ) {}

  async preview(claims: AuthClaims): Promise<NumberMoveView> {
    const { workspaceId } = await this.workspaces.requireDirectoryOwner(claims);
    return (await this.read(workspaceId)).view;
  }

  /**
   * Moves the number. `fromWorkspaceId` is the workspace the owner was shown,
   * so a press can never act on something the screen did not say.
   */
  async move(claims: AuthClaims, fromWorkspaceId: string): Promise<NumberMoveView> {
    const { workspaceId, userId } = await this.workspaces.requireDirectoryOwner(claims);
    const { view, accountId } = await this.read(workspaceId);

    if (view.state === "here") return view;
    if (!accountId || !view.from || view.from.id !== fromWorkspaceId) throw changed();
    if (view.state === "blocked") throw campaignRunning();

    try {
      await this.prisma.$executeRawUnsafe(
        numberMoveSql({ accountId, from: view.from.id, to: workspaceId, movedBy: userId }),
      );
    } catch (error) {
      const text = error instanceof Error ? error.message : "";
      if (text.includes(MOVE_CHANGED)) throw changed();
      if (text.includes(MOVE_CAMPAIGN)) throw campaignRunning();
      // Postgres quotes the failing row after DETAIL, and a row can hold a
      // customer's number or message. That part never reaches the log.
      const reason = text.split(/DETAIL/i)[0]?.replace(/\s+/g, " ").trim().slice(-300);
      this.logger.error(`Number move failed and was undone: ${reason}`);
      throw new InternalServerErrorException(
        "The move did not finish, so nothing was changed. The number is still where it was.",
      );
    }

    this.logger.log(`Moved account ${accountId} from workspace ${view.from.id} to ${workspaceId}.`);
    return (await this.read(workspaceId)).view;
  }

  private async read(home: string): Promise<{ view: NumberMoveView; accountId: string | null }> {
    const row = await this.prisma.whatsAppAccount.findUnique({
      where: { phoneNumberId: AOTMS_NUMBER.phoneNumberId },
      select: {
        id: true, workspaceId: true, status: true, displayPhoneNumber: true, verifiedName: true,
        workspace: { select: { name: true } },
      },
    });

    if (!row) {
      return {
        accountId: null,
        view: {
          state: "missing", number: SHOWN_NUMBER, name: null, connected: false, from: null,
          chats: 0, messages: 0, chatbots: 0, members: 0, membersOutside: 0,
        },
      };
    }
    if (!isAotmsNumber(row.displayPhoneNumber)) {
      throw new ConflictException("The number on record is not AOTMS's, so it cannot be moved from here.");
    }

    const here = row.workspaceId === home;
    const [chats, messages, chatbots, members, membersOutside, sending] = await Promise.all([
      this.prisma.conversation.count({ where: { accountId: row.id } }),
      this.prisma.message.count({ where: { conversation: { accountId: row.id } } }),
      this.prisma.agent.count({ where: { channelAccountId: row.id } }),
      this.prisma.workspaceMember.count({ where: { workspaceId: row.workspaceId } }),
      this.prisma.workspaceMember.count({
        where: {
          workspaceId: row.workspaceId,
          user: { memberships: { none: { workspaceId: home } } },
        },
      }),
      this.prisma.campaign.count({
        where: {
          workspaceId: row.workspaceId,
          status: { in: ["RUNNING", "SCHEDULED"] },
          OR: [{ whatsappAccountId: row.id }, { whatsappAccountId: null }],
        },
      }),
    ]);

    return {
      accountId: row.id,
      view: {
        state: here ? "here" : sending > 0 ? "blocked" : "ready",
        number: row.displayPhoneNumber ?? SHOWN_NUMBER,
        name: row.verifiedName,
        connected: row.status === "VERIFIED",
        from: here ? null : { id: row.workspaceId, name: row.workspace.name },
        chats, messages, chatbots, members, membersOutside,
      },
    };
  }
}

function changed(): ConflictException {
  return new ConflictException("Something changed since you opened this page. Check the details and try again.");
}

function campaignRunning(): ConflictException {
  return new ConflictException(
    "A campaign is still sending or scheduled on this number. Stop it first, then move the number.",
  );
}
