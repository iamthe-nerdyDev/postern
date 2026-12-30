import {
  EmailProvider,
  SentEmailContent,
  SentEmailSummary,
} from "../providers/emailProvider";
import { type PushMailContext, type PushService } from "./push";
import { getHeader, parseMessageIds } from "./emailHeaders";
import { UnroutedEmailRepository } from "../repositories/unroutedEmail";
import { Address, OutboundStatus } from "../domain/entities";
import { ThreadStateRepository } from "../repositories/threadState";
import { AuditLogRepository } from "../repositories/auditLog";
import { MessageRepository } from "../repositories/message";
import { MailboxRepository } from "../repositories/mailbox";
import { RecipientResolver } from "./recipientResolver";
import { sanitizeEmailHtml } from "./sanitize";
import { ThreadRepository } from "../repositories/thread";
import { ThreadingService } from "./threading";
import { htmlToText } from "html-to-text";
import { ObjectId } from "mongodb";

export interface ReceivingServiceDeps {
  emailProvider: EmailProvider;
  messageRepository: MessageRepository;
  threadRepository: ThreadRepository;
  threadStateRepository: ThreadStateRepository;
  mailboxRepository: MailboxRepository;
  unroutedEmailRepository: UnroutedEmailRepository;
  auditLogRepository: AuditLogRepository;
  pushService: PushService;
}

export class ReceivingService {
  private readonly emailProvider: EmailProvider;
  private readonly messageRepository: MessageRepository;
  private readonly threadRepository: ThreadRepository;
  private readonly threadStateRepository: ThreadStateRepository;
  private readonly mailboxRepository: MailboxRepository;
  private readonly unroutedEmailRepository: UnroutedEmailRepository;
  private readonly auditLogRepository: AuditLogRepository;
  private readonly pushService: PushService;
  private readonly threading = new ThreadingService();
  private readonly recipientResolver = new RecipientResolver();

  constructor(deps: ReceivingServiceDeps) {
    this.emailProvider = deps.emailProvider;
    this.messageRepository = deps.messageRepository;
    this.threadRepository = deps.threadRepository;
    this.threadStateRepository = deps.threadStateRepository;
    this.mailboxRepository = deps.mailboxRepository;
    this.unroutedEmailRepository = deps.unroutedEmailRepository;
    this.auditLogRepository = deps.auditLogRepository;
    this.pushService = deps.pushService;
  }

