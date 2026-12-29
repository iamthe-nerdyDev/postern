import { BaseRepository } from "./base";
import { Db, Document } from "mongodb";

export interface ThreadStateDocument extends Document {
  userId: string;
  threadId: string;
  isRead: boolean;
  isArchived: boolean;
  isStarred: boolean;
  isMuted: boolean;
  isTrashed: boolean;
  trashedAt?: Date;
  labelIds: string[];
  updatedAt: Date;
}

export class ThreadStateRepository extends BaseRepository<ThreadStateDocument> {
  constructor(db: Db) {
    super(db, "threadStates");
  }

  async findByUserAndThread(
    userId: string,
    threadId: string,
  ): Promise<ThreadStateDocument | null> {
    return this.findOne({ userId, threadId });
  }

  async findByUser(userId: string): Promise<ThreadStateDocument[]> {
    return this.find({ userId });
  }

  async upsert(
    userId: string,
    threadId: string,
    patch: Partial<ThreadStateDocument>,
  ): Promise<void> {
    await this.updateOne(
      { userId, threadId },
      { $set: { ...patch, updatedAt: new Date() } },
      { upsert: true } as any,
    );
  }

  async markRead(userId: string, threadId: string): Promise<void> {
    await this.upsert(userId, threadId, { isRead: true });
  }

  async updateState(
    userId: string,
    threadId: string,
    patch: Partial<
      Pick<
        ThreadStateDocument,
        | "isRead"
        | "isArchived"
        | "isStarred"
        | "isMuted"
        | "isTrashed"
        | "labelIds"
      >
    >,
  ): Promise<void> {
    const set: Record<string, unknown> = { updatedAt: new Date() };
    const unset: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(patch)) {
      if (value !== undefined) set[key] = value;
    }

    if (patch.isTrashed === true) set.trashedAt = new Date();
    if (patch.isTrashed === false) unset.trashedAt = "";

    const update: Record<string, unknown> = { $set: set };
    if (Object.keys(unset).length > 0) update.$unset = unset;
    await this.updateOne({ userId, threadId }, update, { upsert: true } as any);
  }

  async deleteByThread(threadId: string): Promise<void> {
    await this.collection.deleteMany({ threadId });
  }

  async deleteByThreadIds(threadIds: string[]): Promise<void> {
    if (threadIds.length === 0) return;
    await this.collection.deleteMany({ threadId: { $in: threadIds } });
  }

  async pullLabel(userId: string, labelId: string): Promise<void> {
    await this.updateMany({ userId, labelIds: labelId }, {
      $pull: { labelIds: labelId },
    } as any);
  }

  async unreadCountByUser(userId: string): Promise<number> {
    return this.count({ userId, isRead: false });
  }
}
