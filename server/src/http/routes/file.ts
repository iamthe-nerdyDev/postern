import {
  ConflictError,
  NotFoundError,
  ForbiddenError,
  ValidationError,
} from "../../errors";
import {
  MAX_EMAIL_ATTACHMENT_BYTES,
  contentDisposition,
  normalizeAttachmentContentType,
  sanitizeFilename,
} from "../../services/attachments";
import { type AppVariables } from "../types";
import { detectImageType } from "../../services/fileType";
import { type Container } from "../../container";
import { randomBytes } from "node:crypto";
import { Hono } from "hono";

export function fileRoutes(
  container: Container,
): Hono<{ Variables: AppVariables }> {
  const app = new Hono<{ Variables: AppVariables }>();

  // POST /api/files
  app.post("/", async (c) => {
    const user = c.get("user");
    const form = await c.req.formData();
    const file = form.get("file") as File | null;
    const purpose = form.get("purpose") as string;

    if (!file) throw new ValidationError("No file provided");
    if (!["composer", "signature", "attachment"].includes(purpose || "")) {
      throw new ValidationError("Invalid purpose");
    }

    const arrayBuffer = await file.arrayBuffer();
    const size = arrayBuffer.byteLength;
    if (size === 0) throw new ValidationError("File is empty");

    let contentType: string;
    let maxBytes: number;
    if (purpose === "attachment") {
      if (size > MAX_EMAIL_ATTACHMENT_BYTES) {
        throw new ValidationError(
          "Attachments exceed the 40 MB total email limit",
        );
      }

      contentType = normalizeAttachmentContentType(file.type);
      maxBytes = MAX_EMAIL_ATTACHMENT_BYTES;
    } else {
      const header = new Uint8Array(arrayBuffer.slice(0, 12));
      const detected = detectImageType(header, file.type);
      if (!detected) {
        throw new ValidationError(
          "Unsupported image type. Use PNG, JPEG, GIF or WebP.",
        );
      }

      contentType = detected;
      maxBytes = container.config.maxImageMb * 1024 * 1024;
      if (size > maxBytes) {
        throw new ValidationError(
          `Image exceeds ${container.config.maxImageMb} MB`,
        );
      }
    }

    if (size > maxBytes) {
      throw new ValidationError(
        `File exceeds ${Math.round(maxBytes / (1024 * 1024))} MB`,
      );
    }

    const quotaBytes = container.config.userStorageMb * 1024 * 1024;
    const usedBytes = await container.fileStorage.usageByOwner(user.id);
    if (usedBytes + size > quotaBytes) {
      throw new ValidationError(
        `Storage limit reached (${container.config.userStorageMb} MB per user)`,
      );
    }

    const filename = sanitizeFilename(file.name);
    const publicToken =
      purpose === "signature" ? randomBytes(32).toString("hex") : undefined;

    const { id, uploadStream } = await container.fileStorage.uploadStream({
      filename,
      contentType,
      ownerUserId: user.id,
      purpose: purpose as "composer" | "signature" | "attachment",
      publicToken,
    });

    await new Promise<void>((resolve, reject) => {
      uploadStream.on("error", reject);
      uploadStream.on("finish", resolve);
      uploadStream.end(Buffer.from(arrayBuffer));
    });

    const appUrl = container.config.appUrl.replace(/\/$/, "");
    const url =
      purpose === "signature" && publicToken
        ? `${appUrl}/p/${publicToken}`
        : `/api/files/${id}`;
    return c.json({ id, url, contentType, size, filename, publicToken });
  });

  // GET /api/files/:id
  app.get("/:id", async (c) => {
    const user = c.get("user");
    const { id } = c.req.param();
    const file = await container.fileStorage.findById(id);
    if (!file) throw new NotFoundError("File not found");

    let allowed = file.ownerUserId === user.id;
    if (!allowed) {
      const message =
        await container.messageRepository.findByAttachmentFileId(id);

      if (message) {
        const thread = await container.threadRepository.findById(
          message.threadId,
        );
        const mailbox = thread
          ? await container.mailboxRepository.findById(thread.mailboxId)
          : null;

        if (
          thread &&
          mailbox &&
          container.permissionService.canViewMailbox(user, mailbox)
        ) {
          allowed = true;
        }
      }
    }

    if (!allowed) {
      throw new ForbiddenError("Cannot access this file");
    }

    const stream = container.fileStorage.downloadStream(id);
    if (!stream) throw new NotFoundError("File not found");

    c.header("Content-Type", file.contentType);
    c.header(
      "Content-Disposition",
      contentDisposition(file.filename, file.contentType.startsWith("image/")),
    );
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Cache-Control", "private, max-age=3600");
    return c.body(stream as any);
  });

  // DELETE /api/files/:id
  app.delete("/:id", async (c) => {
    const user = c.get("user");
    const { id } = c.req.param();
    const file = await container.fileStorage.findById(id);
    if (!file) throw new NotFoundError("File not found");
    if (file.ownerUserId !== user.id) {
      throw new ForbiddenError("Cannot delete this file");
    }

    const used = await container.messageRepository.findByAttachmentFileId(id);
    if (used) {
      throw new ConflictError("This file is already part of a sent message");
    }

    await container.fileStorage.deleteById(id);
    return c.json({ ok: true });
  });

  return app;
}
