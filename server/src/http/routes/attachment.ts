import {
  contentDisposition,
  sanitizeFilename,
} from "../../services/attachments";
import { ForbiddenError, NotFoundError } from "../../errors";
import { type AppVariables } from "../types";
import { type Container } from "../../container";
import { Hono } from "hono";

export function attachmentRoutes(
  container: Container,
): Hono<{ Variables: AppVariables }> {
  const app = new Hono<{ Variables: AppVariables }>();

  // GET /api/attachments/:messageId/:attachmentId
  app.get("/:messageId/:attachmentId", async (c) => {
    const user = c.get("user");
    const { messageId, attachmentId } = c.req.param();

    const message = await container.messageRepository.findById(messageId);
    if (!message) throw new NotFoundError("Message not found");

    const thread = await container.threadRepository.findById(message.threadId);
    if (!thread) throw new NotFoundError("Thread not found");

    const mailbox = await container.mailboxRepository.findById(
      thread.mailboxId,
    );
    if (!mailbox) throw new NotFoundError("Mailbox not found");
    if (!container.permissionService.canViewMailbox(user, mailbox)) {
      throw new ForbiddenError("Cannot view this mailbox");
    }

    const attachment = (message.attachments ?? []).find(
      (a) => a.id === attachmentId,
    );
    if (!attachment) throw new NotFoundError("Attachment not found");

    const inline = Boolean(attachment.isInline || attachment.contentId);

    if (attachment.fileId) {
      const file = await container.fileStorage.findById(attachment.fileId);
      if (!file) throw new NotFoundError("Attachment file not found");

      const stream = container.fileStorage.downloadStream(file.id);
      if (!stream) throw new NotFoundError("Attachment file not found");

      c.header("Content-Type", attachment.contentType || file.contentType);
      c.header("Content-Length", String(file.size));
      c.header(
        "Content-Disposition",
        contentDisposition(attachment.filename || file.filename, inline),
      );
      c.header("X-Content-Type-Options", "nosniff");
      c.header("Cache-Control", "private, max-age=3600");
      return c.body(stream as any);
    }

    if (!attachment.resendAttachmentId || !message.resendEmailId) {
      throw new NotFoundError("Attachment file not found");
    }

    const fetched = await container.emailProvider.getReceivedAttachment(
      message.resendEmailId,
      attachment.resendAttachmentId,
    );

    const filename = sanitizeFilename(attachment.filename || fetched.filename);
    c.header(
      "Content-Type",
      attachment.contentType ||
        fetched.contentType ||
        "application/octet-stream",
    );
    c.header("Content-Length", String(fetched.content.byteLength));
    c.header("Content-Disposition", contentDisposition(filename, inline));
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Cache-Control", "private, max-age=3600");
    return c.body(new Uint8Array(fetched.content) as any);
  });

  return app;
}
