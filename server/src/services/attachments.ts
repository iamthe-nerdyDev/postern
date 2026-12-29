import { type FileStorage } from "../providers/gridfsFileStorage";
import { ValidationError } from "../errors";

export const MAX_EMAIL_ATTACHMENT_BYTES = 40 * 1024 * 1024;
export interface AttachmentRef {
  id: string;
  contentId?: string;
  isInline?: boolean;
}

export interface ResolvedAttachment {
  id: string;
  fileId: string;
  filename: string;
  contentType: string;
  size: number;
  contentId?: string;
  isInline?: boolean;
  storage: "gridfs";
  purpose: "composer" | "attachment";
  content?: string; // base64, present when loaded for sending
}

export function sanitizeFilename(name: string | undefined | null): string {
  const base = (name ?? "").split(/[\\/]/).pop() ?? "";
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f"]/g, "")
    .trim()
    .slice(0, 180);
  return cleaned || "attachment";
}

export function normalizeAttachmentContentType(
  declared: string | undefined | null,
): string {
  const type = (declared ?? "").split(";")[0].trim().toLowerCase();
  if (/^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/.test(type)) {
    return type;
  }

  return "application/octet-stream";
}

export function safeContentId(
  value: string | undefined,
  fileId: string,
): string {
  const cleaned = (value ?? "")
    .trim()
    .replace(/^<|>$/g, "")
    .replace(/[^a-zA-Z0-9.@_+-]/g, "");
  return cleaned || `postern-${fileId}@postern.local`;
}

export async function resolveAttachmentRefs(
  fileStorage: FileStorage,
  userId: string,
  refs: AttachmentRef[],
): Promise<ResolvedAttachment[]> {
  const seen = new Set<string>();
  const resolved: ResolvedAttachment[] = [];
  let total = 0;

  for (const ref of refs) {
    if (!ref?.id || seen.has(ref.id)) continue;
    seen.add(ref.id);

    const file = await fileStorage.findById(ref.id);
    if (!file || file.ownerUserId !== userId) {
      throw new ValidationError(
        "Attachment not found or does not belong to you",
      );
    }

    if (file.purpose !== "composer" && file.purpose !== "attachment") {
      throw new ValidationError("This file cannot be sent as an attachment");
    }

    const purpose = file.purpose;
    const isComposerImage = purpose === "composer";
    const isInline = isComposerImage
      ? true
      : Boolean(ref.isInline || ref.contentId);
    const contentId = isInline
      ? safeContentId(ref.contentId, file.id)
      : undefined;

    total += file.size;

    if (total > MAX_EMAIL_ATTACHMENT_BYTES) {
      throw new ValidationError(
        "Attachments exceed the 40 MB total email limit",
      );
    }

    resolved.push({
      id: file.id,
      fileId: file.id,
      filename: file.filename,
      contentType: file.contentType,
      size: file.size,
      contentId,
      isInline,
      storage: "gridfs",
      purpose,
    });
  }

  return resolved;
}

export async function loadAttachmentContents(
  fileStorage: FileStorage,
  userId: string,
  items: ResolvedAttachment[],
): Promise<ResolvedAttachment[]> {
  let total = 0;
  const loaded: ResolvedAttachment[] = [];
  for (const item of items) {
    const file = await fileStorage.findById(item.fileId || item.id);
    if (!file || file.ownerUserId !== userId) {
      throw new ValidationError(
        `Attachment "${item.filename}" is no longer available`,
      );
    }

    if (file.purpose !== "composer" && file.purpose !== "attachment") {
      throw new ValidationError(`Attachment "${item.filename}" cannot be sent`);
    }

    total += file.size;

    if (total > MAX_EMAIL_ATTACHMENT_BYTES) {
      throw new ValidationError(
        "Attachments exceed the 40 MB total email limit",
      );
    }

    const buffer = await fileStorage.readFile(file.id);
    if (!buffer) {
      throw new ValidationError(`Could not read attachment "${item.filename}"`);
    }

    loaded.push({
      ...item,
      id: file.id,
      fileId: file.id,
      filename: file.filename,
      contentType: file.contentType,
      size: buffer.byteLength,
      storage: "gridfs",
      purpose: file.purpose as "composer" | "attachment",
      content: buffer.toString("base64"),
    });
  }

  return loaded;
}

export function prepareOutboundHtml(
  html: string,
  items: ResolvedAttachment[],
): string {
  const inline = items.filter((a) => a.isInline && a.contentId);
  if (inline.length === 0 || !html) return html;
  const byId = new Map(
    inline.map((a) => [a.fileId || a.id, a.contentId as string]),
  );

  return html
    .replace(
      /https?:\/\/[^"'\s>]*\/api\/files\/([a-f0-9]{24})/gi,
      (match, id) => {
        const cid = byId.get(id);
        return cid ? `cid:${cid}` : match;
      },
    )
    .replace(/\/api\/files\/([a-f0-9]{24})/gi, (match, id) => {
      const cid = byId.get(id);
      return cid ? `cid:${cid}` : match;
    });
}

export function stripContent(
  items: ResolvedAttachment[],
): ResolvedAttachment[] {
  return items.map(({ content: _content, ...rest }) => rest);
}

export function contentDisposition(filename: string, inline = false): string {
  const fallback = filename
    .replace(/[^\x20-\x7e]/g, "_")
    .replace(/["\\]/g, "_");
  const encoded = encodeURIComponent(filename);
  return `${inline ? "inline" : "attachment"}; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}
