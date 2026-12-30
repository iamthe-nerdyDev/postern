import { type AppVariables } from "../types";
import { type Container } from "../../container";
import { NotFoundError } from "../../errors";
import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";

const subscribeSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({ p256dh: z.string(), auth: z.string() }),
});

export function pushRoutes(
  container: Container,
): Hono<{ Variables: AppVariables }> {
  const app = new Hono<{ Variables: AppVariables }>();

  // POST /api/push/subscribe
  app.post("/subscribe", zValidator("json", subscribeSchema), async (c) => {
    const user = c.get("user");
    const { endpoint, keys } = c.req.valid("json");

    await container.pushSubscriptionRepository.create({
      userId: user.id,
      endpoint,
      keys,
      userAgent: c.req.header("user-agent") || undefined,
      createdAt: new Date(),
    } as any);

    return c.json({ ok: true });
  });

  // DELETE /api/push/subscribe
  app.delete("/subscribe", async (c) => {
    const endpoint = c.req.query("endpoint");
    if (!endpoint) throw new NotFoundError("endpoint required");
    await container.pushSubscriptionRepository.deleteByEndpoint(endpoint);
    return c.json({ ok: true });
  });

  // GET /api/push/status?endpoint=...
  app.get("/status", async (c) => {
    const user = c.get("user");
    const endpoint = c.req.query("endpoint");
    if (!endpoint) throw new NotFoundError("endpoint required");

    const existing =
      await container.pushSubscriptionRepository.findByEndpoint(endpoint);
    return c.json({
      registered: Boolean(existing),
      registeredForUser: Boolean(existing && existing.userId === user.id),
    });
  });

  // POST /api/push/test
  app.post("/test", async (c) => {
    const user = c.get("user");
    const result = await container.pushService.sendTestNotification(user.id);
    return c.json({ ok: true, ...result });
  });

  return app;
}
