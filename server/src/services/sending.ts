import { Message, AttachmentItem } from "../domain/entities";
import { ThreadStateRepository } from "../repositories/threadState";
import { MailboxRepository } from "../repositories/mailbox";
import { MessageRepository } from "../repositories/message";
import { sanitizeEmailHtml } from "./sanitize";
import { ThreadRepository } from "../repositories/thread";
import { ThreadingService } from "./threading";
import { parseMessageIds } from "./emailHeaders";
import { UserRepository } from "../repositories/user";
import { EmailProvider } from "../providers/emailProvider";
import { NotFoundError } from "../errors";
import { htmlToText } from "html-to-text";
import { ObjectId } from "mongodb";

export interface SendingServiceDeps {
  emailProvider: EmailProvider;
  messageRepository: MessageRepository;
  threadRepository: ThreadRepository;
  threadStateRepository: ThreadStateRepository;
  mailboxRepository: MailboxRepository;
  userRepository: UserRepository;
}

export interface SendMessageParams {
  mailboxId: string;
  threadId?: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  html: string;
  text?: string;
  replyTo?: string[];
  inReplyTo?: string;
  references?: string[];
  idempotencyKey?: string;
  attachments?: Array<{
    id: string; // GridFS file id
    filename: string;
    contentType: string;
    size: number;
    content: string; // base64
    contentId?: string; // for inline images
    isInline?: boolean;
  }>;
  /**
   * Record a failed attempt as an outbound message in a thread. Scheduled
   * sends set this to false because the failure is tracked on the scheduled
   * message itself and retries must not create duplicate inbox threads.
   */
  recordFailure?: boolean;
}

export interface SendResult {
  messageId: string;
  resendEmailId: string;
  threadId: string;
}

export class SendingService {
  private readonly emailProvider: EmailProvider;
  private readonly messageRepository: MessageRepository;
  private readonly threadRepository: ThreadRepository;
  private readonly threadStateRepository: ThreadStateRepository;
  private readonly mailboxRepository: MailboxRepository;
  private readonly userRepository: UserRepository;
  private readonly threading = new ThreadingService();

  constructor(deps: SendingServiceDeps) {
    this.emailProvider = deps.emailProvider;
    this.messageRepository = deps.messageRepository;
    this.threadRepository = deps.threadRepository;
    this.threadStateRepository = deps.threadStateRepository;
    this.mailboxRepository = deps.mailboxRepository;
    this.userRepository = deps.userRepository;
  }

