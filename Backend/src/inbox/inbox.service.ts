import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { ConversationStatus, Prisma } from "@prisma/client";

import { LIFTABLE_PAUSES } from "../agents/pause.lifecycle";
import type { AuthClaims } from "../auth/auth.types";
import { snapshotIn } from "../bots/bot.snapshot";
import { PrismaService } from "../prisma/prisma.service";
import { TemplatePhoto } from "../templates/template-photo";
import { defaultAccount } from "../whatsapp/default-account";
import { WorkspacesService } from "../workspaces/workspaces.service";
import type { CreateNoteDto } from "./dto/create-note.dto";
import type { FindContactsDto } from "./dto/find-contacts.dto";
import type { ListConversationsDto } from "./dto/list-conversations.dto";
import type { SendCardDto } from "./dto/send-card.dto";
import type { SendContactDto } from "./dto/send-contact.dto";
import type { SendLocationDto } from "./dto/send-location.dto";
import type { SendMediaDto } from "./dto/send-media.dto";
import type { SendReactionDto } from "./dto/send-reaction.dto";
import type { SendTemplateDto } from "./dto/send-template.dto";
import type { SendTextDto } from "./dto/send-text.dto";
import type { StartConversationDto } from "./dto/start-conversation.dto";
import type { SummaryQueryDto } from "./dto/summary-query.dto";
import type { UpdateConversationDto } from "./dto/update-conversation.dto";
import { afterAnchor, pageAnchor, pageCursor } from "./inbox.page";
import {
  InboxSender,
  type AccountCredentials,
  type Quote,
  type UploadedMedia,
} from "./inbox.sender";
import {
  CONVERSATION_SELECT,
  MESSAGE_SELECT,
  NOTE_SELECT,
  WINDOW_CLOSED_MESSAGE,
  conversationView,
  messageView,
  noteView,
  previewOfRow,
  windowOpen,
  type ConversationSource,
  type ConversationView,
  type MessageView,
  type NoteView,
} from "./inbox.view";
import { MediaStorage } from "./media.storage";
import {
  buildMessage,
  headerMediaProblem,
  problemsIn,
  shapeOf,
} from "./template-send";

const SEND_ACCOUNT_SELECT = {
  channel: true,
  externalId: true,
  whatsapp: {
    select: {
      phoneNumberId: true,
      businessAccountId: true,
      graphVersion: true,
      accessTokenCipher: true,
      status: true,
    },
  },
  instagram: {
    select: { graphVersion: true, accessTokenCipher: true, status: true },
  },
} satisfies Prisma.ChannelAccountSelect;

export interface ChannelView {
  phoneNumberId: string;
  display: string | null;
  verifiedName: string | null;
  source: string;
  /** Meta's GET handshake landed, so deliveries are being accepted. */
  live: boolean;
}

export interface SummaryPayload {
  channel: ChannelView | null;
  counts: { open: number; pending: number; closed: number; total: number };
  unread: number;
}

/** One live number as the inbox switcher needs it: safe facts plus its counters. */
export interface InboxNumberView {
  /** The channel account id; the same value a conversation's `accountId` holds. */
  id: string;
  /** Alias of `id`, named for the query parameter it is handed back as. */
  accountId: string;
  phoneNumberId: string;
  label: string | null;
  isDefault: boolean;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  status: string;
  source: string;
  /** Meta's GET handshake landed, so deliveries are being accepted. */
  live: boolean;
  counts: { open: number; pending: number; closed: number; total: number };
  unread: number;
}

export interface AgentView {
  userId: string;
  role: string;
  name: string | null;
  email: string;
  avatarUrl: string | null;
}

export interface ThreadPayload {
  conversation: ConversationView;
  messages: MessageView[];
  notes: NoteView[];
}

/** One address-book row in the inbox search box. */
export interface DirectoryContactView {
  id: string;
  name: string;
  waId: string;
  /** The number as typed or imported, for display beside the name. */
  phone: string;
  email: string;
  tags: string[];
  /** The thread this contact already has on the scoped number, if any. */
  conversationId: string | null;
}

/**
 * The inbox's read and management half. Sending lives in `InboxSender`, because
 * a reply travels to Meta while everything here touches only our database.
 *
 * Every method starts from `primaryFor(claims)`: the client never supplies a
 * workspace, so there is no way to ask for another tenant's thread.
 */
