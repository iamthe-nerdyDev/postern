import { ConflictError, NotFoundError } from "../../errors";
import { type ScheduledMessageDocument } from "../../repositories/scheduledMessage";
import { type AppVariables } from "../types";
import { type Container } from "../../container";
import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";

const bulkRemoveSchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(500),
});

function previewOf(doc: { text?: string; html?: string }): string {
  if (doc.text?.trim()) return doc.text.trim().slice(0, 160);
  return (doc.html ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
}

function serializeListItem(s: ScheduledMessageDocument) {
  return {
    id: s.id,
    mailboxId: s.mailboxId,
    threadId: s.threadId,
    to: s.to,
    cc: s.cc,
    bcc: s.bcc,
    subject: s.subject,
    preview: previewOf(s),
    attachmentCount: s.attachments?.length ?? 0,
    attachments: (s.attachments ?? []).map((a) => ({
      filename: a.filename,
      size: a.size,
    })),
    scheduledAt: s.scheduledAt,
    status: s.status,
    error: s.error,
    sentAt: s.sentAt,
    createdAt: s.createdAt,
  };
}

function serializeDetail(s: ScheduledMessageDocument, from?: string) {
  return {
    ...serializeListItem(s),
    from,
    html: s.html,
    text: s.text ?? "",
    replyTo: s.replyTo ?? [],
    messageId: s.messageId,
    updatedAt: s.updatedAt,
    attachments: (s.attachments ?? []).map((a) => ({
      id: a.fileId || a.id,
      filename: a.filename,
      contentType: a.contentType,
      size: a.size,
      contentId: a.contentId,
      isInline: a.isInline ?? Boolean(a.contentId),
    })),
  };
}

export function scheduledRoutes(
  container: Container,
): Hono<{ Variables: AppVariables }> {
  const app = new Hono<{ Variables: AppVariables }>();

  app.get("/", async (c) => {
    const user = c.get("user");
    const items = await container.scheduledMessageRepository.findByUser(
      user.id,
    );
    return c.json({
      scheduled: items.map(serializeListItem),
    });
  });

  // POST /api/scheduled/bulk-remove
  app.post("/bulk-remove", zValidator("json", bulkRemoveSchema), async (c) => {
    const user = c.get("user");
    const { ids: rawIds } = c.req.valid("json");
    const ids = [...new Set(rawIds)];

    for (const id of ids) {
      const item = await container.scheduledMessageRepository.findById(id);
      if (!item || item.userId !== user.id) {
        throw new NotFoundError("Scheduled message not found");
      }
    }

    let removed = 0;
    for (const id of ids) {
      const item = await container.scheduledMessageRepository.findById(id);
      if (!item) continue;

      if (item.status === "failed") {
        const ok = await container.scheduledMessageRepository.deleteFailed(
          id,
          user.id,
        );
        if (!ok) continue;
        removed += 1;
      } else if (item.status === "scheduled") {
        const ok = await container.scheduledMessageRepository.cancel(
          id,
          user.id,
        );
        if (!ok) continue;
        removed += 1;
      } else {
        continue;
      }

      try {
        await container.backgroundJobs.cancelScheduledMessage(
          id,
          item.agendaJobId,
        );
      } catch (err) {
        console.error(`Could not remove Agenda job for ${id}:`, err);
      }
    }

    return c.json({ removed });
  });

  app.get("/:id", async (c) => {
    const user = c.get("user");
    const { id } = c.req.param();
    const item = await container.scheduledMessageRepository.findById(id);
    if (!item || item.userId !== user.id) {
      throw new NotFoundError("Scheduled message not found");
    }

    const mailbox = await container.mailboxRepository.findById(item.mailboxId);
    return c.json(serializeDetail(item, mailbox?.address));
  });

  app.post("/:id/retry", async (c) => {
    const user = c.get("user");
    const { id } = c.req.param();
    const item = await container.scheduledMessageRepository.findById(id);
    if (!item || item.userId !== user.id) {
      throw new NotFoundError("Scheduled message not found");
    }
    if (item.status !== "failed") {
      throw new ConflictError("Only failed scheduled messages can be retried");
    }

    const updated = await container.scheduledMessageRepository.retry(
      id,
      user.id,
    );
    if (!updated) {
      throw new ConflictError("Message is no longer failed");
    }

    await container.backgroundJobs.scheduleMessage(id, new Date());
    return c.json({ ok: true });
  });

  app.delete("/:id", async (c) => {
    const user = c.get("user");
    const { id } = c.req.param();
    const item = await container.scheduledMessageRepository.findById(id);
    if (!item || item.userId !== user.id)
      throw new NotFoundError("Scheduled message not found");

    if (item.status === "failed") {
      const removed = await container.scheduledMessageRepository.deleteFailed(
        id,
        user.id,
      );
      if (!removed) {
        throw new ConflictError("Message is no longer failed");
      }

      try {
        await container.backgroundJobs.cancelScheduledMessage(
          id,
          item.agendaJobId,
        );
      } catch (err) {
        console.error(`Could not remove Agenda job for ${id}:`, err);
      }

      return c.json({ ok: true });
    }

    if (item.status !== "scheduled") {
      throw new ConflictError(
        "Only scheduled or failed messages can be removed",
      );
    }

    const ok = await container.scheduledMessageRepository.cancel(id, user.id);
    if (!ok) throw new ConflictError("Message is already being sent");

    try {
      await container.backgroundJobs.cancelScheduledMessage(
        id,
        item.agendaJobId,
      );
    } catch (err) {
      console.error(`Could not remove Agenda job for ${id}:`, err);
    }

    return c.json({ ok: true });
  });

  return app;
}