  async sendNewMessage(
    userId: string,
    params: SendMessageParams,
  ): Promise<SendResult> {
    const user = await this.userRepository.findById(userId);
    if (!user || !user.isActive) throw new NotFoundError("User not found");

    const fromAddress = user.email;
    const from = {
      name: user.displayName,
      address: fromAddress,
    };

    let threadId = params.threadId;
    let threadSubject = params.subject;
    let references: string[] = params.references ?? [];
    let inReplyTo = params.inReplyTo;
    let newThreadDoc: Record<string, unknown> | null = null;

    if (threadId) {
      const thread = await this.threadRepository.findById(threadId);
      if (!thread) throw new NotFoundError("Thread not found");
      threadSubject = thread.subject;
      const threadRfcIds = parseMessageIds(thread.rfcMessageIds);
      references = [
        ...new Set([...threadRfcIds, ...(params.references ?? [])]),
      ];
      if (threadRfcIds[threadRfcIds.length - 1]) {
        inReplyTo = threadRfcIds[threadRfcIds.length - 1];
      }
    } else {
      const normalizedSubject = this.threading.normalizeSubject(params.subject);
      const participants = this.threading.participantsOf([
        from,
        ...params.to.map((a) => ({ address: a })),
      ]);

      threadId = new ObjectId().toString();

      const personal = await this.mailboxRepository.findPersonalByOwner(userId);
      const mailboxId = personal[0]?.id;
      if (!mailboxId) throw new NotFoundError("No personal mailbox");
      const now = new Date();
      newThreadDoc = {
        _id: new ObjectId().toString(),
        id: threadId,
        mailboxId,
        subject: params.subject,
        normalizedSubject,
        participants,
        rfcMessageIds: [],
        messageCount: 0,
        snippet: (params.text || htmlToText(params.html || "")).slice(0, 140),
        lastMessageAt: now,
        createdAt: now,
        updatedAt: now,
      };
    }

    const html = sanitizeEmailHtml(params.html ?? "");
    const text = params.text ?? htmlToText(html || "");
    const occurredAt = new Date();
    const messageId = new ObjectId().toString();

    const attachmentItems: AttachmentItem[] = (params.attachments ?? []).map(
      (a) => ({
        id: a.id,
        filename: a.filename,
        contentType: a.contentType,
        size: a.size,
        storage: "gridfs",
        fileId: a.id,
        contentId: a.contentId,
        isInline: a.isInline ?? Boolean(a.contentId),
      }),
    );

    const resendAttachments = (params.attachments ?? []).map((a) => ({
      filename: a.filename,
      content: a.content,
      contentType: a.contentType,
      contentId: a.contentId,
    }));

    const replyToAddresses = params.replyTo ?? [];

    let resendEmailId: string;
    try {
      const sent = await this.emailProvider.send({
        from: from.name ? `${from.name} <${from.address}>` : from.address,
        to: params.to,
        cc: params.cc,
        bcc: params.bcc,
        replyTo: replyToAddresses,
        subject: threadSubject,
        html,
        text,
        attachments: resendAttachments,
        headers: inReplyTo
          ? { "In-Reply-To": inReplyTo, References: references.join(" ") }
          : {},
        idempotencyKey: params.idempotencyKey,
      });

      resendEmailId = sent.id;
    } catch (err: any) {
      if (params.recordFailure !== false) {
        try {
          if (newThreadDoc) {
            await this.threadRepository.insertOne(newThreadDoc as any);
            newThreadDoc = null;
          }

          await this.messageRepository.insertOne({
            _id: new ObjectId().toString(),
            id: messageId,
            threadId,
            mailboxId: params.mailboxId,
            direction: "out",
            rfcMessageId: undefined,
            inReplyTo,
            references,
            from,
            to: params.to.map((a) => ({ address: a })),
            cc: (params.cc ?? []).map((a) => ({ address: a })),
            bcc: (params.bcc ?? []).map((a) => ({ address: a })),
            replyTo: replyToAddresses.map((a) => ({ address: a })),
            subject: threadSubject,
            html,
            text,
            attachments: attachmentItems,
            sentByUserId: userId,
            status: "failed",
            statusReason: err?.message ?? "Send failed",
            occurredAt,
            createdAt: new Date(),
            updatedAt: new Date(),
          } as any);

          const failedThread = await this.threadRepository.findById(threadId);
          if (failedThread) {
            const failedParticipants = [
              ...new Set([
                ...failedThread.participants,
                from.address.toLowerCase(),
                ...params.to.map((a) => a.toLowerCase()),
              ]),
            ];
            const failedSnippet = text.slice(0, 140);
            const previousLastMessageAt = failedThread.lastMessageAt;
            const isNewest =
              !previousLastMessageAt || occurredAt >= previousLastMessageAt;

            await this.threadRepository.updateLastMessage(threadId, {
              lastMessageAt: isNewest ? occurredAt : previousLastMessageAt,
              messageCount: (failedThread.messageCount ?? 0) + 1,
              snippet: isNewest
                ? failedSnippet
                : (failedThread.snippet ?? failedSnippet),
              participants: failedParticipants,
              rfcMessageIds: parseMessageIds(failedThread.rfcMessageIds),
            });
          }
        } catch (recordError) {
          console.error(
            "Could not record failed outbound message:",
            recordError,
          );
        }
      }

      throw new Error(err?.message ?? "Send failed");
    }

    if (newThreadDoc) {
      await this.threadRepository.insertOne(newThreadDoc as any);
    }

    await this.messageRepository.insertOne({
      _id: new ObjectId().toString(),
      id: messageId,
      threadId,
      mailboxId: params.mailboxId,
      direction: "out",
      resendEmailId,
      rfcMessageId: undefined,
      inReplyTo,
      references,
      from,
      to: params.to.map((a) => ({ address: a })),
      cc: (params.cc ?? []).map((a) => ({ address: a })),
      bcc: (params.bcc ?? []).map((a) => ({ address: a })),
      replyTo: replyToAddresses.map((a) => ({ address: a })),
      subject: threadSubject,
      html,
      text,
      attachments: attachmentItems,
      sentByUserId: userId,
      status: "sent",
      occurredAt,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as any);

    const threadDoc = await this.threadRepository.findById(threadId);
    const allParticipants = threadDoc
      ? [
          ...new Set([
            ...threadDoc.participants,
            from.address,
            ...params.to.map((a) => a.toLowerCase()),
          ]),
        ]
      : this.threading.participantsOf([
          from,
          ...params.to.map((a) => ({ address: a })),
        ]);

    const allRfcIds = threadDoc
      ? [...new Set(parseMessageIds(threadDoc.rfcMessageIds))]
      : [];

    await this.threadRepository.updateLastMessage(threadId, {
      lastMessageAt: occurredAt,
      messageCount: (threadDoc?.messageCount ?? 0) + 1,
      snippet: text.slice(0, 140),
      participants: allParticipants,
      rfcMessageIds: allRfcIds,
    });

    const mailbox = await this.mailboxRepository.findById(params.mailboxId);
    if (mailbox) {
      const memberUserIds =
        mailbox.type === "personal"
          ? ([mailbox.ownerUserId].filter((x): x is string =>
              Boolean(x),
            ) as string[])
          : mailbox.memberUserIds;

      for (const uid of memberUserIds) {
        await this.threadStateRepository.upsert(uid, threadId, {
          isRead: true,
        });
      }
    }

    return { messageId, resendEmailId, threadId };
  }

  async sendReply(
    userId: string,
    threadId: string,
    params: Omit<SendMessageParams, "threadId">,
  ): Promise<SendResult> {
    return this.sendNewMessage(userId, { threadId, ...params });
  }

  async handleDeliveryEvent(event: {
    type:
      | "sent"
      | "delivered"
      | "delivery_delayed"
      | "bounced"
      | "complained"
      | "failed"
      | "suppressed";
    resendEmailId: string;
    at: Date;
    detail?: Record<string, unknown>;
  }): Promise<void> {
    const message = await this.messageRepository.findByResendEmailId(
      event.resendEmailId,
    );

    if (!message) return; // unknown message, ignore with a log line

    let status: Message["status"] = "queued";
    if (event.type === "sent") status = "sent";
    if (event.type === "delivered") status = "delivered";
    if (event.type === "delivery_delayed") status = "delayed";
    if (event.type === "bounced") status = "bounced";
    if (event.type === "complained") status = "complained";
    if (event.type === "failed") status = "failed";
    if (event.type === "suppressed") status = "suppressed";

    await this.messageRepository.updateStatus(
      message.id,
      status,
      event.detail?.reason as string | undefined,
      { type: event.type, at: event.at, detail: event.detail },
    );
  }
}
