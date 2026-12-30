import { NotFoundError, ForbiddenError, ValidationError } from "../../errors";
import { type MailCategory } from "../../domain/entities";
import { type AppVariables } from "../types";
import { type Container } from "../../container";
import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";

const stateSchema = z.object({
  isRead: z.boolean().optional(),
  isArchived: z.boolean().optional(),
  isStarred: z.boolean().optional(),
  isMuted: z.boolean().optional(),
  isTrashed: z.boolean().optional(),
  labelIds: z.array(z.string()).optional(),
});

const categorySchema = z.object({
  category: z.union([
    z.enum(["primary", "important", "social", "promotions", "spam"]),
    z.null(),
  ]),
});

const bulkStateSchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(500),
  patch: stateSchema,
});

const bulkDeleteSchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(500),
});

async function assertThreadAccess(
  container: Container,
  user: AppVariables["user"],
  threadId: string,
) {
  const thread = await container.threadRepository.findById(threadId);
  if (!thread) throw new NotFoundError("Thread not found");

  const mailbox = await container.mailboxRepository.findById(thread.mailboxId);
  if (!mailbox) throw new NotFoundError("Mailbox not found");
  if (!container.permissionService.canViewMailbox(user, mailbox)) {
    throw new ForbiddenError("Cannot view this mailbox");
  }

  return thread;
}

async function validateStatePatch(
  container: Container,
  user: AppVariables["user"],
  patch: z.infer<typeof stateSchema>,
) {
  if (!patch.labelIds) return;
  const unique = [...new Set<string>(patch.labelIds)];
  const owned = await container.labelRepository.findByIdsForUser(
    unique,
    user.id,
  );
  if (owned.length !== unique.length) {
    throw new ValidationError("One or more labels were not found");
  }
  patch.labelIds = unique;
}

async function deleteThreadPermanently(container: Container, threadId: string) {
  const pending =
    await container.scheduledMessageRepository.findPendingForThread(threadId);
  for (const item of pending) {
    const cancelled = await container.scheduledMessageRepository.cancel(
      item.id,
      item.userId,
    );

    if (cancelled) {
      await container.backgroundJobs
        .cancelScheduledMessage(item.id, item.agendaJobId)
        .catch(() => {});
    }
  }

  await container.messageRepository.deleteByThread(threadId);
  await container.threadStateRepository.deleteByThread(threadId);
  await container.threadRepository.deleteById(threadId);
}

