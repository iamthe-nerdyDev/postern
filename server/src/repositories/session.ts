import { BaseRepository } from "./base";
import { Db, Document } from "mongodb";

export interface SessionDocument extends Document {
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

  async deleteExpired(): Promise<void> {
    await this.collection.deleteMany({ expiresAt: { $lt: new Date() } });
  }
}
