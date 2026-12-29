import {
  contentDisposition,
  normalizeAttachmentContentType,
  prepareOutboundHtml,
  resolveAttachmentRefs,
  sanitizeFilename,
  type ResolvedAttachment,
} from "../attachments";
import { describe, it, expect } from "vitest";
import { type FileStorage } from "../../providers/gridfsFileStorage";

function fakeStorage(files: Record<string, any>): FileStorage {
  return {
    async findById(id: string) {
      return files[id] ?? null;
    },
    async readFile() {
      return Buffer.from("hello");
    },
    async uploadStream() {
      throw new Error("not used");
    },
    downloadStream() {
      return null;
    },
    async findByPublicToken() {
      return null;
    },
    async usageByOwner() {
      return 0;
    },
    async deleteById() {},
    async findUploadsOlderThan() {
      return [];
    },
  };
}

const base = {
  ownerUserId: "u1",
  contentType: "application/pdf",
  size: 100,
  filename: "doc.pdf",
  publicToken: undefined,
};

describe("attachment resolution", () => {
  it("rejects files owned by another user or with signature purpose", async () => {
    const storage = fakeStorage({
      a: { ...base, id: "a", purpose: "attachment", ownerUserId: "u2" },
      b: { ...base, id: "b", purpose: "signature" },
    });
    await expect(
      resolveAttachmentRefs(storage, "u1", [{ id: "a" }]),
    ).rejects.toThrow(/does not belong/);
    await expect(
      resolveAttachmentRefs(storage, "u1", [{ id: "b" }]),
    ).rejects.toThrow(/cannot be sent/);
  });

  it("marks composer images inline with a cid and keeps attachments normal", async () => {
    const storage = fakeStorage({
      img: {
        ...base,
        id: "img",
        purpose: "composer",
        contentType: "image/png",
        filename: "pic.png",
      },
      doc: { ...base, id: "doc", purpose: "attachment" },
    });
    const items = await resolveAttachmentRefs(storage, "u1", [
      { id: "img" },
      { id: "doc" },
    ]);
    expect(items).toHaveLength(2);
    expect(items[0].isInline).toBe(true);
    expect(items[0].contentId).toContain("@postern.local");
    expect(items[1].isInline).toBe(false);
    expect(items[1].contentId).toBeUndefined();
  });

  it("replaces /api/files image URLs with cid references in outgoing HTML", () => {
    const items = [
      {
        id: "aaaaaaaaaaaaaaaaaaaaaaaa",
        fileId: "aaaaaaaaaaaaaaaaaaaaaaaa",
        filename: "pic.png",
        contentType: "image/png",
        size: 1,
        isInline: true,
        contentId: "pic@postern.local",
        storage: "gridfs",
        purpose: "composer",
      },
    ] as ResolvedAttachment[];
    const html =
      '<p>Hi</p><img src="/api/files/aaaaaaaaaaaaaaaaaaaaaaaa"><img src="http://localhost:3000/api/files/aaaaaaaaaaaaaaaaaaaaaaaa">';
    const out = prepareOutboundHtml(html, items);
    expect(out).toContain('src="cid:pic@postern.local"');
    expect(out).not.toContain("/api/files/");
  });

  it("normalizes filenames, content types and disposition headers safely", () => {
    expect(sanitizeFilename("../../evil\\report.pdf")).toBe("report.pdf");
    expect(
      normalizeAttachmentContentType("Application/PDF; charset=utf-8"),
    ).toBe("application/pdf");
    expect(normalizeAttachmentContentType("bad header")).toBe(
      "application/octet-stream",
    );
    expect(contentDisposition('résumé "final".pdf')).toContain(
      "filename*=UTF-8''",
    );
    expect(contentDisposition("a.pdf")).toContain('filename="a.pdf"');
  });
});