@Injectable()
export class InboxService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workspaces: WorkspacesService,
    private readonly sender: InboxSender,
    private readonly storage: MediaStorage,
    private readonly templatePhotos: TemplatePhoto,
  ) {}

  async list(claims: AuthClaims, query: ListConversationsDto): Promise<{
    conversations: ConversationView[];
    /** Where the next page starts; null when this page is the last one. */
    nextCursor: string | null;
  }> {
    const { workspaceId, userId, role } = await this.workspaces.primaryFor(
      claims,
    );

    const where: Prisma.ConversationWhereInput = { workspaceId };

    if (query.status) where.status = query.status;

    if (query.interest) where.interest = query.interest;

    // "Follow-up" is derived, not stored: the row is interested and still
    // owes a task, which is exactly the board's Follow-up column. It sets the
    // stage itself, so a caller cannot ask for a refusal that owes a task.
    if (query.followUp === "open") {
      where.interest = "INTERESTED";
      where.followUpTasks = { some: { status: "OPEN" } };
    }

    if (query.accountId) {
      // A number named as a filter must be this workspace's: a foreign id is
      // answered 404 like a missing one, never an empty page that implies the
      // number exists elsewhere but has no threads.
      const account = await this.namedNumber(workspaceId, query.accountId, { id: true });

      where.accountId = account.id;
    }

    const assignee = query.assignee?.trim();

    if (assignee === "me") {
      where.assignedToUserId = userId;
    } else if (assignee === "unassigned") {
      where.assignedToUserId = null;
    } else if (assignee) {
      if (!isUuid(assignee)) {
        throw new BadRequestException("Unknown assignee filter.");
      }

      where.assignedToUserId = assignee;
    }

    const term = query.search?.trim();

    if (term) {
      const digits = term.replace(/\D/g, "");

      where.OR = [
        { contact: { profileName: { contains: term, mode: "insensitive" } } },
        { lastMessagePreview: { contains: term, mode: "insensitive" } },
        ...(digits.length >= 3 ? [{ contact: { waId: { contains: digits } } }] : []),
      ];
    }

    // Each rule that narrows the queue is a clause of its own, because the
    // search above already owns the top-level `OR`: Prisma ANDs the array with
    // it, so a term narrows the queue and none of these can widen it back out.
    const narrows: Prisma.ConversationWhereInput[] = [];

    // An Agent works a queue, not the whole archive: their own threads plus the
    // ones nobody has picked up. Manager and Admin read every conversation.
    if (role === "AGENT") narrows.push(agentQueue(userId));

    // A cursor continues the queue where the page before it stopped. A
    // malformed one is refused rather than answered with the first page again,
    // which would read on screen as the list jumping back to the top.
    if (query.cursor) {
      const anchor = pageAnchor(query.cursor);

      if (!anchor) throw new BadRequestException("Unknown page cursor.");

      narrows.push(afterAnchor(anchor));
    }

    if (narrows.length > 0) where.AND = narrows;

    const page = query.take ?? 50;

    // One row past the page is how we know another exists, without a second
    // count over the same scope — which, on a filter the queue does not index
    // as a whole, would cost more than the page itself.
    const rows = await this.prisma.conversation.findMany({
      where,
      orderBy: [{ lastMessageAt: "desc" }, { id: "desc" }],
      take: page + 1,
      select: CONVERSATION_SELECT,
    });

    const shown = rows.slice(0, page);
    const last = shown[shown.length - 1];

    return {
      conversations: shown.map(conversationView),
      nextCursor:
        rows.length > page && last
          ? pageCursor(last.lastMessageAt, last.id)
          : null,
    };
  }

  async summary(
    claims: AuthClaims,
    query: SummaryQueryDto = {},
  ): Promise<SummaryPayload> {
    const { workspaceId, userId, role } = await this.workspaces.primaryFor(
      claims,
    );

    const requested = query.accountId;

    if (requested !== undefined && !isUuid(requested)) {
      throw new BadRequestException("Unknown number filter.");
    }

    // The counters describe the queue the caller can open, so an Agent's badge
    // counts only their own and unclaimed threads — the same rule as `list`.
    const scope: Prisma.ConversationWhereInput = { workspaceId };

    if (requested) scope.accountId = requested;
    if (role === "AGENT") scope.AND = [agentQueue(userId)];

    const [account, grouped, totals] = await Promise.all([
      requested
        ? this.namedNumber(workspaceId, requested, {
            phoneNumberId: true,
            displayPhoneNumber: true,
            verifiedName: true,
            source: true,
            webhookVerifiedAt: true,
          })
        : defaultAccount(this.prisma, workspaceId, {
            phoneNumberId: true,
            displayPhoneNumber: true,
            verifiedName: true,
            source: true,
            webhookVerifiedAt: true,
          }),
      this.prisma.conversation.groupBy({
        by: ["status"],
        where: scope,
        _count: { _all: true },
      }),
      this.prisma.conversation.aggregate({
        where: scope,
        _count: { _all: true },
        _sum: { unreadCount: true },
      }),
    ]);

    const counts: Record<ConversationStatus, number> = {
      OPEN: 0,
      PENDING: 0,
      CLOSED: 0,
    };

    for (const row of grouped) counts[row.status] = row._count._all;

    return {
      channel: account
        ? {
            phoneNumberId: account.phoneNumberId,
            display: account.displayPhoneNumber,
            verifiedName: account.verifiedName,
            source: account.source,
            live: account.webhookVerifiedAt !== null,
          }
        : null,
      counts: {
        open: counts.OPEN,
        pending: counts.PENDING,
        closed: counts.CLOSED,
        total: totals._count._all,
      },
      unread: totals._sum.unreadCount ?? 0,
    };
  }

  /**
   * Every live number with its inbox counters, for the queue's number
   * switcher. One grouped query answers status and unread totals for all
   * numbers together, so adding a number never adds a query per row.
   */
  async numbers(claims: AuthClaims): Promise<{
    numbers: InboxNumberView[];
    defaultAccountId: string | null;
  }> {
    const { workspaceId, userId, role } = await this.workspaces.primaryFor(claims);

    const scope: Prisma.ConversationWhereInput = { workspaceId };

    if (role === "AGENT") scope.AND = [agentQueue(userId)];

    const [rows, grouped] = await Promise.all([
      this.prisma.whatsAppAccount.findMany({
        where: { workspaceId, status: { not: "DISCONNECTED" } },
        orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
        select: {
          id: true,
          label: true,
          isDefault: true,
          phoneNumberId: true,
          displayPhoneNumber: true,
          verifiedName: true,
          status: true,
          source: true,
          webhookVerifiedAt: true,
        },
      }),
      this.prisma.conversation.groupBy({
        by: ["accountId", "status"],
        where: scope,
        _count: { _all: true },
        _sum: { unreadCount: true },
      }),
    ]);

    const stats = new Map<string, NumberStats>();

    for (const row of grouped) {
      const bucket = stats.get(row.accountId) ?? emptyStats();
      const count = row._count._all;

      if (row.status === "OPEN") bucket.open += count;
      else if (row.status === "PENDING") bucket.pending += count;
      else if (row.status === "CLOSED") bucket.closed += count;

      bucket.total += count;
      bucket.unread += row._sum.unreadCount ?? 0;
      stats.set(row.accountId, bucket);
    }

    return {
      numbers: rows.map((row) => {
        const bucket = stats.get(row.id) ?? emptyStats();

        return {
          id: row.id,
          accountId: row.id,
          phoneNumberId: row.phoneNumberId,
          label: row.label,
          isDefault: row.isDefault,
          displayPhoneNumber: row.displayPhoneNumber,
          verifiedName: row.verifiedName,
          status: row.status,
          source: row.source,
          live: row.webhookVerifiedAt !== null,
          counts: {
            open: bucket.open,
            pending: bucket.pending,
            closed: bucket.closed,
            total: bucket.total,
          },
          unread: bucket.unread,
        };
      }),
      defaultAccountId: rows.find((row) => row.isDefault)?.id ?? null,
    };
  }

  async agents(claims: AuthClaims): Promise<{ agents: AgentView[] }> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);
    const rows = await this.workspaces.members(workspaceId);

    return {
      agents: rows.map((row) => ({
        userId: row.user.id,
        role: row.role,
        name: row.user.fullName,
        email: row.user.email,
        avatarUrl: row.user.avatarUrl,
      })),
    };
  }

  /**
   * Address-book lookup for the inbox search box. This is what keeps a contact
   * added on the Contacts screen reachable from the queue without typing a
   * number into a new chat box.
   */
  async contacts(
    claims: AuthClaims,
    query: FindContactsDto,
  ): Promise<{ contacts: DirectoryContactView[] }> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);
    const term = query.search?.trim() ?? "";
    const take = Math.min(Math.max(query.take ?? 8, 1), 20);

    // The selected number decides which threads mark a contact as started.
    // Naming one requires a number of this workspace that is still connected;
    // absent stays the default, exactly as before multiple numbers existed.
    const account = query.accountId
      ? await this.namedNumber(
          workspaceId,
          query.accountId,
          { id: true, status: true },
          { liveOnly: true },
        )
      : await defaultAccount(this.prisma, workspaceId, { id: true });

    const where: Prisma.ContactWhereInput = { workspaceId };

    if (term) {
      const digits = term.replace(/\D/g, "");

      where.OR = [
        { profileName: { contains: term, mode: "insensitive" } },
        { email: { contains: term, mode: "insensitive" } },
        ...(digits.length >= 3 ? [{ waId: { contains: digits } }] : []),
      ];
    }

    // Most recently updated first: with no search this is the recommended list,
    // so a contact just saved in the address book is at the top.
    const rows = await this.prisma.contact.findMany({
      where,
      orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
      take,
      select: {
        id: true,
        waId: true,
        profileName: true,
        phoneDisplay: true,
        email: true,
        tags: true,
      },
    });

    const conversationByContact = new Map<string, string>();

    if (account && rows.length > 0) {
      const threads = await this.prisma.conversation.findMany({
        where: {
          workspaceId,
          accountId: account.id,
          contactId: { in: rows.map((row) => row.id) },
        },
        select: { id: true, contactId: true },
      });

      for (const thread of threads) {
        conversationByContact.set(thread.contactId, thread.id);
      }
    }

    return {
      contacts: rows.map((row) => ({
        id: row.id,
        name: row.profileName ?? "",
        waId: row.waId,
        phone: row.phoneDisplay ?? row.waId,
        email: row.email ?? "",
        tags: row.tags ?? [],
        conversationId: conversationByContact.get(row.id) ?? null,
      })),
    };
  }

  /**
   * Open the conversation with one contact on the chosen number (the workspace
   * default when none is named), creating an empty thread when none exists
   * yet. Nothing is sent here: the composer's template picker is what starts a
   * conversation inside WhatsApp's rules.
   */
  async startConversation(
    claims: AuthClaims,
    dto: StartConversationDto,
  ): Promise<{ conversation: ConversationView; created: boolean }> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);
    const account = dto.accountId
      ? await this.namedNumber(
          workspaceId,
          dto.accountId,
          { id: true, status: true },
          { liveOnly: true },
        )
      : await defaultAccount(this.prisma, workspaceId, { id: true });

    if (!account) {
      throw new ConflictException({
        code: "NO_CHANNEL",
        message: "Connect a WhatsApp number before starting a chat.",
      });
    }

    const contact = await this.prisma.contact.findFirst({
      where: { id: dto.contactId, workspaceId },
      select: { id: true },
    });

    if (!contact) {
      throw new NotFoundException({
        code: "CONTACT_MISSING",
        message: "That contact does not exist.",
      });
    }

    const existing = await this.prisma.conversation.findUnique({
      where: {
        accountId_contactId: { accountId: account.id, contactId: contact.id },
      },
      select: CONVERSATION_SELECT,
    });

    if (existing) {
      return { conversation: conversationView(existing), created: false };
    }

    try {
      const row = await this.prisma.conversation.create({
        data: {
          workspaceId,
          accountId: account.id,
          contactId: contact.id,
        },
        select: CONVERSATION_SELECT,
      });

      return { conversation: conversationView(row), created: true };
    } catch (error) {
      // Two clicks raced past the lookup; the loser opens the winner's thread.
      if ((error as { code?: string } | null)?.code === "P2002") {
        const raced = await this.prisma.conversation.findUnique({
          where: {
            accountId_contactId: { accountId: account.id, contactId: contact.id },
          },
          select: CONVERSATION_SELECT,
        });

        if (raced) {
          return { conversation: conversationView(raced), created: false };
        }
      }

      throw error;
    }
  }

  async thread(claims: AuthClaims, id: string): Promise<ThreadPayload> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);
    const conversation = await this.mustConversation(workspaceId, id);

    const [messages, notes] = await Promise.all([
      this.prisma.message.findMany({
        // A message an agent hid is not part of the thread any more, though the
        // row survives for the dedupe key and the campaign history.
        where: { conversationId: conversation.id, deletedAt: null },
        // Newest first for the bound, reversed for display.
        orderBy: { createdAt: "desc" },
        take: 200,
        select: MESSAGE_SELECT,
      }),
      this.prisma.internalNote.findMany({
        where: { conversationId: conversation.id },
        orderBy: { createdAt: "asc" },
        take: 200,
        select: NOTE_SELECT,
      }),
    ]);

    // A quote is drawn from a message the thread already holds, so quotes are
    // resolved to row ids here rather than sending wamids to the client.
    const ordered = messages.reverse();
    const index = new Map<string, string>();

    for (const row of ordered) {
      if (row.wamid) index.set(row.wamid, row.id);
    }

    return {
      conversation: conversationView(conversation),
      messages: ordered.map((row) => messageView(row, index)),
      notes: notes.map(noteView),
    };
  }

  async sendText(
    claims: AuthClaims,
    id: string,
    dto: SendTextDto,
  ): Promise<{ message: MessageView }> {
    const { workspaceId, userId } = await this.workspaces.primaryFor(claims);
    const { conversationId, waId, account } = await this.forSending(workspaceId, id);

    const message = await this.sender.text({
      workspaceId,
      conversationId,
      waId,
      account,
      body: dto.body,
      quote: await this.quoteOf(conversationId, dto.quotedMessageId),
    });

    // A human reply is a takeover. Two conditions keep it honest: this number
    // actually has an agent answering — otherwise every thread in a workspace
    // without AI would show an "AI paused" badge — and the pause is not the
    // `manual` one, which is a person's own decision and not a reply's to undo.
    const answeringNumbers = {
      account: { agents: { some: { isActive: true } } },
    };

    // A thread the agent was answering: the person's reply is what stops it.
    await this.prisma.conversation.updateMany({
      where: {
        id: conversationId,
        workspaceId,
        aiPausedAt: null,
        ...answeringNumbers,
      },
      data: {
        aiPausedAt: new Date(),
        aiPausedByUserId: userId,
        aiPauseReason: "human",
      },
    });

    // A thread the agent had already stepped back from: the stamp moves so
    // the two minutes are measured from the person's last message, and the
    // reason stays because it still says why the agent stepped back. Without
    // this, a handoff at ten o'clock would let the agent answer over a
    // teammate who replied at half past.
    await this.prisma.conversation.updateMany({
      where: {
        id: conversationId,
        workspaceId,
        aiPauseReason: { in: [...LIFTABLE_PAUSES] },
        ...answeringNumbers,
      },
      data: { aiPausedAt: new Date(), aiPausedByUserId: userId },
    });

    return { message };
  }

  /**
   * One card of a flow: the pictures, the information, and the buttons.
   *
   * The flow arrives with the request, even though the agent has a saved one in
   * `bot_flows`. That is the point: the copy stored in `messages.payload` is the
   * flow the customer was actually shown, so a tap is routed against it and an
   * owner editing a card tomorrow cannot change what today's menu meant. It is
   * read by `snapshotIn` — the same function that reads it back out of
   * `messages.payload` — so what the customer saw and what a later tap is routed
   * against are the same object.
   *
   * The answer carries the files and pictures as their own messages, in
   * order, because a card is several WhatsApp messages whenever it hands over
   * an attachment or shows more than one picture: the thread has to append them
   * before the card, not discover them on reload.
   *
   * Deliberately does not pause the agent, unlike a text reply. A human sending
   * a menu is not taking the thread over; the taps under that menu are the
   * agent's to answer, and a paused thread would leave every one of them
   * unanswered.
   */
  async sendCard(
    claims: AuthClaims,
    id: string,
    dto: SendCardDto,
  ): Promise<{
    message: MessageView;
    files: MessageView[];
    photos: MessageView[];
  }> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);
    const { conversationId, waId, account } = await this.forSending(workspaceId, id);

    const snapshot = snapshotIn({ flow: dto.flow, cardId: dto.cardId });

    if (!snapshot) {
      throw new BadRequestException("That card could not be read.");
    }

    const card = snapshot.flow.cards.find((row) => row.id === snapshot.cardId);

    if (!card) {
      throw new BadRequestException("That card is not part of the flow.");
    }

    return this.sender.interactive({
      workspaceId,
      conversationId,
      waId,
      account,
      flow: snapshot.flow,
      card,
      quote: await this.quoteOf(conversationId, dto.quotedMessageId),
    });
  }

  async sendMedia(
    claims: AuthClaims,
    id: string,
    file: UploadedMedia,
    dto: SendMediaDto,
  ): Promise<{ message: MessageView }> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);
    const { conversationId, waId, account } = await this.forSending(workspaceId, id);

    return {
      message: await this.sender.media({
        workspaceId,
        conversationId,
        waId,
        account,
        file,
        caption: dto.caption && dto.caption.length > 0 ? dto.caption : null,
        quote: await this.quoteOf(conversationId, dto.quotedMessageId),
      }),
    };
  }

  /**
   * One emoji on one message. Like every other service message it needs an
   * open window, and the target has to be a message Meta already knows.
   */
  async sendReaction(
    claims: AuthClaims,
    id: string,
    dto: SendReactionDto,
  ): Promise<{ message: MessageView | null }> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);
    const { conversationId, waId, account } = await this.forSending(workspaceId, id);
    const target = await this.quoteOf(conversationId, dto.messageId);

    if (!target) {
      throw new BadRequestException("React to a message in this conversation.");
    }

    return {
      message: await this.sender.reaction({
        workspaceId,
        conversationId,
        waId,
        account,
        target,
        emoji: dto.emoji,
      }),
    };
  }

  async sendLocation(
    claims: AuthClaims,
    id: string,
    dto: SendLocationDto,
  ): Promise<{ message: MessageView }> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);
    const { conversationId, waId, account } = await this.forSending(workspaceId, id);

    return {
      message: await this.sender.location({
        workspaceId,
        conversationId,
        waId,
        account,
        latitude: dto.latitude,
        longitude: dto.longitude,
        name: dto.name ?? null,
        address: dto.address ?? null,
      }),
    };
  }

  async sendContact(
    claims: AuthClaims,
    id: string,
    dto: SendContactDto,
  ): Promise<{ message: MessageView }> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);
    const { conversationId, waId, account } = await this.forSending(workspaceId, id);

    return {
      message: await this.sender.contacts({
        workspaceId,
        conversationId,
        waId,
        account,
        contacts: [
          {
            name: dto.name,
            phones: dto.phone ? [dto.phone] : [],
            emails: dto.email ? [dto.email] : [],
            organization: dto.organization ?? null,
          },
        ],
      }),
    };
  }

  async attachment(
    claims: AuthClaims,
    messageId: string,
  ): Promise<{ url: string; mime: string | null; name: string | null }> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);

    return this.sender.attachment({ workspaceId, messageId });
  }

  /**
   * A template send.
   *
   * Two rules are enforced here and nowhere else: the template has to be
   * approved by Meta, and the variables have to cover what the approved text
   * asks for. The 24-hour window is deliberately absent — a template is the
   * one message WhatsApp lets a business start with.
   */
  async sendTemplate(
    claims: AuthClaims,
    id: string,
    dto: SendTemplateDto,
  ): Promise<{ message: MessageView }> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);

    const template = await this.prisma.messageTemplate.findFirst({
      where: { id: dto.templateId, workspaceId },
      select: {
        name: true,
        language: true,
        businessAccountId: true,
        status: true,
        parameterFormat: true,
        components: true,
        mediaPath: true,
      },
    });

    if (!template) {
      throw new NotFoundException("That template does not exist.");
    }

    if (template.status !== "APPROVED") {
      throw new ConflictException({
        code: "TEMPLATE_NOT_APPROVED",
        message: `“${template.name}” is ${statusWords(template.status)}. Meta has to approve a template before it can be sent.`,
      });
    }

    const shape = shapeOf(template.components);

    const input = {
      shape,
      format: template.parameterFormat,
      values: dto.variables ?? {},
      buttonUrls: dto.buttonUrls ?? {},
      tapTarget: dto.tapTarget ?? null,
    };

    const problems = problemsIn(input);

    if (problems.length > 0) {
      throw new BadRequestException({
        code: "TEMPLATE_VARIABLES_INVALID",
        message: problems,
      });
    }

    // An image header is owed the stored sample, minted now because a signed
    // link outlives the request only briefly.
    const headerImage = await this.templatePhotos.linkOf(template.mediaPath);
    const mediaProblem = headerMediaProblem(shape, headerImage);

    if (mediaProblem) {
      throw new ConflictException({
        code: "TEMPLATE_MEDIA_MISSING",
        message: mediaProblem,
      });
    }

    const built = buildMessage({ ...input, headerImage });
    const { conversationId, waId, account, wabaId } = await this.forTemplateSending(
      workspaceId,
      id,
    );

    // A template lives in one WABA. Sending it from a number on another WABA is
    // refused before Meta does, because Meta's own refusal names template ids
    // rather than the number the agent picked.
    if (
      template.businessAccountId &&
      wabaId &&
      template.businessAccountId !== wabaId
    ) {
      throw new ConflictException({
        code: "TEMPLATE_WRONG_WABA",
        message:
          "That template belongs to a different WhatsApp Business account than the number this chat uses.",
      });
    }

    return {
      message: await this.sender.template({
        workspaceId,
        conversationId,
        waId,
        account,
        name: template.name,
        language: template.language,
        components: built.components,
        body: built.body,
        tapTarget: built.tapTarget,
      }),
    };
  }

  async update(
    claims: AuthClaims,
    id: string,
    dto: UpdateConversationDto,
  ): Promise<{ conversation: ConversationView }> {
    const { workspaceId, userId, role } = await this.workspaces.primaryFor(
      claims,
    );
    const conversation = await this.mustConversation(workspaceId, id);

    const data: Prisma.ConversationUpdateInput = {};

    if (dto.status) data.status = dto.status;

    if (dto.assignedToUserId !== undefined) {
      // Handing work to somebody else is a Manager's right (§3.4). An Agent
      // may still take an unclaimed thread for themselves, which is what the
      // queue's "pick up" affordance does.
      if (role === "AGENT" && dto.assignedToUserId !== userId) {
        throw new ForbiddenException({
          code: "ASSIGN_REQUIRED",
          message: "Only a manager can hand a conversation to somebody else.",
        });
      }

      if (dto.assignedToUserId === null) {
        data.assignedTo = { disconnect: true };
      } else {
        const member = await this.prisma.workspaceMember.findUnique({
          where: {
            workspaceId_userId: { workspaceId, userId: dto.assignedToUserId },
          },
          select: { userId: true },
        });

        if (!member) {
          throw new BadRequestException(
            "That person is not a member of this workspace.",
          );
        }

        data.assignedTo = { connect: { id: dto.assignedToUserId } };
      }
    }

    if (Object.keys(data).length === 0) {
      throw new BadRequestException("Nothing to update.");
    }

    const updated = await this.prisma.conversation.update({
      where: { id: conversation.id },
      data,
      select: CONVERSATION_SELECT,
    });

    return { conversation: conversationView(updated) };
  }

  /**
   * Clears the badge and tells Meta the thread was read. A failure to report
   * the read is logged by the sender and never blocks the agent.
   */
  async markRead(
    claims: AuthClaims,
    id: string,
  ): Promise<{ unreadCount: number }> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);

    const result = await this.prisma.conversation.updateMany({
      where: { id, workspaceId },
      data: { unreadCount: 0 },
    });

    // updateMany counts matched rows, so zero means the thread is not ours.
    if (result.count === 0) {
      throw new NotFoundException("That conversation does not exist.");
    }

    try {
      const target = await this.sendTarget(workspaceId, id);

      await this.sender.read({
        workspaceId,
        conversationId: target.conversationId,
        waId: target.waId,
        account: target.account,
      });
    } catch {
      // No channel connected, or the receipt was refused: the badge is still
      // cleared, which is the half of this that belongs to us.
    }

    return { unreadCount: 0 };
  }

  /**
   * Tells WhatsApp an agent is answering, which also marks the customer's
   * newest message read. The window is not checked: the composer disables
   * itself once it closes, so a call arriving late is already wrong and Meta's
   * refusal is swallowed by the sender.
   */
  async showTyping(
    claims: AuthClaims,
    id: string,
  ): Promise<{ sent: boolean; reason: "no-inbound" | "meta" | null }> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);
    const target = await this.sendTarget(workspaceId, id);

    return this.sender.typing({
      workspaceId,
      conversationId: target.conversationId,
      waId: target.waId,
      account: target.account,
    });
  }

  async addNote(
    claims: AuthClaims,
    id: string,
    dto: CreateNoteDto,
  ): Promise<{ note: NoteView }> {
    const { workspaceId, userId } = await this.workspaces.primaryFor(claims);
    const conversation = await this.mustConversation(workspaceId, id);

    const note = await this.prisma.internalNote.create({
      data: {
        conversationId: conversation.id,
        authorUserId: userId,
        body: dto.body,
      },
      select: NOTE_SELECT,
    });

    return { note: noteView(note) };
  }

  /**
   * Removes the thread, its messages and its notes (cascades), then its stored
   * media. The storage call is best effort: a deletion request must succeed
   * even when Storage is having a bad day.
   */
  async remove(claims: AuthClaims, id: string): Promise<{ deleted: true }> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);
    const conversation = await this.mustConversation(workspaceId, id);

    const stored = await this.prisma.message.findMany({
      where: { conversationId: conversation.id, mediaPath: { not: null } },
      select: { mediaPath: true },
    });

    await this.prisma.conversation.delete({ where: { id: conversation.id } });

    await this.storage.remove(
      stored
        .map((row) => row.mediaPath)
        .filter((path): path is string => Boolean(path)),
    );

    return { deleted: true };
  }

  /**
   * Hides one message from the inbox.
   *
   * A local tombstone, not a recall: Meta's Cloud API has no endpoint that
   * deletes a delivered message. The row stays because `wamid` is the dedupe
   * key for retried deliveries and because campaign and analytics history
   * point at it — only the bubble goes.
   */
  async hideMessage(
    claims: AuthClaims,
    messageId: string,
  ): Promise<{ hidden: true }> {
    const { workspaceId, userId } = await this.workspaces.primaryFor(claims);

    const row = await this.prisma.message.findFirst({
      where: { id: messageId, workspaceId },
      select: { id: true, conversationId: true, deletedAt: true },
    });

    if (!row) throw new NotFoundException("That message does not exist.");

    // Hiding twice is the same answer as hiding once: a retried click must not
    // rewrite who hid it first.
    if (row.deletedAt) return { hidden: true };

    await this.prisma.message.update({
      where: { id: row.id },
      data: { deletedAt: new Date(), deletedByUserId: userId },
    });

    await this.rewritePreview(row.conversationId);

    return { hidden: true };
  }

  /**
   * The queue line is denormalised on the conversation, so hiding the newest
   * message would otherwise leave the bubble gone and its text still showing
   * in the list. `lastMessageAt` is deliberately left alone: the thread really
   * did move then, and re-dating it would reorder the queue.
   */
  private async rewritePreview(conversationId: string): Promise<void> {
    const newest = await this.prisma.message.findFirst({
      where: { conversationId, deletedAt: null, kind: { not: "REACTION" } },
      orderBy: { createdAt: "desc" },
      select: { body: true, kind: true, mediaName: true },
    });

    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { lastMessagePreview: newest ? previewOfRow(newest) : null },
    });
  }

  /**
   * One number of this workspace named explicitly in a query or body.
   *
   * A malformed id is refused before it reaches Prisma (an invalid uuid would
   * surface as P2023), and a missing or foreign row answers 404 exactly like
   * any other missing row, so ids from another tenant cannot be probed.
   *
   * `liveOnly` refuses a disconnected row: its history stays readable, but a
   * number whose credentials were erased cannot start a chat or mark contacts
   * on its own threads.
   */
  private async namedNumber<S extends Prisma.WhatsAppAccountSelect>(
    workspaceId: string,
    accountId: string,
    select: S,
    options: { liveOnly?: boolean } = {},
  ): Promise<Prisma.WhatsAppAccountGetPayload<{ select: S }>> {
    if (!isUuid(accountId)) {
      throw new BadRequestException("Unknown number filter.");
    }

    const row = await this.prisma.whatsAppAccount.findFirst({
      where: { id: accountId, workspaceId },
      select,
    });

    if (!row) {
      throw new NotFoundException({
        code: "NUMBER_MISSING",
        message: "That WhatsApp number does not exist.",
      });
    }

    if (options.liveOnly && (row as { status?: string }).status === "DISCONNECTED") {
      throw new BadRequestException({
        code: "NUMBER_DISCONNECTED",
        message:
          "That WhatsApp number is disconnected. Reconnect it before using it.",
      });
    }

    return row;
  }

  /**
   * A conversation the caller may act on, plus the credentials and window
   * state a reply needs.
   */
  private async forSending(
    workspaceId: string,
    id: string,
  ): Promise<{
    conversationId: string;
    waId: string;
    account: AccountCredentials;
  }> {
    const target = await this.sendTarget(workspaceId, id);

    if (!target.windowOpen) {
      throw new ConflictException({
        code: "WINDOW_CLOSED",
        message: WINDOW_CLOSED_MESSAGE,
      });
    }

    return target;
  }

  /**
   * The same target, minus the window. A template is exactly the message a
   * business is allowed to send after 24 quiet hours, so checking the window
   * here would refuse the feature's only purpose.
   */
  private async forTemplateSending(
    workspaceId: string,
    id: string,
  ): Promise<{
    conversationId: string;
    waId: string;
    account: AccountCredentials;
    wabaId: string | null;
  }> {
    return this.sendTarget(workspaceId, id);
  }

  private async sendTarget(
    workspaceId: string,
    id: string,
  ): Promise<{
    conversationId: string;
    waId: string;
    account: AccountCredentials;
    /** The WhatsApp Business account the conversation's number belongs to. */
    wabaId: string | null;
    windowOpen: boolean;
  }> {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id, workspaceId },
      select: {
        id: true,
        accountId: true,
        lastInboundAt: true,
        contact: { select: { waId: true } },
      },
    });

    if (!conversation) {
      throw new NotFoundException("That conversation does not exist.");
    }

    // The number that received the thread answers it. Reading the workspace's
    // default here would send number A's reply from number B the moment a
    // workspace connects a second number, and Meta would show the customer a
    // separate thread for it. The workspace filter keeps the pair honest even
    // if a row were ever mis-linked.
    const account = await this.prisma.channelAccount.findFirst({
      where: { id: conversation.accountId, workspaceId },
      select: SEND_ACCOUNT_SELECT,
    });

    if (!account) {
      throw new ConflictException({
        code: "NO_CHANNEL",
        message: "Connect a WhatsApp number or an Instagram account before sending messages.",
      });
    }

    const credentials =
      account.channel === "INSTAGRAM" ? account.instagram : account.whatsapp;

    // A disconnected row is still here, because that is what keeps this
    // conversation readable — but it has no token, so nothing can leave through
    // it. The copy names the fix instead of failing later inside the sender.
    if (!credentials || credentials.status === "DISCONNECTED" || !credentials.accessTokenCipher) {
      throw new ConflictException({
        code: "NO_CHANNEL",
        message:
          account.channel === "INSTAGRAM"
            ? "This conversation's Instagram account is disconnected, so it cannot send. Reconnect the account and its history will be here waiting."
            : "This conversation's number is disconnected, so it cannot send. Reconnect the number and its history will be here waiting.",
      });
    }

    return {
      conversationId: conversation.id,
      waId: conversation.contact.waId,
      account: {
        channel: account.channel,
        phoneNumberId: account.whatsapp?.phoneNumberId ?? null,
        instagramId: account.channel === "INSTAGRAM" ? account.externalId : null,
        graphVersion: credentials.graphVersion,
        accessTokenCipher: credentials.accessTokenCipher,
      },
      wabaId: account.whatsapp?.businessAccountId ?? null,
      windowOpen: windowOpen(conversation.lastInboundAt),
    };
  }

  /**
   * The message behind a quote or a reaction, as both the client (row id) and
   * Meta (wamid) name it. Refuses a row from another conversation, and a row
   * that never reached WhatsApp — Meta cannot quote something it never saw.
   */
  private async quoteOf(
    conversationId: string,
    messageId: string | undefined,
  ): Promise<Quote | null> {
    if (!messageId) return null;

    const row = await this.prisma.message.findFirst({
      where: { id: messageId, conversationId },
      select: { id: true, wamid: true },
    });

    if (!row) {
      throw new NotFoundException("The message you are quoting is not in this conversation.");
    }

    if (!row.wamid) {
      throw new ConflictException({
        code: "QUOTE_NOT_SENT",
        message: "That message has not reached WhatsApp yet, so it cannot be quoted.",
      });
    }

    return { id: row.id, wamid: row.wamid };
  }

  private async mustConversation(
    workspaceId: string,
    id: string,
  ): Promise<ConversationSource> {
    const row = await this.prisma.conversation.findFirst({
      where: { id, workspaceId },
      select: CONVERSATION_SELECT,
    });

    if (!row) {
      throw new NotFoundException("That conversation does not exist.");
    }

    return row;
  }
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value,
  );
}

interface NumberStats {
  open: number;
  pending: number;
  closed: number;
  total: number;
  unread: number;
}

function emptyStats(): NumberStats {
  return { open: 0, pending: 0, closed: 0, total: 0, unread: 0 };
}

/**
 * The queue a Support Agent works: what is theirs, plus what nobody owns yet.
 *
 * Closed unclaimed threads are left out — the archive is a Manager's to read,
 * and an Agent's badge should not count it. A thread assigned to a colleague
 * is invisible here, which is the whole point of assignment.
 */
function agentQueue(userId: string): Prisma.ConversationWhereInput {
  return {
    OR: [
      { assignedToUserId: userId },
      { assignedToUserId: null, status: { not: "CLOSED" } },
    ],
  };
}

/** Meta's review states in the sentence a sender can act on. */
const STATUS_WORDS: Record<string, string> = {
  PENDING: "still in review",
  REJECTED: "rejected",
  PAUSED: "paused",
  DISABLED: "disabled",
  FLAGGED: "flagged",
  PENDING_DELETION: "pending deletion",
  DELETED: "deleted",
  IN_APPEAL: "in appeal",
};

function statusWords(status: string): string {
  return STATUS_WORDS[status] ?? status.toLowerCase().replace(/_/g, " ");
}
