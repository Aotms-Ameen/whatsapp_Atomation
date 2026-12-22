import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";

import type { AuthClaims } from "../auth/auth.types";
import {
  normaliseRecipients,
  normaliseWaId,
  REPORT_SAMPLE,
  type RecipientImportReport,
  type RecipientInput,
} from "../campaigns/campaigns.recipients";
import { PrismaService } from "../prisma/prisma.service";
import { WorkspacesService } from "../workspaces/workspaces.service";
import type { CreateContactDto, ImportContactsDto, UpdateContactDto } from "./contacts.dto";

/** One contact as the workspace screen reads it. */
export interface ContactView {
  id: string;
  name: string;
  /** `wa_id` digits with the country code: what Meta addresses. */
  phone: string;
  /** The number as it was typed or imported, when it differs. */
  phoneDisplay: string | null;
  email: string;
  /** The customer's own reference (`external_id`), shown as "identity". */
  identity: string;
  tags: string[];
  createdAt: string;
  lastSeenAt: string | null;
}

type ContactRow = {
  id: string;
  waId: string;
  profileName: string | null;
  phoneDisplay: string | null;
  email: string | null;
  externalId: string | null;
  tags: string[];
  createdAt: Date;
  lastSeenAt: Date | null;
};

const CONTACT_SELECT = {
  id: true,
  waId: true,
  profileName: true,
  phoneDisplay: true,
  email: true,
  externalId: true,
  tags: true,
  createdAt: true,
  lastSeenAt: true,
} as const;

/** How many contacts one list call returns. */
export const CONTACT_LIST_LIMIT = 5_000;

const PHONE_RULE =
  "Not a usable number. Write it in digits with the country code, for example 919876543210.";

const CONTACT_EXISTS = {
  code: "CONTACT_EXISTS",
  message: "A contact with this number already exists.",
};

function text(value: string | undefined | null): string | null {
  const trimmed = (value ?? "").trim();

  return trimmed.length > 0 ? trimmed : null;
}

function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === "P2002";
}

/** How many labels one contact may carry. */
export const MAX_CONTACT_TAGS = 10;
/** The longest single label, after trimming. */
export const MAX_TAG_LENGTH = 32;

/**
 * Trim, collapse whitespace, drop empties and case-insensitive duplicates,
 * then cap the count and the length. The address book never refuses a row
 * over a label: whatever survives cleaning is stored.
 */
export function normaliseTags(raw: string[] | undefined | null): string[] {
  const out: string[] = [];
  const seen = new Set<string>();

  for (const value of raw ?? []) {
    if (typeof value !== "string") continue;

    const tag = value.trim().replace(/\s+/g, " ").slice(0, MAX_TAG_LENGTH).trim();
    if (!tag) continue;

    const key = tag.toLowerCase();
    if (seen.has(key)) continue;

    seen.add(key);
    out.push(tag);

    if (out.length >= MAX_CONTACT_TAGS) break;
  }

  return out;
}

export function contactView(row: ContactRow): ContactView {
  return {
    id: row.id,
    name: row.profileName ?? "",
    phone: row.waId,
    phoneDisplay: row.phoneDisplay ?? null,
    email: row.email ?? "",
    identity: row.externalId ?? "",
    tags: row.tags ?? [],
    createdAt: row.createdAt.toISOString(),
    lastSeenAt: row.lastSeenAt ? row.lastSeenAt.toISOString() : null,
  };
}

/**
 * The workspace's own contact list.
 *
 * Contacts are created by the WhatsApp webhook, by a campaign list import, or
 * here by hand. Every query is scoped by the workspace the token resolves to,
 * so a contact id from another tenant answers 404 exactly like a missing one.
 */
