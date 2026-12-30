import { registerErrorHandling } from "./http/middleware/error";
import { type AppVariables } from "./http/types";
import { authMiddleware } from "./http/middleware/auth";
import { type Container } from "./container";
import { serveStatic } from "@hono/node-server/serve-static";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { cors } from "hono/cors";
import { csrf } from "hono/csrf";
import { Hono } from "hono";

// routes
import { attachmentRoutes } from "./http/routes/attachment";
import { signatureRoutes } from "./http/routes/signature";
import { scheduledRoutes } from "./http/routes/scheduled";
import { webhookRoutes } from "./http/routes/webhook";
import { messageRoutes } from "./http/routes/message";
import { contactRoutes } from "./http/routes/contacts";
import { mailboxRoutes } from "./http/routes/mailbox";
import { threadRoutes } from "./http/routes/thread";
import { draftRoutes } from "./http/routes/drafts";
import { labelRoutes } from "./http/routes/labels";
import { adminRoutes } from "./http/routes/admin";
import { authRoutes } from "./http/routes/auth";
import { fileRoutes } from "./http/routes/file";
import { pushRoutes } from "./http/routes/push";
import { aiRoutes } from "./http/routes/ai";

export function createApp(
  container: Container,
): Hono<{ Variables: AppVariables }> {
  const app = new Hono<{ Variables: AppVariables }>();

  registerErrorHandling(app);

  app.use("*", cors({ origin: container.config.appUrl, credentials: true }));
  app.get("/health", (c) =>
    c.json({
      ok: true,
      name: container.config.appName,
    }),
  );

  app.get("/api/config", (c) => {
    c.header("Cache-Control", "no-store");
    return c.json({
      appName: container.config.appName,
      vapidPublicKey: container.config.vapidPublicKey,
      sendingDomain: container.config.sendingDomain,
    });
  });

  app.route("/api/webhooks/resend", webhookRoutes(container));
  app.route("/api/auth", authRoutes(container));
  app.get("/p/:token", async (c) => {
    const token = c.req.param("token");
    const file = await container.fileStorage.findByPublicToken(token);
    if (!file || !file.contentType.startsWith("image/")) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND",
            message: "Not found",
          },
        },
        404,
      );
    }

    const stream = container.fileStorage.downloadStream(file.id);
    if (!stream) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND",
            message: "Not found",
          },
        },
        404,
      );
    }

    c.header("Content-Type", file.contentType);
    c.header("Cache-Control", "public, max-age=86400");
    c.header("Content-Disposition", "inline");
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Cross-Origin-Resource-Policy", "cross-origin");
    return c.body(stream as any);
  });

  const webDist = resolve(process.cwd(), "../web/dist");
  const hasWebDist = existsSync(webDist);
  if (hasWebDist) {
    app.use("/assets/*", serveStatic({ root: webDist }));
    app.use("/fonts/*", serveStatic({ root: webDist }));
    app.use("/sw.js", serveStatic({ root: webDist }));
    app.use("/offline.html", serveStatic({ root: webDist }));
    app.use("/manifest.webmanifest", serveStatic({ root: webDist }));
    app.use("/favicon.svg", serveStatic({ root: webDist }));
    app.use("/icon-192.svg", serveStatic({ root: webDist }));
    app.use("/icon-512.svg", serveStatic({ root: webDist }));
    app.use("/icon-192.png", serveStatic({ root: webDist }));
    app.use("/icon-512.png", serveStatic({ root: webDist }));
    app.use("/apple-touch-icon.png", serveStatic({ root: webDist }));
    app.use("/badge-72.png", serveStatic({ root: webDist }));
  }

  app.use("/api/*", authMiddleware(container));
  app.use("/api/*", csrf());

  app.route("/api/mailboxes", mailboxRoutes(container));
  app.route("/api/signatures", signatureRoutes(container));
  app.route("/api/threads", threadRoutes(container));
  app.route("/api/messages", messageRoutes(container));
  app.route("/api/files", fileRoutes(container));
  app.route("/api/attachments", attachmentRoutes(container));
  app.route("/api/push", pushRoutes(container));
  app.route("/api/scheduled", scheduledRoutes(container));
  app.route("/api/labels", labelRoutes(container));
  app.route("/api/contacts", contactRoutes(container));
  app.route("/api/ai", aiRoutes(container));
  app.route("/api/drafts", draftRoutes(container));
  app.route("/api/admin", adminRoutes(container));

  app.all("/api/*", (c) =>
    c.json(
      {
        error: {
          code: "NOT_FOUND",
          message: "Route not found",
        },
      },
      404,
    ),
  );

  if (hasWebDist) {
    app.get(
      "*",
      serveStatic({
        path: resolve(webDist, "index.html"),
      }),
    );
  }

  return app;
}
