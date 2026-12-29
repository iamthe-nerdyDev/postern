import { ConflictError, NotFoundError, ValidationError } from "../../errors";
import { type AppVariables } from "../types";
import { type Container } from "../../container";
import { zValidator } from "@hono/zod-validator";
import { ObjectId } from "mongodb";
import { Hono } from "hono";
import { z } from "zod";

const labelCreateSchema = z.object({
  name: z.string().min(1).max(40),
  color: z.string().min(1).max(24).optional().default("blue"),
});

const labelUpdateSchema = z.object({
  name: z.string().min(1).max(40).optional(),
  color: z.string().min(1).max(24).optional(),
});

function serializeLabel(label: {
  id: string;
  name: string;
  color: string;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: label.id,
    name: label.name,
    color: label.color,
    createdAt: label.createdAt,
    updatedAt: label.updatedAt,
  };
}

export function labelRoutes(
  container: Container,
): Hono<{ Variables: AppVariables }> {
  const app = new Hono<{ Variables: AppVariables }>();

  // GET /api/labels
  app.get("/", async (c) => {
    const user = c.get("user");
    const labels = await container.labelRepository.findByUser(user.id);
    return c.json({ labels: labels.map(serializeLabel) });
  });

  // POST /api/labels
  app.post("/", zValidator("json", labelCreateSchema), async (c) => {
    const user = c.get("user");
    const props = c.req.valid("json");
    const name = props.name.trim();
    if (!name) throw new ValidationError("Label name is required");

    const existing = await container.labelRepository.findByUser(user.id);
    if (existing.some((l) => l.name.toLowerCase() === name.toLowerCase())) {
      throw new ConflictError("A label with that name already exists");
    }

    const id = new ObjectId().toString();
    const now = new Date();
    const label = {
      _id: id,
      id,
      userId: user.id,
      name,
      color: props.color,
      createdAt: now,
      updatedAt: now,
    };

    await container.labelRepository.insertOne(label as any);
    return c.json(serializeLabel(label));
  });

  // PATCH /api/labels/:id
  app.patch("/:id", zValidator("json", labelUpdateSchema), async (c) => {
    const user = c.get("user");
    const { id } = c.req.param();
    const label = await container.labelRepository.findById(id);
    if (!label || label.userId !== user.id) {
      throw new NotFoundError("Label not found");
    }

    const patch = c.req.valid("json");
    const nextName = patch.name?.trim();
    if (patch.name !== undefined && !nextName) {
      throw new ValidationError("Label name is required");
    }

    if (nextName) {
      const existing = await container.labelRepository.findByUser(user.id);
      if (
        existing.some(
          (l) => l.id !== id && l.name.toLowerCase() === nextName.toLowerCase(),
        )
      ) {
        throw new ConflictError("A label with that name already exists");
      }
    }

    await container.labelRepository.updateLabel(id, user.id, {
      name: nextName,
      color: patch.color,
    });

    const updated = await container.labelRepository.findById(id);
    return c.json(serializeLabel(updated ?? label));
  });

  // DELETE /api/labels/:id
  app.delete("/:id", async (c) => {
    const user = c.get("user");
    const { id } = c.req.param();

    const removed = await container.labelRepository.removeForUser(id, user.id);
    if (!removed) throw new NotFoundError("Label not found");
    await container.threadStateRepository.pullLabel(user.id, id);
    return c.json({ ok: true });
  });

  return app;
}
