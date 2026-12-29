import {
  sanitizeSignatureHtml,
  signaturePlainText,
} from "../../services/sanitize";
import { NotFoundError, ValidationError } from "../../errors";
import { type AppVariables } from "../types";
import { type Container } from "../../container";
import { zValidator } from "@hono/zod-validator";
import { ObjectId } from "mongodb";
import { Hono } from "hono";
import { z } from "zod";

const signatureDataSchema = z
  .object({
    layout: z.enum(["simple", "photo", "company", "custom"]).optional(),
    fullName: z.string().max(200).optional(),
    jobTitle: z.string().max(200).optional(),
    company: z.string().max(200).optional(),
    phone: z.string().max(100).optional(),
    website: z.string().max(500).optional(),
    address: z.string().max(500).optional(),
    imageUrl: z.string().max(2048).optional(),
    imageWidth: z.number().int().min(1).max(2000).optional(),
    imageHeight: z.number().int().min(1).max(2000).optional(),
    imageAlt: z.string().max(200).optional(),
    socials: z.record(z.string(), z.string().max(500)).optional(),
  })
  .passthrough();

const signatureFields = z.object({
  name: z.string().trim().min(1).max(100),
  html: z.string().min(1),
  text: z.string().optional(),
  isDefault: z.boolean().optional(),
  useOnReplies: z.boolean().optional(),
  data: signatureDataSchema.nullable().optional(),
});

const createSchema = signatureFields.extend({
  isDefault: z.boolean().optional().default(false),
  useOnReplies: z.boolean().optional().default(false),
});

const updateSchema = signatureFields.partial();

function serialize(sig: any) {
  return {
    id: sig.id ?? sig._id?.toString(),
    name: sig.name,
    html: sig.html,
    text: sig.text,
    isDefault: sig.isDefault,
    useOnReplies: sig.useOnReplies,
    data: sig.data ?? null,
    createdAt: sig.createdAt,
    updatedAt: sig.updatedAt,
  };
}

function cleanSignatureHtml(html: string): { html: string; text: string } {
  const clean = sanitizeSignatureHtml(html).trim();
  if (!clean) throw new ValidationError("Signature content is required");
  return { html: clean, text: signaturePlainText(clean) };
}

export function signatureRoutes(
  container: Container,
): Hono<{ Variables: AppVariables }> {
  const app = new Hono<{ Variables: AppVariables }>();

  // GET /api/signatures
  app.get("/", async (c) => {
    const user = c.get("user");
    const signatures = await container.signatureRepository.findByUser(user.id);
    return c.json({ signatures: signatures.map(serialize) });
  });

  // POST /api/signatures
  app.post("/", zValidator("json", createSchema), async (c) => {
    const user = c.get("user");
    const props = c.req.valid("json");

    const existing = await container.signatureRepository.findByUser(user.id);
    if (existing.length >= 5) throw new ValidationError("Maximum 5 signatures");

    const cleaned = cleanSignatureHtml(props.html);
    if (props.isDefault) {
      for (const s of existing) {
        if (s.isDefault) {
          await container.signatureRepository.update(s._id.toString(), {
            isDefault: false,
          });
        }
      }
    }

    const id = new ObjectId().toString();
    const now = new Date();
    const isDefault = props.isDefault || existing.length === 0;
    const doc = {
      _id: id,
      id,
      userId: user.id,
      name: props.name,
      html: cleaned.html,
      text: cleaned.text,
      isDefault,
      useOnReplies: Boolean(props.useOnReplies),
      data: props.data ?? null,
      createdAt: now,
      updatedAt: now,
    };

    await container.signatureRepository.create(doc as any);

    return c.json(serialize(doc));
  });

  // PUT /api/signatures/:id
  app.put("/:id", zValidator("json", updateSchema), async (c) => {
    const user = c.get("user");
    const { id } = c.req.param();
    const existing = await container.signatureRepository.findByUser(user.id);
    const sig = existing.find((s) => s._id?.toString() === id || s.id === id);
    if (!sig) throw new NotFoundError("Signature not found");

    const patch = c.req.valid("json");
    const update: Record<string, unknown> = {};
    if (patch.name !== undefined) update.name = patch.name;
    if (patch.html !== undefined) {
      const cleaned = cleanSignatureHtml(patch.html);
      update.html = cleaned.html;
      update.text = cleaned.text;
    }

    if (patch.useOnReplies !== undefined)
      update.useOnReplies = patch.useOnReplies;
    if (patch.data !== undefined) update.data = patch.data;
    if (patch.isDefault !== undefined) {
      update.isDefault = patch.isDefault;
      if (patch.isDefault) {
        for (const s of existing) {
          if (s._id?.toString() !== id && s.isDefault) {
            await container.signatureRepository.update(s._id.toString(), {
              isDefault: false,
            });
          }
        }
      }
    }

    if (Object.keys(update).length > 0) {
      await container.signatureRepository.update(id, update as any);
    }

    const signatures = await container.signatureRepository.findByUser(user.id);
    const updated = signatures.find(
      (s) => s._id?.toString() === id || s.id === id,
    );
    return c.json(serialize(updated ?? { ...sig, ...update }));
  });

  // DELETE /api/signatures/:id
  app.delete("/:id", async (c) => {
    const user = c.get("user");
    const { id } = c.req.param();
    const existing = await container.signatureRepository.findByUser(user.id);
    const sig = existing.find((s) => s._id?.toString() === id || s.id === id);
    if (!sig) throw new NotFoundError("Signature not found");
    await container.signatureRepository.remove(id);

    if (sig.isDefault) {
      const remaining = existing.filter(
        (s) => (s._id?.toString() ?? s.id) !== id,
      );

      if (remaining.length > 0) {
        await container.signatureRepository.update(
          remaining[0]._id.toString(),
          { isDefault: true },
        );
      }
    }

    return c.json({ ok: true });
  });

  // POST /api/signatures/:id/test
  app.post("/:id/test", async (c) => {
    const user = c.get("user");
    const { id } = c.req.param();
    const existing = await container.signatureRepository.findByUser(user.id);
    const sig = existing.find((s) => s._id?.toString() === id || s.id === id);
    if (!sig) throw new NotFoundError("Signature not found");
    const personal = await container.mailboxRepository.findPersonalByOwner(
      user.id,
    );

    const mailboxId = personal[0]?.id;
    if (!mailboxId) throw new NotFoundError("No personal mailbox");

    const result = await container.sendingService.sendNewMessage(user.id, {
      mailboxId,
      to: [user.email],
      subject: `Signature test: ${sig.name}`,
      html: `<p>Hi ${user.firstName},</p><p>Here is how your signature looks:</p><br>${sig.html}`,
      text: `Hi ${user.firstName},\n\nHere is how your signature looks:\n\n${sig.text}`,
      attachments: [],
    });

    return c.json({
      ok: true,
      messageId: result.messageId,
      threadId: result.threadId,
    });
  });

  return app;
}
