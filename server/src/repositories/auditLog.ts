import { BaseRepository } from "./base";
import { Db, Document } from "mongodb";

export interface AuditLogDocument extends Document {
  actorUserId?: string;
  action: string;
  targetType: string;
  targetId?: string;
  meta?: Record<string, unknown>;
  createdAt: Date;
}

export class AuditLogRepository extends BaseRepository<AuditLogDocument> {
  constructor(db: Db) {
    super(db, "auditLogs");
  }

  async create(entry: {
    actorUserId?: string;
    action: string;
    targetType: string;
    targetId?: string;
    meta?: Record<string, unknown>;
  }): Promise<void> {
    await this.insertOne({
      actorUserId: entry.actorUserId,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId,
      meta: entry.meta,
      createdAt: new Date(),
    });
  }

  async list(options?: {
    limit?: number;
    skip?: number;
  }): Promise<AuditLogDocument[]> {
    let cursor = this.collection.find({}).sort({ createdAt: -1 });
    if (options?.skip) cursor = cursor.skip(options.skip);
    if (options?.limit) cursor = cursor.limit(options.limit);
    return cursor.toArray();
  }
}