  async processReceivedEmail(
    emailId: string,
    options: { notify?: boolean; mailboxId?: string } = {},
  ): Promise<void> {
    const received = await this.emailProvider.getReceivedEmail(emailId);
    if (!received) return;

    const from = received.from
      ? this.parseAddress(received.from)
      : { address: "" };
    const to = (received.to ?? []).map((a) => this.parseAddress(a));
    const cc = (received.cc ?? []).map((a) => this.parseAddress(a));
    const bcc = (received.bcc ?? []).map((a) => this.parseAddress(a));

    const subject = received.subject ?? "";
    const html = received.html ? sanitizeEmailHtml(received.html) : null;
    const text = received.text ?? null;
    const plainText = text ?? (html ? htmlToText(html) : "");
    const headers = (received.headers ?? {}) as Record<string, unknown>;
    const rfcMessageId =
      parseMessageIds(getHeader(headers, "message-id"))[0] ?? "";
    const inReplyTo = parseMessageIds(getHeader(headers, "in-reply-to"))[0];
    const references = parseMessageIds(getHeader(headers, "references"));

    const mailboxes = await this.mailboxRepository.find({ isActive: true });
    const mailboxAddresses = mailboxes.map((m) => m.address);

    let recipients = this.recipientResolver.resolve({
      mailboxAddresses,
      to: to.map((a) => a.address),
      cc: cc.map((a) => a.address),
      envelopeRecipient: received.envelope?.recipient,
    });

    if (options.mailboxId) {
      const target = mailboxes.find((m) => m.id === options.mailboxId);
      if (!target) return;

      const targetAddress = target.address.toLowerCase();
      recipients = recipients.filter(
        (r) => r.mailboxAddress.toLowerCase() === targetAddress,
      );

      if (recipients.length === 0) return;
    }

    if (recipients.length === 0) {
      await this.unroutedEmailRepository.insertOne({
        _id: new ObjectId().toString(),
        id: new ObjectId().toString(),
        subject,
        from: { name: from.name, address: from.address },
        to: to.map((a) => ({ name: a.name, address: a.address })),
        cc: cc.map((a) => ({ name: a.name, address: a.address })),
        html,
        text: plainText,
        receivedAt: new Date(),
        resendEmailId: emailId,
      } as any);

      return;
    }

    const snippet = plainText.slice(0, 140);
    const headersDate = getHeader(headers, "date");
    const receivedAt =
      this.parseEmailDate(
        typeof headersDate === "string" ? headersDate : undefined,
      ) ?? new Date();
    const pushContexts: PushMailContext[] = [];

    for (const { mailboxAddress, role } of recipients) {
      const mailbox = mailboxes.find(
        (m) => m.address === mailboxAddress.toLowerCase(),
      );

      if (!mailbox) continue;

      const alreadyStored =
        await this.messageRepository.findByMailboxAndResendEmailId(
          mailbox.id,
          emailId,
        );

      if (alreadyStored) continue;

      const existingThreads = await this.threadRepository.findByMailbox(
        mailbox.id,
      );

      const threadId = this.threading.findThread(
        existingThreads.map((t) => ({
          id: t.id,
          normalizedSubject: t.normalizedSubject,
          participants: t.participants,
          rfcMessageIds: t.rfcMessageIds,
          lastMessageAt: t.lastMessageAt,
        })),
        { inReplyTo, references, from, to, cc, subject },
        receivedAt,
      );

      let finalThreadId: string;
      if (threadId) {
        finalThreadId = threadId;
      } else {
        const newThreadId = new ObjectId().toString();
        const normalizedSubject = this.threading.normalizeSubject(subject);
        const participants = this.threading.participantsOf([
          from,
          ...to,
          ...cc,
        ]);

        await this.threadRepository.insertOne({
          _id: newThreadId,
          id: newThreadId,
          mailboxId: mailbox.id,
          subject,
          normalizedSubject,
          participants,
          rfcMessageIds: [
            ...new Set([rfcMessageId, ...references].filter(Boolean)),
          ],
          messageCount: 0,
          snippet,
          lastMessageAt: receivedAt,
          createdAt: receivedAt,
          updatedAt: receivedAt,
        } as any);

        finalThreadId = newThreadId;
      }

      const threadDoc = await this.threadRepository.findById(finalThreadId);
      const allParticipants = threadDoc
        ? [
            ...new Set([
              ...threadDoc.participants,
              from.address.toLowerCase(),
              ...to.map((a) => a.address.toLowerCase()),
              ...cc.map((a) => a.address.toLowerCase()),
            ]),
          ]
        : this.threading.participantsOf([from, ...to, ...cc]);

      const allRfcIds = threadDoc
        ? [
            ...new Set([
              ...parseMessageIds(threadDoc.rfcMessageIds),
              rfcMessageId,
              ...references,
            ]),
          ]
        : [...new Set([rfcMessageId, ...references].filter(Boolean))];

      await this.messageRepository.insertOne({
        _id: new ObjectId().toString(),
        id: new ObjectId().toString(),
        threadId: finalThreadId,
        mailboxId: mailbox.id,
        direction: "in",
        resendEmailId: emailId,
        rfcMessageId,
        inReplyTo: inReplyTo || undefined,
        references,
        from: { name: from.name, address: from.address },
        to: to.map((a) => ({ name: a.name, address: a.address })),
        cc: cc.map((a) => ({ name: a.name, address: a.address })),
        bcc: bcc.map((a) => ({ name: a.name, address: a.address })),
        replyTo: (received.reply_to ?? []).map((a) => ({
          name: a.name,
          address: a.email,
        })),
        subject,
        html,
        text: plainText,
        attachments: (received.attachments ?? []).map((a, i) =>
          this.threading.attachmentItem(`att-${emailId}-${i}`, {
            filename: a.filename ?? "",
            contentType: a.content_type,
            size: a.size,
            id: a.id,
            contentId: a.content_id,
          }),
        ),
        recipientRole: role,
        status: "received",
        occurredAt: receivedAt,
        createdAt: receivedAt,
        updatedAt: receivedAt,
      } as any);

      const previousLastMessageAt = threadDoc?.lastMessageAt;
      const isNewest = !previousLastMessageAt || receivedAt >= previousLastMessageAt;

      await this.threadRepository.updateLastMessage(finalThreadId, {
        lastMessageAt: isNewest ? receivedAt : previousLastMessageAt,
        messageCount: (threadDoc?.messageCount ?? 0) + 1,
        snippet: isNewest ? snippet : (threadDoc?.snippet ?? snippet),
        participants: allParticipants,
        rfcMessageIds: allRfcIds,
      });

      const memberUserIds =
        mailbox.type === "personal"
          ? ([mailbox.ownerUserId].filter(Boolean) as string[])
          : mailbox.memberUserIds;

      for (const uid of memberUserIds) {
        await this.threadStateRepository.upsert(uid, finalThreadId, {});
      }

      pushContexts.push({
        mailboxId: mailbox.id,
        threadId: finalThreadId,
        role,
      });
    }

    if (pushContexts.length > 0 && options.notify !== false) {
      try {
        await this.pushService.notifyNewMessage({
          contexts: pushContexts,
          senderAddress: from.address,
          senderName: from.name,
          subject,
          snippet,
        });
      } catch (err) {
        console.error("Push notification failed:", err);
      }
    }

    await this.auditLogRepository.create({
      actorUserId: undefined,
      action: "email.received",
      targetType: "email",
      targetId: emailId,
      meta: {
        subject,
        recipientCount: recipients.length,
      },
    });
  }

