import { BaseRepository } from "./base";
import { Db, Document } from "mongodb";

export interface FileDocument extends Document {
  ownerUserId: string;
  purpose: "composer" | "signature" | "attachment";
  contentType: string;
  size: number;
  publicToken?: string;
  uploadedAt: Date;
}

export class FileRepository extends BaseRepository<FileDocument> {
  constructor(db: Db) {
    super(db, "files");
  }

  async findByOwner(userId: string): Promise<FileDocument[]> {
    return this.find({ ownerUserId: userId });
  }

  async findByPublicToken(publicToken: string): Promise<FileDocument | null> {
    return this.findOne({ publicToken });
  }

  async findComposerOlderThan(cutoff: Date): Promise<FileDocument[]> {
    return this.find({ purpose: "composer", uploadedAt: { $lt: cutoff } });
  }
}
