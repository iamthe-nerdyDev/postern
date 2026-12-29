import { BaseRepository } from "./base";
import { Db, Document } from "mongodb";
import { docId } from "../db";

export interface PasskeyDocument extends Document {
  id: string;
  userId: string;
  credentialId: string;
  publicKey: string;
  counter: number;
  transports?: string[];
  deviceType?: string;
  backedUp?: boolean;
  name: string;
  createdAt: Date;
  updatedAt: Date;
  lastUsedAt?: Date;
}

export class PasskeyRepository extends BaseRepository<PasskeyDocument> {
  constructor(db: Db) {
    super(db, "passkeys");
  }

  async findByUser(userId: string): Promise<PasskeyDocument[]> {
    return this.find({ userId }, { sort: { createdAt: 1 } });
  }

  async findByCredentialId(
    credentialId: string,
  ): Promise<PasskeyDocument | null> {
    return this.findOne({ credentialId });
  }

  async findByIdForUser(
    id: string,
    userId: string,
  ): Promise<PasskeyDocument | null> {
    return this.findOne({ _id: docId(id), userId });
  }

  async create(passkey: PasskeyDocument): Promise<void> {
    await this.insertOne(passkey);
  }

  async updateCounter(
    id: string,
    counter: number,
    lastUsedAt: Date,
  ): Promise<void> {
    await this.updateOne(
      { _id: docId(id) },
      { $set: { counter, lastUsedAt, updatedAt: lastUsedAt } },
    );
  }

  async deleteForUser(id: string, userId: string): Promise<boolean> {
    const existing = await this.findByIdForUser(id, userId);
    if (!existing) return false;
    await this.deleteOne({ _id: docId(id), userId });
    return true;
  }
}
