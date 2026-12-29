import { Db, ObjectId, GridFSBucket } from "mongodb";
import { Readable } from "node:stream";

export interface FileStorage {
  uploadStream(params: {
    filename: string;
    contentType: string;
    ownerUserId: string;
    purpose: "composer" | "signature" | "attachment";
    publicToken?: string;
  }): Promise<{
    id: string;
    uploadStream: NodeJS.WritableStream;
  }>;

  downloadStream(id: string): NodeJS.ReadableStream | null;

  findById(id: string): Promise<{
    id: string;
    ownerUserId: string;
    purpose: string;
    contentType: string;
    size: number;
    publicToken?: string;
    filename: string;
  } | null>;

  findByPublicToken(token: string): Promise<{
    id: string;
    ownerUserId: string;
    purpose: string;
    contentType: string;
    size: number;
    publicToken?: string;
    filename: string;
  } | null>;

  readFile(id: string): Promise<Buffer | null>;

  usageByOwner(ownerUserId: string): Promise<number>;

  deleteById(id: string): Promise<void>;

  findUploadsOlderThan(cutoff: Date): Promise<Array<{ id: string }>>;
}

export class GridFSFileStorage implements FileStorage {
  private bucket: GridFSBucket;

  constructor(private readonly db: Db) {
    this.bucket = new GridFSBucket(db, {
      bucketName: "files",
    });
  }

  async uploadStream(params: {
    filename: string;
    contentType: string;
    ownerUserId: string;
    purpose: "composer" | "signature" | "attachment";
    publicToken?: string;
  }): Promise<{ id: string; uploadStream: NodeJS.WritableStream }> {
    const id = new ObjectId().toString();
    const metadata: Record<string, unknown> = {
      ownerUserId: params.ownerUserId,
      purpose: params.purpose,
      contentType: params.contentType,
    };

    if (params.publicToken) {
      metadata.publicToken = params.publicToken;
    }

    const uploadStream = this.bucket.openUploadStream(params.filename, {
      id: new ObjectId(id),
      metadata,
    });

    return { id, uploadStream };
  }

  downloadStream(id: string): NodeJS.ReadableStream | null {
    try {
      return this.bucket.openDownloadStream(new ObjectId(id));
    } catch {
      return null;
    }
  }

  private mapFile(file: any) {
    return {
      id: file._id.toString(),
      ownerUserId: file.metadata?.ownerUserId,
      purpose: file.metadata?.purpose,
      contentType: file.metadata?.contentType,
      size: file.length,
      publicToken: file.metadata?.publicToken,
      filename: file.filename,
    };
  }

  async findById(id: string) {
    try {
      const file = await this.db
        .collection("files.files")
        .findOne({ _id: new ObjectId(id) });
      if (!file) return null;
      return this.mapFile(file);
    } catch {
      return null;
    }
  }

  async findByPublicToken(token: string) {
    try {
      const file = await this.db
        .collection("files.files")
        .findOne({ "metadata.publicToken": token });
      if (!file) return null;
      return this.mapFile(file);
    } catch {
      return null;
    }
  }

  async readFile(id: string): Promise<Buffer | null> {
    const stream = this.downloadStream(id);
    if (!stream) return null;
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of stream as Readable) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }

      return Buffer.concat(chunks);
    } catch {
      return null;
    }
  }

  async usageByOwner(ownerUserId: string): Promise<number> {
    const rows = await this.db
      .collection("files.files")
      .aggregate([
        { $match: { "metadata.ownerUserId": ownerUserId } },
        { $group: { _id: null, total: { $sum: "$length" } } },
      ])
      .toArray();

    return Number((rows[0] as any)?.total ?? 0);
  }

  async deleteById(id: string): Promise<void> {
    try {
      await this.bucket.delete(new ObjectId(id));
    } catch {
      // ..
    }
  }

  async findUploadsOlderThan(cutoff: Date) {
    const files = await this.db
      .collection("files.files")
      .find({
        "metadata.purpose": { $in: ["composer", "attachment"] },
        uploadDate: { $lt: cutoff },
      })
      .toArray();
    return files.map((f: any) => ({ id: f._id.toString() }));
  }
}
