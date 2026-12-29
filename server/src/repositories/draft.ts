import { BaseRepository } from "./base";
import { Db, Document } from "mongodb";
import { docId } from "../db";

export interface DraftAttachment {
  id: string;
  filename: string;
  contentType: string;
  size: number;
}

export interface DraftDocument extends Document {
  id: string;
  userId: string;
  mailboxId: string;
  threadId?: string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  html: string;
  text?: string;
  attachments?: DraftAttachment[];
  signatureId?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export class DraftRepository extends BaseRepository<DraftDocument> {
  constructor(db: Db) {
    super(db, "drafts");
  }

  async findById(id: string): Promise<DraftDocument | null> {
    return this.findOne({ _id: docId(id) });
  }

  async findByUser(userId: string): Promise<DraftDocument[]> {
    return this.collection.find({ userId }).sort({ updatedAt: -1 }).toArray();
  }

  async removeById(id: string): Promise<void> {
    await this.deleteOne({ _id: docId(id) });
  }

  async deleteByMailbox(mailboxId: string): Promise<void> {
    await this.collection.deleteMany({ mailboxId });
  }
}
