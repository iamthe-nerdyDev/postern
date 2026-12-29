import {
  emptyCategoryUnread,
  summarizeMailboxUnread,
} from "../../services/unreadCounts";
import { NotFoundError, ValidationError } from "../../errors";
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