  async syncMailboxHistory(
    mailboxId: string,
    options: { maxImported?: number; maxScanned?: number } = {},
  ): Promise<{
    imported: number;
    skipped: number;
    failed: number;
    scanned: number;
    hasMore: boolean;
  }> {
    const mailbox = await this.mailboxRepository.findById(mailboxId);
    if (!mailbox) throw new Error("Mailbox not found");

    const maxImported = Math.max(1, Math.min(options.maxImported ?? 100, 500));
    const maxScanned = Math.max(
      maxImported,
      Math.min(options.maxScanned ?? 5000, 10000),
    );
    const pageSize = 100;

    let after: string | undefined;
    let imported = 0;
    let skipped = 0;
    let failed = 0;
    let scanned = 0;
    let receivedHasMore = false;
    let sentHasMore = false;

    while (scanned < maxScanned && imported < maxImported) {
      const page = await this.emailProvider.listReceivedEmailsForRecipient({
        recipient: mailbox.address,
        limit: pageSize,
        after,
      });

      if (page.emails.length === 0) {
        receivedHasMore = false;
        break;
      }

      let stoppedEarly = false;
      for (let i = 0; i < page.emails.length; i++) {
        if (scanned >= maxScanned || imported >= maxImported) {
          stoppedEarly = true;
          break;
        }

        const email = page.emails[i];
        scanned++;
        after = email.id;

        const existing =
          await this.messageRepository.findByMailboxAndResendEmailId(
            mailbox.id,
            email.id,
          );
        if (existing) {
          skipped++;
          continue;
        }

        try {
          await this.processReceivedEmail(email.id, {
            notify: false,
            mailboxId: mailbox.id,
          });

          const stored =
            await this.messageRepository.findByMailboxAndResendEmailId(
              mailbox.id,
              email.id,
            );

          if (stored) imported++;
          else skipped++;
        } catch (err) {
          failed++;
          console.error(
            `Failed to sync received email ${email.id} for ${mailbox.address}:`,
            err,
          );
        }
      }

      if (stoppedEarly) {
        receivedHasMore = true;
        break;
      }

      if (!page.hasMore) {
        receivedHasMore = false;
        break;
      }

      if (!after) break;
      receivedHasMore = true;
    }

    let sentAfter: string | undefined;
    let sentLoopRan = false;
    while (scanned < maxScanned && imported < maxImported) {
      sentLoopRan = true;
      let page: { emails: SentEmailSummary[]; hasMore: boolean };

      try {
        page = await this.emailProvider.listSentEmails({
          limit: pageSize,
          after: sentAfter,
        });
      } catch (err) {
        failed++;
        console.error(
          `Failed to list sent email history for ${mailbox.address}:`,
          err,
        );

        break;
      }

      if (page.emails.length === 0) {
        sentHasMore = false;
        break;
      }

      let stoppedEarly = false;
      for (let i = 0; i < page.emails.length; i++) {
        if (scanned >= maxScanned || imported >= maxImported) {
          stoppedEarly = true;
          break;
        }

        const summary = page.emails[i];
        scanned++;
        sentAfter = summary.id;

        const fromAddress = summary.from
          ? this.parseAddress(summary.from).address.toLowerCase()
          : "";
        if (fromAddress !== mailbox.address.toLowerCase()) continue;

        const existing =
          await this.messageRepository.findByMailboxAndResendEmailId(
            mailbox.id,
            summary.id,
          );
        if (existing) {
          skipped++;
          continue;
        }

        try {
          const sent = await this.emailProvider.getSentEmail(summary.id);
          const hasContent = Boolean(
            sent &&
            (sent.message_id ||
              sent.subject ||
              sent.html ||
              sent.text ||
              (sent.to && sent.to.length > 0)),
          );
          if (!hasContent) {
            skipped++;
            continue;
          }

          await this.importSentEmail(mailbox, summary.id, sent, summary);
          imported++;
        } catch (err) {
          failed++;
          console.error(
            `Failed to sync sent email ${summary.id} for ${mailbox.address}:`,
            err,
          );
        }
      }

      if (stoppedEarly) {
        sentHasMore = true;
        break;
      }

      if (!page.hasMore) {
        sentHasMore = false;
        break;
      }

      if (!sentAfter) break;
      sentHasMore = true;
    }

    if (!sentLoopRan) sentHasMore = true;

    return {
      imported,
      skipped,
      failed,
      scanned,
      hasMore: receivedHasMore || sentHasMore,
    };
  }