export function threadRoutes(
  container: Container,
): Hono<{ Variables: AppVariables }> {
  const app = new Hono<{ Variables: AppVariables }>();

  // GET /api/threads?mailboxId=
  app.get(
    "/",
    zValidator(
      "query",
      z.object({
        mailboxId: z.string().optional(),
      }),
    ),
    async (c) => {
      const user = c.get("user");
      const { mailboxId } = c.req.valid("query");

      if (mailboxId) {
        const mailbox = await container.mailboxRepository.findById(mailboxId);
        if (!mailbox) throw new NotFoundError("Mailbox not found");
        if (!container.permissionService.canViewMailbox(user, mailbox)) {
          throw new ForbiddenError("Cannot view this mailbox");
        }
      }

      const threads = await container.threadRepository.findByMailbox(
        mailboxId || "",
      );
      const messageCounts = await container.messageRepository.countByThreadIds(
        threads.map((t) => t.id),
      );
      const lastDirections =
        await container.messageRepository.latestDirectionByThreadIds(
          threads.map((t) => t.id),
        );

      const enriched = await Promise.all(
        threads.map(async (t) => {
          const state =
            await container.threadStateRepository.findByUserAndThread(
              user.id,
              t.id,
            );

          return {
            id: t.id,
            mailboxId: t.mailboxId,
            subject: t.subject,
            snippet: t.snippet,
            messageCount: messageCounts.get(t.id) ?? 0,
            lastDirection: lastDirections.get(t.id) ?? "in",
            lastMessageAt: t.lastMessageAt,
            participants: t.participants,
            category: t.category ?? "primary",
            categorySource: t.categorySource ?? null,
            isRead: state?.isRead ?? false,
            isArchived: state?.isArchived ?? false,
            isStarred: state?.isStarred ?? false,
            isMuted: state?.isMuted ?? false,
            isTrashed: state?.isTrashed ?? false,
            trashedAt: state?.trashedAt ?? null,
            labelIds: state?.labelIds ?? [],
          };
        }),
      );

      return c.json({ threads: enriched });
    },
  );

  // GET /api/threads/:id
  app.get("/:id", async (c) => {
    const user = c.get("user");
    const { id } = c.req.param();
    const thread = await assertThreadAccess(container, user, id);
    const state = await container.threadStateRepository.findByUserAndThread(
      user.id,
      id,
    );
    const messageCount = await container.messageRepository.countByThread(
      thread.id,
    );

    return c.json({
      id: thread.id,
      mailboxId: thread.mailboxId,
      subject: thread.subject,
      participants: thread.participants,
      messageCount,
      snippet: thread.snippet,
      lastMessageAt: thread.lastMessageAt,
      category: thread.category ?? "primary",
      categorySource: thread.categorySource ?? null,
      isRead: state?.isRead ?? false,
      isArchived: state?.isArchived ?? false,
      isStarred: state?.isStarred ?? false,
      isMuted: state?.isMuted ?? false,
      isTrashed: state?.isTrashed ?? false,
      trashedAt: state?.trashedAt ?? null,
      labelIds: state?.labelIds ?? [],
    });
  });

  // POST /api/threads/bulk/state
  app.post("/bulk/state", zValidator("json", bulkStateSchema), async (c) => {
    const user = c.get("user");
    const { ids: rawIds, patch } = c.req.valid("json");
    const ids = [...new Set(rawIds)];

    for (const id of ids) {
      await assertThreadAccess(container, user, id);
    }
    await validateStatePatch(container, user, patch);

    await Promise.all(
      ids.map((id) =>
        container.threadStateRepository.updateState(user.id, id, patch),
      ),
    );

    return c.json({ updated: ids.length });
  });

  // POST /api/threads/bulk/delete
  app.post("/bulk/delete", zValidator("json", bulkDeleteSchema), async (c) => {
    const user = c.get("user");
    const { ids: rawIds } = c.req.valid("json");
    const ids = [...new Set(rawIds)];

    for (const id of ids) {
      await assertThreadAccess(container, user, id);
    }
    for (const id of ids) {
      await deleteThreadPermanently(container, id);
    }

    return c.json({ deleted: ids.length });
  });

  // PATCH /api/threads/:id/state
  app.patch("/:id/state", zValidator("json", stateSchema), async (c) => {
    const user = c.get("user");
    const { id } = c.req.param();
    await assertThreadAccess(container, user, id);
    const patch = c.req.valid("json");

    await validateStatePatch(container, user, patch);
    await container.threadStateRepository.updateState(user.id, id, patch);
    const state = await container.threadStateRepository.findByUserAndThread(
      user.id,
      id,
    );

    return c.json({
      isRead: state?.isRead ?? false,
      isArchived: state?.isArchived ?? false,
      isStarred: state?.isStarred ?? false,
      isMuted: state?.isMuted ?? false,
      isTrashed: state?.isTrashed ?? false,
      trashedAt: state?.trashedAt ?? null,
      labelIds: state?.labelIds ?? [],
    });
  });

  // PATCH /api/threads/:id/category
  app.patch("/:id/category", zValidator("json", categorySchema), async (c) => {
    const user = c.get("user");
    const { id } = c.req.param();

    await assertThreadAccess(container, user, id);

    const { category } = c.req.valid("json");
    if (category === null) {
      await container.threadRepository.setCategory(id, null);
      return c.json({ category: "primary", categorySource: null });
    }

    await container.threadRepository.setCategory(
      id,
      category as MailCategory,
      "manual",
    );

    return c.json({ category, categorySource: "manual" });
  });

  // DELETE /api/threads/:id
  app.delete("/:id", async (c) => {
    const user = c.get("user");
    const { id } = c.req.param();
    await assertThreadAccess(container, user, id);
    await deleteThreadPermanently(container, id);
    return c.json({ ok: true });
  });

  // GET /api/threads/:id/messages
  app.get("/:id/messages", async (c) => {
    const user = c.get("user");
    const { id } = c.req.param();
    await assertThreadAccess(container, user, id);
    const messages = await container.messageRepository.findByThread(id);

    await container.threadStateRepository.markRead(user.id, id);

    return c.json({
      messages: messages.map((m) => ({
        id: m.id,
        direction: m.direction,
        from: m.from,
        to: m.to,
        cc: m.cc,
        bcc: m.bcc,
        replyTo: m.replyTo,
        subject: m.subject,
        html: m.html,
        text: m.text,
        attachments: m.attachments,
        status: m.status,
        statusReason: m.statusReason,
        sentByUserId: m.sentByUserId,
        recipientRole: m.recipientRole,
        occurredAt: m.occurredAt,
        createdAt: m.createdAt,
      })),
    });
  });

  return app;
}
