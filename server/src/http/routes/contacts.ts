import { ConflictError, NotFoundError } from "../../errors";
import { type AppVariables } from "../types";
import { type Container } from "../../container";
import { zValidator } from "@hono/zod-validator";
import { ObjectId } from "mongodb";
import { Hono } from "hono";
import { z } from "zod";

const contactCreateSchema = z.object({
  name: z.string().min(1).max(120),
  email: z.string().email(),
  company: z.string().max(120).optional(),
  phone: z.string().max(60).optional(),
  notes: z.string().max(2000).optional(),
  favorite: z.boolean().optional().default(false),
});

const contactUpdateSchema = contactCreateSchema.partial();

const contactBulkIdsSchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(500),
});

const contactBulkFavoriteSchema = contactBulkIdsSchema.extend({
  favorite: z.boolean(),
});

function serializeContact(contact: {
  id: string;
  name: string;
  email: string;
  company?: string;
  phone?: string;
  notes?: string;
  favorite: boolean;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: contact.id,
    name: contact.name,
    email: contact.email,
    company: contact.company,
    phone: contact.phone,
    notes: contact.notes,
    favorite: contact.favorite,
    createdAt: contact.createdAt,
    updatedAt: contact.updatedAt,
  };
}

export function contactRoutes(
  container: Container,
): Hono<{ Variables: AppVariables }> {
  const app = new Hono<{ Variables: AppVariables }>();

  // GET /api/contacts?q=
  app.get("/", async (c) => {
    const q = c.req.query("q");
    const contacts = await container.contactRepository.list(q);
    return c.json({ contacts: contacts.map(serializeContact) });
  });

  // POST /api/contacts
  app.post("/", zValidator("json", contactCreateSchema), async (c) => {
    const user = c.get("user");
    const props = c.req.valid("json");
    const email = props.email.toLowerCase();

    const existing = await container.contactRepository.findByEmail(email);
    if (existing)
      throw new ConflictError("A contact with this email already exists");

    const id = new ObjectId().toString();
    const now = new Date();
    const company = props.company?.trim();
    const phone = props.phone?.trim();
    const notes = props.notes?.trim();
    const contact = {
      _id: id,
      id,
      name: props.name.trim(),
      email,
      ...(company ? { company } : {}),
      ...(phone ? { phone } : {}),
      ...(notes ? { notes } : {}),
      favorite: props.favorite ?? false,
      createdBy: user.id,
      createdAt: now,
      updatedAt: now,
    };

    await container.contactRepository.insertOne(contact as any);
    return c.json(serializeContact(contact));
  });

  // POST /api/contacts/bulk-favorite
  app.post(
    "/bulk-favorite",
    zValidator("json", contactBulkFavoriteSchema),
    async (c) => {
      const { ids: rawIds, favorite } = c.req.valid("json");
      const ids = [...new Set(rawIds)];
      const existing = await container.contactRepository.findByIds(ids);
      if (existing.length !== ids.length) {
        throw new NotFoundError("Contact not found");
      }

      await container.contactRepository.setFavoriteMany(ids, favorite);
      return c.json({ updated: ids.length });
    },
  );

  // POST /api/contacts/bulk-delete
  app.post(
    "/bulk-delete",
    zValidator("json", contactBulkIdsSchema),
    async (c) => {
      const { ids: rawIds } = c.req.valid("json");
      const ids = [...new Set(rawIds)];
      const existing = await container.contactRepository.findByIds(ids);
      if (existing.length !== ids.length) {
        throw new NotFoundError("Contact not found");
      }

      const deleted = await container.contactRepository.removeMany(ids);
      return c.json({ deleted });
    },
  );

  // PATCH /api/contacts/:id
  app.patch("/:id", zValidator("json", contactUpdateSchema), async (c) => {
    const { id } = c.req.param();
    const existing = await container.contactRepository.findById(id);
    if (!existing) throw new NotFoundError("Contact not found");

    const patch = c.req.valid("json");
    if (patch.email) {
      const email = patch.email.toLowerCase();
      const duplicate = await container.contactRepository.findByEmail(email);
      if (duplicate && duplicate.id !== id) {
        throw new ConflictError("A contact with this email already exists");
      }
    }

    await container.contactRepository.updateContact(id, {
      ...patch,
      name: patch.name?.trim(),
      company: patch.company?.trim(),
      phone: patch.phone?.trim(),
      notes: patch.notes?.trim(),
    });

    const updated = await container.contactRepository.findById(id);
    return c.json(serializeContact(updated ?? existing));
  });

  // DELETE /api/contacts/:id
  app.delete("/:id", async (c) => {
    const { id } = c.req.param();
    const removed = await container.contactRepository.removeContact(id);
    if (!removed) throw new NotFoundError("Contact not found");
    return c.json({ ok: true });
  });

  return app;
}
