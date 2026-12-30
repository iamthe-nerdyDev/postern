import {
  emptyCategoryUnread,
  summarizeMailboxUnread,
} from "../../services/unreadCounts";
import { ForbiddenError, NotFoundError, ValidationError } from "../../errors";
import { type AppVariables } from "../types";
import { type Container } from "../../container";
import { Hono } from "hono";
import { z } from "zod";

export function mailboxRoutes(
  container: Container,
): Hono<{ Variables: AppVariables }> {
  const app = new Hono<{ Variables: AppVariables }>();

  // GET /api/mailboxes
  app.get("/", async (c) => {
    const user = c.get("user");
    const mailboxes = await container.mailboxRepository.findAccessibleByUser(
      user.id,
      user.role,
    );

    const states = await container.mailboxStateRepository.findByUser(user.id);
    const mutedIds = new Set(
      states.filter((s) => s.isMuted).map((s) => s.mailboxId),
    );
    const [threads, threadStates] = await Promise.all([
      container.threadRepository.findByMailboxIds(mailboxes.map((m) => m.id)),
      container.threadStateRepository.findByUser(user.id),
    ]);
    const unreadByMailbox = summarizeMailboxUnread(
      mailboxes.map((m) => m.id),
      threads,
      threadStates,
    );

    const result = await Promise.all(
      mailboxes.map(async (m) => {
        const personal = m.type === "personal";
        const unread = unreadByMailbox.get(m.id);
        return {
          id: m.id,
          address: m.address,
          type: m.type,
          displayName: m.displayName ?? (personal ? user.firstName : m.address),
          isActive: m.isActive,
          isMuted: mutedIds.has(m.id),
          unreadCount: unread?.unreadCount ?? 0,
          categoryUnreadCounts:
            unread?.categoryUnreadCounts ?? emptyCategoryUnread(),
        };
      }),
    );

    return c.json({ mailboxes: result });
  });

  // POST /api/mailboxes/:id/sync
  app.post("/:id/sync", async (c) => {
    const user = c.get("user");
    const mailbox = await container.mailboxRepository.findById(
      c.req.param("id"),
    );
    if (!mailbox || !mailbox.isActive) {
      throw new NotFoundError("Mailbox not found");
    }

    if (!container.permissionService.canViewMailbox(user, mailbox)) {
      throw new ForbiddenError("Cannot access this mailbox");
    }

    const body = await c.req.json().catch(() => null);
    const parsed = z
      .object({ maxImported: z.number().int().min(1).max(500).optional() })
      .safeParse(body ?? {});

    if (!parsed.success)
      throw new ValidationError("maxImported must be an integer from 1 to 500");

    const result = await container.receivingService.syncMailboxHistory(
      mailbox.id,
      { maxImported: parsed.data.maxImported ?? 100 },
    );

    await container.auditLogRepository.create({
      actorUserId: user.id,
      action: "mailbox.sync",
      targetType: "mailbox",
      targetId: mailbox.id,
      meta: result,
    });

    return c.json({
      ok: true,
      mailboxId: mailbox.id,
      address: mailbox.address,
      ...result,
    });
  });

  // PATCH /api/mailboxes/:id/mute
  app.patch("/:id/mute", async (c) => {
    const user = c.get("user");
    const body = await c.req.json().catch(() => null);
    const parsed = z.object({ isMuted: z.boolean() }).safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("isMuted must be a boolean");
    }

    const mailboxes = await container.mailboxRepository.findAccessibleByUser(
      user.id,
      user.role,
    );
    const mailbox = mailboxes.find((m) => m.id === c.req.param("id"));
    if (!mailbox) throw new NotFoundError("Mailbox not found");

    await container.mailboxStateRepository.setMuted(
      user.id,
      mailbox.id,
      parsed.data.isMuted,
    );

    return c.json({ mailboxId: mailbox.id, isMuted: parsed.data.isMuted });
  });

  return app;
}