@Injectable()
export class ContactsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workspaces: WorkspacesService,
  ) {}

  async list(claims: AuthClaims): Promise<{ contacts: ContactView[] }> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);

    const rows = await this.prisma.contact.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "desc" },
      take: CONTACT_LIST_LIMIT,
      select: CONTACT_SELECT,
    });

    return { contacts: rows.map(contactView) };
  }

  async create(
    claims: AuthClaims,
    dto: CreateContactDto,
  ): Promise<{ contact: ContactView }> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);

    const phone = dto.phone.trim();
    const waId = normaliseWaId(phone);

    if (!waId) {
      throw new BadRequestException({ code: "PHONE_INVALID", message: PHONE_RULE });
    }

    const existing = await this.prisma.contact.findUnique({
      where: { workspaceId_waId: { workspaceId, waId } },
      select: { id: true },
    });

    if (existing) throw new ConflictException(CONTACT_EXISTS);

    try {
      const row = await this.prisma.contact.create({
        data: {
          workspaceId,
          waId,
          profileName: text(dto.name),
          phoneDisplay: phone,
          email: text(dto.email),
          externalId: text(dto.identity),
          tags: normaliseTags(dto.tags),
        },
        select: CONTACT_SELECT,
      });

      return { contact: contactView(row) };
    } catch (error) {
      // Two saves of the same number raced past the lookup above.
      if (isUniqueViolation(error)) throw new ConflictException(CONTACT_EXISTS);
      throw error;
    }
  }

  async update(
    claims: AuthClaims,
    id: string,
    dto: UpdateContactDto,
  ): Promise<{ contact: ContactView }> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);

    const current = await this.prisma.contact.findFirst({
      where: { id, workspaceId },
      select: { id: true, waId: true },
    });

    if (!current) {
      throw new NotFoundException({ code: "CONTACT_MISSING", message: "Unknown contact." });
    }

    const data: Prisma.ContactUpdateInput = {};

    if (dto.name !== undefined) data.profileName = text(dto.name);
    if (dto.email !== undefined) data.email = text(dto.email);
    if (dto.identity !== undefined) data.externalId = text(dto.identity);
    if (dto.tags !== undefined) data.tags = normaliseTags(dto.tags);

    if (dto.phone !== undefined) {
      const phone = dto.phone.trim();
      const waId = normaliseWaId(phone);

      if (!waId) {
        throw new BadRequestException({ code: "PHONE_INVALID", message: PHONE_RULE });
      }

      if (waId !== current.waId) {
        const clash = await this.prisma.contact.findUnique({
          where: { workspaceId_waId: { workspaceId, waId } },
          select: { id: true },
        });

        if (clash) throw new ConflictException(CONTACT_EXISTS);

        data.waId = waId;
      }

      data.phoneDisplay = phone;
    }

    if (Object.keys(data).length === 0) {
      const row = await this.prisma.contact.findFirstOrThrow({
        where: { id, workspaceId },
        select: CONTACT_SELECT,
      });

      return { contact: contactView(row) };
    }

    try {
      const row = await this.prisma.contact.update({
        where: { id },
        data,
        select: CONTACT_SELECT,
      });

      return { contact: contactView(row) };
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(CONTACT_EXISTS);
      throw error;
    }
  }

  /**
   * Removing a contact removes it from the audience. A contact that already has
   * conversations or campaign rows is refused instead: the foreign keys
   * cascade, so deleting would take message history and campaign reports with
   * it.
   */
  async remove(claims: AuthClaims, id: string): Promise<{ deleted: true }> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);

    const contact = await this.prisma.contact.findFirst({
      where: { id, workspaceId },
      select: { id: true },
    });

    if (!contact) {
      throw new NotFoundException({ code: "CONTACT_MISSING", message: "Unknown contact." });
    }

    const [conversations, campaignRows] = await Promise.all([
      this.prisma.conversation.count({ where: { contactId: id } }),
      this.prisma.campaignRecipient.count({ where: { contactId: id } }),
    ]);

    if (conversations > 0 || campaignRows > 0) {
      throw new ConflictException({
        code: "CONTACT_IN_USE",
        message:
          "This contact has conversations or campaign history, so it cannot be deleted.",
      });
    }

    await this.prisma.contact.delete({ where: { id } });

    return { deleted: true };
  }

  /**
   * A spreadsheet import. Rows are cleaned exactly like a campaign list, and
   * what was dropped or already known comes back in the report so the screen
   * can say so out loud. A known contact keeps what it has; only blanks fill.
   */
  async importContacts(
    claims: AuthClaims,
    dto: ImportContactsDto,
  ): Promise<RecipientImportReport> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);

    const rows: RecipientInput[] = dto.contacts;
    const { entries, duplicates, invalid } = normaliseRecipients(rows);

    // Labels travel outside `normaliseRecipients` so campaign imports keep
    // their own row shape untouched. Repeated numbers fold their labels in.
    const tagsByWaId = new Map<string, string[]>();

    for (const row of dto.contacts) {
      if (!row.tags || row.tags.length === 0) continue;

      const waId = normaliseWaId(row.phone ?? "");
      if (!waId) continue;

      tagsByWaId.set(
        waId,
        normaliseTags([...(tagsByWaId.get(waId) ?? []), ...row.tags]),
      );
    }

    const existing = await this.prisma.contact.findMany({
      where: { workspaceId, waId: { in: entries.map((entry) => entry.waId) } },
      select: {
        id: true,
        waId: true,
        profileName: true,
        email: true,
        externalId: true,
        tags: true,
      },
    });

    const byWaId = new Map(existing.map((contact) => [contact.waId, contact]));
    const already = entries.filter((entry) => byWaId.has(entry.waId));
    const fresh = entries.filter((entry) => !byWaId.has(entry.waId));

    const duplicateReport = {
      count: duplicates.count + already.length,
      phones: [
        ...duplicates.phones,
        ...already.map((entry) => entry.waId),
      ].slice(0, REPORT_SAMPLE),
    };

    const fills = already.flatMap((entry) => {
      const contact = byWaId.get(entry.waId);

      if (!contact) return [];

      const data: Prisma.ContactUpdateInput = {};

      if (!contact.profileName && entry.name) data.profileName = entry.name;
      if (!contact.email && entry.email) data.email = entry.email;
      if (!contact.externalId && entry.externalId) data.externalId = entry.externalId;

      const currentTags = contact.tags ?? [];
      const mergedTags = normaliseTags([
        ...currentTags,
        ...(tagsByWaId.get(entry.waId) ?? []),
      ]);

      // A known contact keeps what it has; labels only ever accumulate.
      if (mergedTags.length > currentTags.length) data.tags = mergedTags;

      return Object.keys(data).length > 0
        ? [this.prisma.contact.update({ where: { id: contact.id }, data })]
        : [];
    });

    let added = 0;

    if (fresh.length > 0) {
      const created = await this.prisma.contact.createMany({
        data: fresh.map((entry) => ({
          workspaceId,
          waId: entry.waId,
          profileName: entry.name,
          phoneDisplay: entry.phoneDisplay,
          email: entry.email,
          externalId: entry.externalId,
          tags: tagsByWaId.get(entry.waId) ?? [],
        })),
        skipDuplicates: true,
      });

      added = created.count;
    }

    if (fills.length > 0) await this.prisma.$transaction(fills);

    const total = await this.prisma.contact.count({ where: { workspaceId } });

    return { added, total, duplicates: duplicateReport, invalid };
  }
}
