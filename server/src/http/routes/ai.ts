import { ForbiddenError, NotFoundError } from "../../errors";
import { type AppVariables } from "../types";
import { type Container } from "../../container";
import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";

export function aiRoutes(
  container: Container,
): Hono<{ Variables: AppVariables }> {
  const app = new Hono<{ Variables: AppVariables }>();

  // GET /api/ai/status
  app.get("/status", async (c) => {
    return c.json(await container.aiService.getStatus());
  });

  // GET /api/ai/settings
  app.get("/settings", async (c) => {
    const user = c.get("user");
    container.permissionService.requireOwner(user);
    return c.json(await container.aiService.getPublicSettings());
  });

  // PUT /api/ai/settings
  app.put(
    "/settings",
    zValidator(
      "json",
      z.object({
        apiUrl: z.string().min(1),
        model: z.string().min(1),
        apiKey: z.string().optional(),
        clearApiKey: z.boolean().optional(),
      }),
    ),
    async (c) => {
      const user = c.get("user");
      container.permissionService.requireOwner(user);
      const settings = await container.aiService.saveSettings(
        c.req.valid("json"),
      );

      return c.json(settings);
    },
  );

  // POST /api/ai/models
  app.post(
    "/models",
    zValidator(
      "json",
      z.object({
        apiUrl: z.string().optional(),
        apiKey: z.string().optional(),
      }),
    ),
    async (c) => {
      const user = c.get("user");
      container.permissionService.requireOwner(user);

      const input = c.req.valid("json");
      const models = await container.aiService.listModels(input);
      return c.json({ models });
    },
  );

  // POST /api/ai/test
  app.post("/test", async (c) => {
    const user = c.get("user");
    container.permissionService.requireOwner(user);
    return c.json(await container.aiService.testConnection());
  });

  // POST /api/ai/refine
  app.post(
    "/refine",
    zValidator(
      "json",
      z.object({
        subject: z.string().max(1000).optional().default(""),
        body: z.string().max(30000).optional().default(""),
        instruction: z.string().max(600).optional(),
      }),
    ),
    async (c) => {
      const props = c.req.valid("json");
      const suggestion = await container.aiService.refineEmail(props);
      return c.json(suggestion);
    },
  );

  // POST /api/ai/classify-thread/:id
  app.post("/classify-thread/:id", async (c) => {
    const user = c.get("user");
    const { id } = c.req.param();
    const thread = await container.threadRepository.findById(id);
    if (!thread) throw new NotFoundError("Thread not found");

    const mailbox = await container.mailboxRepository.findById(
      thread.mailboxId,
    );
    if (!mailbox) throw new NotFoundError("Mailbox not found");
    if (!container.permissionService.canViewMailbox(user, mailbox)) {
      throw new ForbiddenError("Cannot view this mailbox");
    }

    const category = await container.aiService.classifyThread(thread);
    return c.json({ category });
  });

  // POST /api/ai/sort
  app.post(
    "/sort",
    zValidator("json", z.object({ mailboxId: z.string().min(1) })),
    async (c) => {
      const user = c.get("user");
      const { mailboxId } = c.req.valid("json");
      const mailbox = await container.mailboxRepository.findById(mailboxId);
      if (!mailbox) throw new NotFoundError("Mailbox not found");
      if (!container.permissionService.canViewMailbox(user, mailbox)) {
        throw new ForbiddenError("Cannot view this mailbox");
      }

      const result = await container.aiService.sortMailbox(mailboxId);
      return c.json({ ok: true, ...result });
    },
  );

  return app;
}
