import { ForbiddenError, NotFoundError } from "../../errors";
import { type AppVariables } from "../types";
import { type Container } from "../../container";
import { zValidator } from "@hono/zod-validator";
import { ObjectId } from "mongodb";
import { Hono } from "hono";
import { z } from "zod";

const attachmentSchema = z.object({
  id: z.string().min(1),
  filename: z.string().max(300).default("attachment"),
  contentType: z.string().max(200).default("application/octet-stream"),
  size: z.number().nonnegative().default(0),
});

const draftFields = z.object({
  mailboxId: z.string().min(1),
  threadId: z.string().nullable().optional(),
  to: z.array(z.string().max(320)).max(100).optional(),
  cc: z.array(z.string().max(320)).max(100).optional(),
  bcc: z.array(z.string().max(320)).max(100).optional(),
  subject: z.string().max(2000).optional(),
  html: z.string().max(500_000).optional(),
  text: z.string().max(500_000).optional(),
  attachments: z.array(attachmentSchema).max(50).optional(),
  signatureId: z.string().nullable().optional(),
});

const createSchema = draftFields.extend({
  to: z.array(z.string().max(320)).max(100).default([]),
  cc: z.array(z.string().max(320)).max(100).default([]),
  bcc: z.array(z.string().max(320)).max(100).default([]),
  subject: z.string().max(2000).default(""),
  html: z.string().max(500_000).default(""),
  text: z.string().max(500_000).optional(),
  attachments: z.array(attachmentSchema).max(50).optional().default([]),
});

const updateSchema = draftFields.partial();

const bulkDeleteSchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(500),
});

function serialize(d: any) {
  return {
    id: d.id ?? d._id?.toString(),
    mailboxId: d.mailboxId,
    threadId: d.threadId || undefined,
    to: d.to ?? [],
    cc: d.cc ?? [],
    bcc: d.bcc ?? [],
    subject: d.subject ?? "",
    html: d.html ?? "",
    text: d.text ?? "",
    attachments: d.attachments ?? [],
    signatureId: d.signatureId ?? null,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  };
}

async function assertMailboxAccess(
  container: Container,
  user: AppVariables["user"],
  mailboxId: string,
) {
  const mailbox = await container.mailboxRepository.findById(mailboxId);
  if (!mailbox) throw new NotFoundError("Mailbox not found");
  if (!container.permissionService.canViewMailbox(user, mailbox)) {
    throw new ForbiddenError("Cannot use this mailbox");
  }
}

export function draftRoutes(
  container: Container,
): Hono<{ Variables: AppVariables }> {
  const app = new Hono<{ Variables: AppVariables }>();

  // GET /api/drafts
  app.get("/", async (c) => {
    const user = c.get("user");
    const drafts = await container.draftRepository.findByUser(user.id);
    return c.json({ drafts: drafts.map(serialize) });
  });

  app.get("/:id", async (c) => {
    const user = c.get("user");
    const { id } = c.req.param();
    const draft = await container.draftRepository.findById(id);
    if (!draft || draft.userId !== user.id) {
      throw new NotFoundError("Draft not found");
    }

    return c.json(serialize(draft));
  });

  // POST /api/drafts/bulk-delete
  app.post(
    "/bulk-delete",
    zValidator("json", bulkDeleteSchema),
    async (c) => {
      const user = c.get("user");
      const { ids: rawIds } = c.req.valid("json");
      const ids = [...new Set(rawIds)];

      for (const id of ids) {
        const draft = await container.draftRepository.findById(id);
        if (!draft || draft.userId !== user.id) {
          throw new NotFoundError("Draft not found");
        }
      }
      for (const id of ids) {
        await container.draftRepository.removeById(id);
      }

      return c.json({ deleted: ids.length });
    },
  );

  // POST /api/drafts
  app.post("/", zValidator("json", createSchema), async (c) => {
    const user = c.get("user");
    const props = c.req.valid("json");
    await assertMailboxAccess(container, user, props.mailboxId);

    const id = new ObjectId().toString();
    const now = new Date();
    const doc = {
      _id: id,
      id,
      userId: user.id,
      mailboxId: props.mailboxId,
      ...(props.threadId ? { threadId: props.threadId } : {}),
      to: props.to,
      cc: props.cc,
      bcc: props.bcc,
      subject: props.subject,
      html: props.html,
      text: props.text,
      attachments: props.attachments,
      signatureId: props.signatureId ?? null,
      createdAt: now,
      updatedAt: now,
    };

    await container.draftRepository.insertOne(doc as any);
    return c.json(serialize(doc));
  });

  // PUT /api/drafts/:id
  app.put("/:id", zValidator("json", updateSchema), async (c) => {
    const user = c.get("user");
    const { id } = c.req.param();
    const existing = await container.draftRepository.findById(id);
    if (!existing || existing.userId !== user.id) {
      throw new NotFoundError("Draft not found");
    }

    const patch = c.req.valid("json");
    if (patch.mailboxId !== undefined) {
      await assertMailboxAccess(container, user, patch.mailboxId);
    }

    const set: Record<string, unknown> = { updatedAt: new Date() };
    const unset: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) continue;
      if (key === "threadId" && !value) {
        unset.threadId = "";
        continue;
      }

      set[key] = value;
    }

    const update: Record<string, unknown> = { $set: set };
    if (Object.keys(unset).length > 0) update.$unset = unset;

    await container.draftRepository.updateOne(
      { _id: id, userId: user.id },
      update,
    );

    const updated = await container.draftRepository.findById(id);
    return c.json(serialize(updated ?? { ...existing, ...set }));
  });

  // DELETE /api/drafts/:id
  app.delete("/:id", async (c) => {
    const user = c.get("user");
    const { id } = c.req.param();
    const existing = await container.draftRepository.findById(id);
    if (!existing || existing.userId !== user.id) {
      throw new NotFoundError("Draft not found");
    }

    await container.draftRepository.removeById(id);
    return c.json({ ok: true });
  });

  return app;
}
