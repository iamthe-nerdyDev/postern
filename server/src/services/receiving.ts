import { type PushMailContext, type PushService } from "./push";
import { UnroutedEmailRepository } from "../repositories/unroutedEmail";
import { ThreadStateRepository } from "../repositories/threadState";
import { AuditLogRepository } from "../repositories/auditLog";
import { MessageRepository } from "../repositories/message";
import { MailboxRepository } from "../repositories/mailbox";
import { RecipientResolver } from "./recipientResolver";
import { sanitizeEmailHtml } from "./sanitize";
import { ThreadRepository } from "../repositories/thread";
import { ThreadingService } from "./threading";
import { EmailProvider } from "../providers/emailProvider";
import { htmlToText } from "html-to-text";
import { ObjectId } from "mongodb";
import { Address } from "../domain/entities";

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

  async processReceivedEmail(emailId: string): Promise<void> {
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
    const headers = received.headers ?? {};
    const messageId = headers["message-id"] || headers["Message-ID"] || "";

    const rfcMessageId = messageId.replace(/[<>]/g, "");
    const inReplyTo = headers["in-reply-to"]?.replace(/[<>]/g, "");
    const references = (headers["references"]?.split(/\s+/) ?? [])
      .map((r) => r.replace(/[<>]/g, ""))
      .filter(Boolean);

    const mailboxes = await this.mailboxRepository.find({ isActive: true });
    const mailboxAddresses = mailboxes.map((m) => m.address);

    const recipients = this.recipientResolver.resolve({
      mailboxAddresses,
      to: to.map((a) => a.address),
      cc: cc.map((a) => a.address),
      envelopeRecipient: received.envelope?.recipient,
    });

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
    const now = new Date();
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
        now,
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
          rfcMessageIds: [rfcMessageId, ...references].filter(Boolean),
          messageCount: 1,
          snippet,
          lastMessageAt: now,
          createdAt: now,
          updatedAt: now,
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
              ...threadDoc.rfcMessageIds,
              rfcMessageId,
              ...references,
            ]),
          ]
        : [rfcMessageId, ...references].filter(Boolean);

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
        occurredAt: now,
        createdAt: now,
        updatedAt: now,
      } as any);

      await this.threadRepository.updateLastMessage(finalThreadId, {
        lastMessageAt: now,
        messageCount: (threadDoc?.messageCount ?? 0) + 1,
        snippet,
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

    if (pushContexts.length > 0) {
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
