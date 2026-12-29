import { BaseRepository } from "./base";
import { Db, Document } from "mongodb";
import { docId } from "../db";

export interface SignatureDocument extends Document {
  userId: string;
  name: string;
  html: string;
  text: string;
  isDefault: boolean;
  useOnReplies: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export class SignatureRepository extends BaseRepository<SignatureDocument> {
  constructor(db: Db) {
    super(db, "signatures");
  }

  async findByUser(userId: string): Promise<SignatureDocument[]> {
    return this.find({ userId });
  }

  async findDefault(userId: string): Promise<SignatureDocument | null> {
    return this.findOne({ userId, isDefault: true });
  }

  async create(signature: SignatureDocument): Promise<void> {
    await this.insertOne(signature);
  }

  async update(id: string, patch: Partial<SignatureDocument>): Promise<void> {
    await this.updateOne(
      { _id: docId(id) },
      { $set: { ...patch, updatedAt: new Date() } },
    );
  }

  async remove(id: string): Promise<void> {
    await this.deleteOne({ _id: docId(id) });
  }
}
