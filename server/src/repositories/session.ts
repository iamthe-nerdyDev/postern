import { BaseRepository } from "./base";
import { Db, Document } from "mongodb";
import { docId } from "../db";

export interface SessionDocument extends Document {
  id: string;
  tokenHash: string;
  userId: string;
  expiresAt: Date;
  ip?: string;
  userAgent?: string;
  createdAt: Date;
}

export class SessionRepository extends BaseRepository<SessionDocument> {
  constructor(db: Db) {
    super(db, "sessions");
  }

  async findByTokenHash(tokenHash: string): Promise<SessionDocument | null> {
    return this.findOne({ tokenHash });
  }

  async create(session: SessionDocument): Promise<void> {
    await this.insertOne(session);
  }

  async revokeUserSessions(userId: string): Promise<void> {
    await this.collection.deleteMany({ userId });
  }

  async revokeSession(tokenHash: string): Promise<void> {
    await this.deleteOne({ tokenHash });
  }

  async findByUser(userId: string): Promise<SessionDocument[]> {
    return this.find({ userId }, { sort: { createdAt: -1 } });
  }

  async revokeSessionForUser(id: string, userId: string): Promise<boolean> {
    const result = await this.collection.deleteOne({
      _id: docId(id),
      userId,
    } as any);

    return result.deletedCount > 0;
  }

  async revokeOtherUserSessions(
    userId: string,
    keepTokenHash: string,
  ): Promise<number> {
    const result = await this.collection.deleteMany({
      userId,
      tokenHash: { $ne: keepTokenHash },
    });

    return result.deletedCount;
  }

  async deleteExpired(): Promise<void> {
    await this.collection.deleteMany({ expiresAt: { $lt: new Date() } });
  }
}
