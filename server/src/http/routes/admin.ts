import { NotFoundError, ConflictError, ValidationError } from "../../errors";
import { type AppVariables } from "../types";
import { type Container } from "../../container";
import { zValidator } from "@hono/zod-validator";
import { ObjectId } from "mongodb";
import { Hono } from "hono";
import { z } from "zod";

const createUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(10).optional(),
  firstName: z.string().min(1),
  lastName: z.string().optional(),
  role: z.enum(["owner", "member"]).optional().default("member"),
  mustChangePassword: z.boolean().optional().default(true),
});

export function adminRoutes(
  container: Container,
): Hono<{ Variables: AppVariables }> {
  const app = new Hono<{ Variables: AppVariables }>();

  // Users
  // GET /api/admin/users
  app.get("/users", async (c) => {
    const user = c.get("user");
    container.permissionService.requireOwner(user);

    const users = await container.userRepository.listActive();
    return c.json({
      users: users.map((u) => ({
        id: u.id,
        email: u.email,
        firstName: u.firstName,
        lastName: u.lastName,
        role: u.role,
        isActive: u.isActive,
        mustChangePassword: u.mustChangePassword,
        lastLoginAt: u.lastLoginAt,
        createdAt: u.createdAt,
      })),
    });
  });

  // POST /api/admin/users
  app.post("/users", zValidator("json", createUserSchema), async (c) => {
    const user = c.get("user");
    container.permissionService.requireOwner(user);
    const props = c.req.valid("json");

    const password = props.password ?? Math.random().toString(36).slice(-12);
    const created = await container.authService.createUser({
      email: props.email,
      password,
      firstName: props.firstName,
      lastName: props.lastName,
      role: props.role,
      createdBy: user.id,
      mustChangePassword: props.mustChangePassword,
    });

    return c.json({
      id: created.id,
      email: created.email,
      firstName: created.firstName,
      lastName: created.lastName,
      role: created.role,
      password, // shown once
    });
  });

  // POST /api/admin/users/:id/reset-password
  app.post("/users/:id/reset-password", async (c) => {
    const user = c.get("user");
    container.permissionService.requireOwner(user);

    const { id } = c.req.param();
    const { password } = await container.authService.resetPassword(id);
    return c.json({ password }); // shown once
  });

  // POST /api/admin/users/:id/deactivate or reactivate
  app.post("/users/:id/:action", async (c) => {
    const user = c.get("user");
    container.permissionService.requireOwner(user);

    const { id, action } = c.req.param();
    if (action !== "deactivate" && action !== "reactivate") {
      throw new NotFoundError("Unknown action");
    }

    await container.authService.setActive(id, action === "reactivate");
    return c.json({ ok: true });
  });

  // Groups
  async function validateGroupMemberIds(ids: string[]): Promise<string[]> {
    const unique = [...new Set(ids)];
    for (const id of unique) {
      const member = await container.userRepository.findById(id);
      if (!member || !member.isActive) {
        throw new ValidationError("One or more group members were not found");
      }
    }
    return unique;
  }

  function serializeGroup(g: {
    id: string;
    address: string;
    displayName?: string;
    memberUserIds: string[];
    ownerUserId?: string;
  }) {
    return {
      id: g.id,
      address: g.address,
      displayName: g.displayName ?? "",
      memberCount: g.memberUserIds.length,
      memberUserIds: g.memberUserIds,
      ownerUserId: g.ownerUserId ?? null,
    };
  }

  // GET /api/admin/groups
  app.get("/groups", async (c) => {
    const user = c.get("user");
    container.permissionService.requireOwner(user);
    const groups = await container.mailboxRepository.find({
      type: "group",
      isActive: true,
    });

    return c.json({
      groups: groups.map(serializeGroup),
    });
  });

  // POST /api/admin/groups
  app.post(
    "/groups",
    zValidator(
      "json",
      z.object({
        address: z.string().trim().min(1),
        displayName: z.string().optional(),
        memberUserIds: z.array(z.string()).optional().default([]),
        ownerUserId: z.string().nullable().optional(),
      }),
    ),
    async (c) => {
      const user = c.get("user");
      container.permissionService.requireOwner(user);
      const props = c.req.valid("json");
      const rawAddress = props.address.trim().toLowerCase();
      const localpart = rawAddress.includes("@")
        ? rawAddress.slice(0, rawAddress.indexOf("@"))
        : rawAddress;
      if (!/^[a-z0-9][a-z0-9._-]*$/.test(localpart)) {
        throw new ValidationError("Enter a valid group address local part");
      }
      const address = `${localpart}@${container.config.sendingDomain}`;

      const exists = await container.mailboxRepository.findByAddress(address);
      if (exists) throw new ConflictError("Group address already exists");

      let ownerUserId = props.ownerUserId ?? undefined;
      if (ownerUserId) {
        const owner = await container.userRepository.findById(ownerUserId);
        if (!owner || !owner.isActive) {
          throw new ValidationError("Group admin was not found");
        }
      }
      const memberUserIds = await validateGroupMemberIds(props.memberUserIds);
      if (ownerUserId && !memberUserIds.includes(ownerUserId)) {
        memberUserIds.push(ownerUserId);
      }

      const groupId = new ObjectId().toString();
      const displayName = props.displayName?.trim() || undefined;
      await container.mailboxRepository.insertOne({
        _id: groupId,
        id: groupId,
        address,
        type: "group",
        displayName,
        ownerUserId,
        memberUserIds,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      } as any);

      await container.auditLogRepository.create({
        actorUserId: user.id,
        action: "group.create",
        targetType: "group",
        targetId: groupId,
        meta: { address, ownerUserId: ownerUserId ?? null },
      });

      return c.json(
        serializeGroup({
          id: groupId,
          address,
          displayName,
          memberUserIds,
          ownerUserId,
        }),
      );
    },
  );

  // PATCH /api/admin/groups/:id
  app.patch(
    "/groups/:id",
    zValidator(
      "json",
      z.object({
        displayName: z.string().nullable().optional(),
        memberUserIds: z.array(z.string()).optional(),
        ownerUserId: z.string().nullable().optional(),
      }),
    ),
    async (c) => {
      const user = c.get("user");
      container.permissionService.requireOwner(user);
      const { id } = c.req.param();
      const group = await container.mailboxRepository.findById(id);
      if (!group || group.type !== "group" || !group.isActive) {
        throw new NotFoundError("Group not found");
      }
      const props = c.req.valid("json");

      const set: Record<string, unknown> = { updatedAt: new Date() };
      const unset: Record<string, unknown> = {};

      if (props.displayName !== undefined) {
        const nextName = props.displayName?.trim();
        if (nextName) set.displayName = nextName;
        else unset.displayName = "";
      }

      let nextMembers = group.memberUserIds;
      if (props.memberUserIds !== undefined) {
        nextMembers = await validateGroupMemberIds(props.memberUserIds);
      }

      let nextOwner = group.ownerUserId ?? null;
      if (props.ownerUserId !== undefined) {
        if (props.ownerUserId) {
          const owner = await container.userRepository.findById(
            props.ownerUserId,
          );
          if (!owner || !owner.isActive) {
            throw new ValidationError("Group admin was not found");
          }
          nextOwner = props.ownerUserId;
        } else {
          nextOwner = null;
        }
      }

      if (nextOwner && !nextMembers.includes(nextOwner)) {
        nextMembers = [...nextMembers, nextOwner];
      }
      if (
        props.memberUserIds !== undefined ||
        nextMembers.length !== group.memberUserIds.length ||
        nextMembers.some((m, i) => m !== group.memberUserIds[i])
      ) {
        set.memberUserIds = nextMembers;
      }
      if (props.ownerUserId !== undefined) {
        if (nextOwner) set.ownerUserId = nextOwner;
        else unset.ownerUserId = "";
      } else if (nextOwner && group.ownerUserId !== nextOwner) {
        set.ownerUserId = nextOwner;
      }

      const update: Record<string, unknown> = { $set: set };
      if (Object.keys(unset).length > 0) update.$unset = unset;
      await container.mailboxRepository.updateOne({ _id: id }, update);

      await container.auditLogRepository.create({
        actorUserId: user.id,
        action: "group.update",
        targetType: "group",
        targetId: id,
        meta: {
          displayName: set.displayName ?? null,
          ownerUserId: nextOwner,
          memberCount: nextMembers.length,
        },
      });

      const updated = await container.mailboxRepository.findById(id);
      if (!updated) throw new NotFoundError("Group not found");
      return c.json(serializeGroup(updated));
    },
  );

  // DELETE /api/admin/groups/:id
  app.delete("/groups/:id", async (c) => {
    const user = c.get("user");
    container.permissionService.requireOwner(user);
    const { id } = c.req.param();
    const group = await container.mailboxRepository.findById(id);
    if (!group || group.type !== "group" || !group.isActive) {
      throw new NotFoundError("Group not found");
    }

    const threads = await container.threadRepository.findByMailbox(id);
    const scheduled =
      await container.scheduledMessageRepository.findByMailbox(id);
    for (const item of scheduled) {
      await container.backgroundJobs
        .cancelScheduledMessage(item.id, item.agendaJobId)
        .catch(() => {});
    }

    await container.threadStateRepository.deleteByThreadIds(
      threads.map((thread) => thread.id),
    );
    await container.messageRepository.deleteByMailbox(id);
    await container.threadRepository.deleteByMailbox(id);
    await container.draftRepository.deleteByMailbox(id);
    await container.scheduledMessageRepository.deleteByMailbox(id);
    await container.mailboxStateRepository.deleteByMailbox(id);
    await container.mailboxRepository.deleteById(id);

    await container.auditLogRepository.create({
      actorUserId: user.id,
      action: "group.delete",
      targetType: "group",
      targetId: id,
      meta: {
        address: group.address,
        threadCount: threads.length,
      },
    });

    return c.json({ ok: true });
  });

  // Bounced
  // GET /api/admin/bounced
  app.get("/bounced", async (c) => {
    const user = c.get("user");
    container.permissionService.requireOwner(user);
    const bounced = await container.messageRepository.findBounced({
      limit: 100,
    });

    return c.json({
      bounced: bounced.map((m) => ({
        id: m.id,
        recipient: m.to[0]?.address,
        subject: m.subject,
        status: m.status,
        statusReason: m.statusReason,
        sentByUserId: m.sentByUserId,
        threadId: m.threadId,
        occurredAt: m.occurredAt,
      })),
    });
  });

  // Sent log
  // GET /api/admin/sent
  app.get("/sent", async (c) => {
    const user = c.get("user");
    container.permissionService.requireOwner(user);
    const sent = await container.messageRepository.findOutboundByUser("", {
      limit: 100,
    });

    return c.json({
      sent: sent.map((m) => ({
        id: m.id,
        recipient: m.to[0]?.address,
        subject: m.subject,
        status: m.status,
        sentByUserId: m.sentByUserId,
        occurredAt: m.occurredAt,
      })),
    });
  });

  // Unrouted
  // GET /api/admin/unrouted
  app.get("/unrouted", async (c) => {
    const user = c.get("user");
    container.permissionService.requireOwner(user);
    const unrouted = await container.unroutedEmailRepository.listRecent(50);
    return c.json({ unrouted });
  });

  // Audit log
  // GET /api/admin/audit
  app.get("/audit", async (c) => {
    const user = c.get("user");
    container.permissionService.requireOwner(user);
    const logs = await container.auditLogRepository.list({ limit: 100 });
    return c.json({ audit: logs });
  });

  // Settings / Sync
  // GET /api/admin/settings
  app.get("/settings", async (c) => {
    const user = c.get("user");
    container.permissionService.requireOwner(user);
    return c.json({
      webhookUrl: `${container.config.appUrl}/api/webhooks/resend`,
      sendingDomain: container.config.sendingDomain,
      ownerAddress: container.config.ownerAddress,
    });
  });

  // POST /api/admin/sync - Sync from Resend (import missing received emails).
  app.post("/sync", async (c) => {
    const user = c.get("user");
    container.permissionService.requireOwner(user);
    const emails = await container.emailProvider.listReceivedEmails(100);

    let imported = 0;
    for (const e of emails) {
      try {
        const already = await container.messageRepository.findByResendEmailId(
          e.id,
        );

        if (!already) {
          await container.receivingService.processReceivedEmail(e.id, {
            notify: false,
          });

          imported++;
        }
      } catch {
        // continue importing others
      }
    }

    return c.json({
      ok: true,
      imported,
      total: emails.length,
    });
  });

  return app;
}
