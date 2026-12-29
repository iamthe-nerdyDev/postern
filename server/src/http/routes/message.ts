import {
  loadAttachmentContents,
  prepareOutboundHtml,
  resolveAttachmentRefs,
  type ResolvedAttachment,
} from "../../services/attachments";
import { NotFoundError, ForbiddenError, ValidationError } from "../../errors";
import { type AppVariables } from "../types";
import { type Container } from "../../container";
import { zValidator } from "@hono/zod-validator";
import { ObjectId } from "mongodb";
import { Hono } from "hono";
import { z } from "zod";

const attachmentRefSchema = z.object({
  id: z.string().min(1),
  contentId: z.string().optional(),
  isInline: z.boolean().optional(),
});

const sendSchema = z.object({
  mailboxId: z.string().optional(),
  threadId: z.string().optional(),
  to: z.array(z.string().email()).min(1, "At least one recipient"),
  cc: z.array(z.string().email()).optional().default([]),
  bcc: z.array(z.string().email()).optional().default([]),
  subject: z.string().min(1),
  html: z.string().optional().default(""),
  text: z.string().optional(),
  replyTo: z.array(z.string().email()).optional().default([]),
  scheduledAt: z.string().optional(),
  attachments: z.array(attachmentRefSchema).optional().default([]),
});

function parseScheduledAt(value?: string): Date | null {
  if (!value) {
    return null;
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new ValidationError("Invalid scheduled time");
  }

  if (date.getTime() <= Date.now()) {
    throw new ValidationError("Scheduled time must be in the future");
  }

  return date;
}

function toSendingAttachments(items: ResolvedAttachment[]) {
  return items.map((a) => ({
    id: a.fileId || a.id,
    filename: a.filename,
    contentType: a.contentType,
    size: a.size,
    content: a.content ?? "",
    contentId: a.contentId,
    isInline: a.isInline,
  }));
}

export function messageRoutes(
  container: Container,
): Hono<{ Variables: AppVariables }> {
  const app = new Hono<{ Variables: AppVariables }>();

  // POST /api/messages
  app.post("/", zValidator("json", sendSchema), async (c) => {
    const user = c.get("user");
    const params = c.req.valid("json");
    const scheduledAt = parseScheduledAt(params.scheduledAt);

    const personal = await container.mailboxRepository.findPersonalByOwner(
      user.id,
    );
    const mailboxId = params.mailboxId || personal[0]?.id;
    if (!mailboxId) throw new NotFoundError("No personal mailbox");

    const resolved = await resolveAttachmentRefs(
      container.fileStorage,
      user.id,
      params.attachments,
    );

    if (scheduledAt) {
      const id = new ObjectId().toString();
      const now = new Date();
      await container.scheduledMessageRepository.insertOne({
        _id: id,
        id,
        userId: user.id,
        mailboxId,
        threadId: params.threadId,
        to: params.to,
        cc: params.cc,
        bcc: params.bcc,
        subject: params.subject,
        html: params.html,
        text: params.text,
        replyTo: params.replyTo,
        attachments: resolved,
        scheduledAt,
        status: "scheduled",
        createdAt: now,
        updatedAt: now,
      } as any);

      try {
        await container.backgroundJobs.scheduleMessage(id, scheduledAt);
      } catch (err) {
        await container.scheduledMessageRepository
          .deleteById(id)
          .catch(() => {});
        throw err;
      }

      return c.json({
        ok: true,
        scheduled: true,
        scheduledId: id,
        scheduledAt: scheduledAt.toISOString(),
        threadId: params.threadId ?? null,
      });
    }

    const loaded = resolved.length
      ? await loadAttachmentContents(container.fileStorage, user.id, resolved)
      : [];
    const result = await container.sendingService.sendNewMessage(user.id, {
      mailboxId,
      threadId: params.threadId,
      to: params.to,
      cc: params.cc,
      bcc: params.bcc,
      subject: params.subject,
      html: prepareOutboundHtml(params.html, loaded),
      text: params.text,
      replyTo: params.replyTo,
      attachments: toSendingAttachments(loaded),
    });

    return c.json({
      ok: true,
      messageId: result.messageId,
      resendEmailId: result.resendEmailId,
      threadId: result.threadId,
    });
  });

  // POST /api/messages/threads/:threadId/reply
  app.post(
    "/threads/:threadId/reply",
    zValidator("json", sendSchema),
    async (c) => {
      const user = c.get("user");
      const { threadId } = c.req.param();
      const params = c.req.valid("json");
      const scheduledAt = parseScheduledAt(params.scheduledAt);

      const thread = await container.threadRepository.findById(threadId);
      if (!thread) throw new NotFoundError("Thread not found");

      const mailbox = await container.mailboxRepository.findById(
        thread.mailboxId,
      );
      if (!mailbox) throw new NotFoundError("Mailbox not found");
      if (!container.permissionService.canViewMailbox(user, mailbox)) {
        throw new ForbiddenError("Cannot view this mailbox");
      }

      if (!container.permissionService.canSendFrom(user, user.email)) {
        throw new ForbiddenError("Cannot send from this address");
      }

      const resolved = await resolveAttachmentRefs(
        container.fileStorage,
        user.id,
        params.attachments,
      );

      if (scheduledAt) {
        const id = new ObjectId().toString();
        const now = new Date();
        await container.scheduledMessageRepository.insertOne({
          _id: id,
          id,
          userId: user.id,
          mailboxId: thread.mailboxId,
          threadId,
          to: params.to,
          cc: params.cc,
          bcc: params.bcc,
          subject: thread.subject || params.subject,
          html: params.html,
          text: params.text,
          replyTo: params.replyTo,
          attachments: resolved,
          scheduledAt,
          status: "scheduled",
          createdAt: now,
          updatedAt: now,
        } as any);

        try {
          await container.backgroundJobs.scheduleMessage(id, scheduledAt);
        } catch (err) {
          await container.scheduledMessageRepository
            .deleteById(id)
            .catch(() => {});
          throw err;
        }

        return c.json({
          ok: true,
          scheduled: true,
          scheduledId: id,
          scheduledAt: scheduledAt.toISOString(),
          threadId,
        });
      }

      const loaded = resolved.length
        ? await loadAttachmentContents(container.fileStorage, user.id, resolved)
        : [];
      const result = await container.sendingService.sendReply(
        user.id,
        threadId,
        {
          mailboxId: thread.mailboxId,
          to: params.to,
          cc: params.cc,
          bcc: params.bcc,
          subject: params.subject,
          html: prepareOutboundHtml(params.html, loaded),
          text: params.text,
          replyTo: params.replyTo,
          attachments: toSendingAttachments(loaded),
        },
      );

      return c.json({
        ok: true,
        messageId: result.messageId,
        resendEmailId: result.resendEmailId,
        threadId: result.threadId,
      });
    },
  );

  return app;
}