  private async importSentEmail(
    mailbox: {
      id: string;
      address: string;
      type: "personal" | "group";
      ownerUserId?: string;
      memberUserIds: string[];
    },
    emailId: string,
    sent: SentEmailContent,
    summary?: SentEmailSummary,
  ): Promise<void> {
    const from = sent.from
      ? this.parseAddress(sent.from)
      : summary?.from
        ? this.parseAddress(summary.from)
        : { address: mailbox.address };
    const to = sent.to?.length
      ? sent.to.map((a) => this.parseAddress(a))
      : (summary?.to ?? []).map((a) => this.parseAddress(a));
    const cc = (sent.cc ?? []).map((a) => this.parseAddress(a));
    const bcc = (sent.bcc ?? []).map((a) => this.parseAddress(a));

    const subject = sent.subject ?? summary?.subject ?? "";
    const html = sent.html ? sanitizeEmailHtml(sent.html) : null;
    const text = sent.text ?? null;
    const plainText = text ?? (html ? htmlToText(html) : "");
    const headers = (sent.headers ?? {}) as Record<string, unknown>;
    const rfcMessageId =
      parseMessageIds(getHeader(headers, "message-id"))[0] ??
      parseMessageIds(sent.message_id)[0] ??
      "";
    const inReplyTo = parseMessageIds(getHeader(headers, "in-reply-to"))[0];
    const references = parseMessageIds(getHeader(headers, "references"));
    const occurredAt =
      this.parseEmailDate(sent.created_at ?? summary?.created_at) ?? new Date();
    const snippet = plainText.slice(0, 140);
    const now = new Date();

    const existingThreads = await this.threadRepository.findByMailbox(
      mailbox.id,
    );
    const matchReferences = [
      ...new Set([...references, ...(rfcMessageId ? [rfcMessageId] : [])]),
    ];
    const matchedThreadId = this.threading.findThread(
      existingThreads.map((t) => ({
        id: t.id,
        normalizedSubject: t.normalizedSubject,
        participants: t.participants,
        rfcMessageIds: parseMessageIds(t.rfcMessageIds),
        lastMessageAt: t.lastMessageAt,
      })),
      { inReplyTo, references: matchReferences, from, to, cc, subject },
      occurredAt,
    );

    let finalThreadId: string;
    if (matchedThreadId) {
      finalThreadId = matchedThreadId;
    } else {
      const newThreadId = new ObjectId().toString();
      const normalizedSubject = this.threading.normalizeSubject(subject);
      const participants = this.threading.participantsOf([from, ...to, ...cc]);

      await this.threadRepository.insertOne({
        _id: newThreadId,
        id: newThreadId,
        mailboxId: mailbox.id,
        subject,
        normalizedSubject,
        participants,
        rfcMessageIds: [
          ...new Set([rfcMessageId, ...references].filter(Boolean)),
        ],
        messageCount: 0,
        snippet,
        lastMessageAt: occurredAt,
        createdAt: occurredAt,
        updatedAt: occurredAt,
      } as any);

      finalThreadId = newThreadId;
    }

    const threadDoc = await this.threadRepository.findById(finalThreadId);
    const allParticipants = threadDoc
      ? [
          ...new Set([
            ...threadDoc.participants,
            from.address.toLowerCase(),
            ...to.map((a) => a.address.toLowerCase()),
            ...cc.map((a) => a.address.toLowerCase()),
          ]),
        ]
      : this.threading.participantsOf([from, ...to, ...cc]);

    const allRfcIds = threadDoc
      ? [
          ...new Set([
            ...parseMessageIds(threadDoc.rfcMessageIds),
            rfcMessageId,
            ...references,
          ]),
        ]
      : [...new Set([rfcMessageId, ...references].filter(Boolean))];

    await this.messageRepository.insertOne({
      _id: new ObjectId().toString(),
      id: new ObjectId().toString(),
      threadId: finalThreadId,
      mailboxId: mailbox.id,
      direction: "out",
      resendEmailId: emailId,
      rfcMessageId: rfcMessageId || undefined,
      inReplyTo: inReplyTo || undefined,
      references,
      from: { name: from.name, address: from.address },
      to: to.map((a) => ({ name: a.name, address: a.address })),
      cc: cc.map((a) => ({ name: a.name, address: a.address })),
      bcc: bcc.map((a) => ({ name: a.name, address: a.address })),
      replyTo: (sent.reply_to ?? []).map((a) => ({
        name: a.name,
        address: a.email ?? "",
      })),
      subject,
      html,
      text: plainText,
      attachments: [],
      sentByUserId:
        mailbox.type === "personal" ? mailbox.ownerUserId : undefined,
      status: this.mapSentStatus(sent.last_event ?? summary?.last_event),
      occurredAt,
      createdAt: now,
      updatedAt: now,
    } as any);

    const previousLastMessageAt = threadDoc?.lastMessageAt;
    const isNewest =
      !previousLastMessageAt || occurredAt >= previousLastMessageAt;

    await this.threadRepository.updateLastMessage(finalThreadId, {
      lastMessageAt: isNewest ? occurredAt : previousLastMessageAt,
      messageCount: (threadDoc?.messageCount ?? 0) + 1,
      snippet: isNewest ? snippet : (threadDoc?.snippet ?? snippet),
      participants: allParticipants,
      rfcMessageIds: allRfcIds,
    });

    const memberUserIds =
      mailbox.type === "personal"
        ? ([mailbox.ownerUserId].filter(Boolean) as string[])
        : mailbox.memberUserIds;

    for (const uid of memberUserIds) {
      await this.threadStateRepository.upsert(uid, finalThreadId, {
        isRead: true,
      });
    }
  }

  private parseEmailDate(value?: string): Date | null {
    if (!value) return null;
    let normalized = value.trim().replace(" ", "T");
    normalized = normalized.replace(/(\.\d{3})\d+/, "$1");
    normalized = normalized.replace(/([+-]\d{2})$/, "$1:00");
    const date = new Date(normalized);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  private mapSentStatus(value?: string): OutboundStatus {
    switch (value) {
      case "queued":
        return "queued";
      case "sent":
        return "sent";
      case "delivered":
        return "delivered";
      case "delivery_delayed":
      case "delayed":
        return "delayed";
      case "bounced":
        return "bounced";
      case "complained":
        return "complained";
      case "failed":
        return "failed";
      case "suppressed":
        return "suppressed";
      default:
        return "sent";
    }
  }

  private parseAddress(
    addr: { email?: string; name?: string } | string,
  ): Address {
    if (typeof addr === "string") {
      const match = /^(.*?)\s*<([^>]+)>\s*$/.exec(addr.trim());
      if (match) {
        return {
          name: match[1].trim() || undefined,
          address: match[2],
        };
      }

      return { address: addr };
    }

    return {
      name: addr.name,
      address: addr.email ?? "",
    };
  }
}
