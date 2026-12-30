import { BaseRepository } from "./base";
import { Db, Document } from "mongodb";
import { Message } from "../domain/entities";
import { docId } from "../db";

export interface MessageDocument extends Message, Document {}

export class MessageRepository extends BaseRepository<MessageDocument> {
  constructor(db: Db) {
    super(db, "messages");
  }

  async findById(id: string): Promise<MessageDocument | null> {
    return this.findOne({ _id: docId(id) });
  }

  async findByResendEmailId(
    resendEmailId: string,
  ): Promise<MessageDocument | null> {
    return this.findOne({ resendEmailId });
  }

  async findByMailboxAndResendEmailId(
    mailboxId: string,
    resendEmailId: string,
  ): Promise<MessageDocument | null> {
    return this.findOne({ mailboxId, resendEmailId });
  }

  async countByThread(threadId: string): Promise<number> {
    return this.collection.countDocuments({ threadId });
  }

  async countByThreadIds(threadIds: string[]): Promise<Map<string, number>> {
    if (threadIds.length === 0) return new Map();
    const rows = await this.collection
      .aggregate<{ _id: string; count: number }>([
        { $match: { threadId: { $in: threadIds } } },
        { $group: { _id: "$threadId", count: { $sum: 1 } } },
      ])
      .toArray();
    return new Map(rows.map((row) => [row._id, row.count]));
  }

  async latestDirectionByThreadIds(
    threadIds: string[],
  ): Promise<Map<string, Message["direction"]>> {
    if (threadIds.length === 0) return new Map();
    const rows = await this.collection
      .aggregate<{ _id: string; direction: Message["direction"] }>([
        { $match: { threadId: { $in: threadIds } } },
        { $sort: { occurredAt: 1, _id: 1 } },
        { $group: { _id: "$threadId", direction: { $last: "$direction" } } },
      ])
      .toArray();
    return new Map(rows.map((row) => [row._id, row.direction]));
  }

  async deleteByThread(threadId: string): Promise<void> {
    await this.collection.deleteMany({ threadId });
  }

  async deleteByMailbox(mailboxId: string): Promise<void> {
    await this.collection.deleteMany({ mailboxId });
  }

  async findByAttachmentFileId(
    fileId: string,
  ): Promise<MessageDocument | null> {
    return this.findOne({ "attachments.fileId": fileId });
  }

  async findByThread(
    threadId: string,
    options?: { limit?: number; skip?: number },
  ): Promise<MessageDocument[]> {
    let cursor = this.collection.find({ threadId }).sort({ occurredAt: 1 });
    if (options?.skip) cursor = cursor.skip(options.skip);
    if (options?.limit) cursor = cursor.limit(options.limit);
    return cursor.toArray();
  }

  async findOutboundByUser(
    userId: string,
    options?: { limit?: number; skip?: number },
  ): Promise<MessageDocument[]> {
    let cursor = this.collection
      .find({ direction: "out", sentByUserId: userId })
      .sort({ occurredAt: -1 });

    if (options?.skip) cursor = cursor.skip(options.skip);
    if (options?.limit) cursor = cursor.limit(options.limit);
    return cursor.toArray();
  }

  async findBounced(options?: {
    limit?: number;
    skip?: number;
  }): Promise<MessageDocument[]> {
    let cursor = this.collection
      .find({ direction: "out", status: "bounced" })
      .sort({ occurredAt: -1 });

    if (options?.skip) cursor = cursor.skip(options.skip);
    if (options?.limit) cursor = cursor.limit(options.limit);
    return cursor.toArray();
  }

  async updateStatus(
    id: string,
    status: Message["status"],
    statusReason?: string,
    event?: { type: string; at: Date; detail?: Record<string, unknown> },
  ): Promise<void> {
    const update: Record<string, unknown> = {
      $set: {
        status,
        statusReason,
        updatedAt: new Date(),
      },
      $push: {
        events: {
          type: status,
          at: new Date(),
          detail: event?.detail,
        },
      },
    };

    if (event) {
      update.$push = {
        events: {
          type: event.type,
          at: event.at,
          detail: event.detail,
        },
      };

      update.$set = {
        status,
        statusReason: event.detail?.reason ?? statusReason,
        updatedAt: new Date(),
      };
    }

    await this.updateOne({ _id: docId(id) }, update);
  }
}
