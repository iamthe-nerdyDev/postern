import { type Container } from "../../container";
import { ForbiddenError, ValidationError } from "../../errors";
import { createHash } from "node:crypto";
import { Hono } from "hono";

export function webhookRoutes(container: Container): Hono {
  const app = new Hono();

  app.post("/", async (c) => {
    const rawBody = await c.req.text();
    const svixId = c.req.header("svix-id");
    const svixTimestamp = c.req.header("svix-timestamp");
    const svixSignature = c.req.header("svix-signature");
    const secret = container.config.resendWebhookSecret;

    let payload: any;

    if (secret) {
      if (!svixId || !svixTimestamp || !svixSignature) {
        throw new ForbiddenError("Missing Svix headers");
      }

      try {
        payload = container.emailProvider.getResend().webhooks.verify({
          payload: rawBody,
          headers: {
            id: svixId,
            timestamp: svixTimestamp,
            signature: svixSignature,
          },
          webhookSecret: secret,
        });
      } catch {
        return c.json(
          {
            error: {
              code: "FORBIDDEN",
              message: "Invalid signature",
            },
          },
          400,
        );
      }
    } else {
      try {
        payload = JSON.parse(rawBody);
      } catch {
        throw new ValidationError("Invalid JSON payload");
      }
    }

    if (svixTimestamp) {
      const timestampMs = Number(svixTimestamp) * 1000;
      if (
        !Number.isFinite(timestampMs) ||
        Date.now() - timestampMs > 5 * 60 * 1000
      ) {
        return c.json(
          {
            error: {
              code: "FORBIDDEN",
              message: "Timestamp too old",
            },
          },
          400,
        );
      }
    }

    const event = payload as { type: string; data: any };
    if (!event || typeof event.type !== "string") {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid event",
          },
        },
        400,
      );
    }

    const { type, data } = event;

    const eventId =
      svixId?.trim() ||
      `sha256:${createHash("sha256").update(rawBody).digest("hex")}`;

    const already = await container.webhookEventRepository.exists(eventId);
    if (already) {
      return c.json({ received: true });
    }

    await container.webhookEventRepository.record(eventId, type);

    try {
      if (type === "email.received") {
        const emailId = data?.email_id;
        if (emailId) {
          await container.receivingService.processReceivedEmail(emailId);
        }
      } else if (
        [
          "email.sent",
          "email.delivered",
          "email.delivery_delayed",
          "email.bounced",
          "email.complained",
          "email.failed",
          "email.suppressed",
        ].includes(type)
      ) {
        await container.sendingService.handleDeliveryEvent({
          type: type.replace("email.", "") as any,
          resendEmailId: data?.email_id,
          at: new Date(data?.created_at ?? Date.now()),
          detail: data?.bounce || data?.failed || data?.suppressed || undefined,
        });
      }

      await container.webhookEventRepository.markProcessed(eventId);
      return c.json({ received: true });
    } catch (err) {
      console.error(`Webhook processing failed (${type}):`, err);
      return c.json(
        {
          error: {
            code: "INTERNAL_ERROR",
            message: "Processing failed",
          },
        },
        500,
      );
    }
  });

  return app;
}
