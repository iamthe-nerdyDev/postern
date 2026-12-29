import { CategorySource, MailCategory, Thread } from "../domain/entities";
import { BaseRepository } from "./base";
import { Db, Document } from "mongodb";
import { docId } from "../db";

export interface ThreadDocument extends Thread, Document {}

export class ThreadRepository extends BaseRepository<ThreadDocument> {
  constructor(db: Db) {
    super(db, "threads");
  }

  async findById(id: string): Promise<ThreadDocument | null> {
    return this.findOne({ _id: docId(id) });
  }

  async deleteById(id: string): Promise<void> {
    await this.deleteOne({ _id: docId(id) });
  }

  async deleteByMailbox(mailboxId: string): Promise<void> {
    await this.collection.deleteMany({ mailboxId });
  }

  async findByMailbox(
    mailboxId: string,
    options?: { limit?: number; skip?: number },
  ): Promise<ThreadDocument[]> {
    let cursor = this.collection
      .find({ mailboxId })
      .sort({ lastMessageAt: -1 });

    if (options?.skip) cursor = cursor.skip(options.skip);
    if (options?.limit) cursor = cursor.limit(options.limit);
    return cursor.toArray();
  }

  async findByMailboxIds(mailboxIds: string[]): Promise<ThreadDocument[]> {
    if (mailboxIds.length === 0) return [];
    return this.collection
      .find({ mailboxId: { $in: mailboxIds } })
      .toArray();
  }

  async findByRfcMessageId(
    mailboxId: string,
    rfcMessageId: string,
  ): Promise<ThreadDocument | null> {
    return this.findOne({ mailboxId, rfcMessageIds: rfcMessageId });
  }

  async findByNormalizedSubject(
    mailboxId: string,
    normalizedSubject: string,
  ): Promise<ThreadDocument[]> {
    return this.find({ mailboxId, normalizedSubject });
  }

  async findUnclassified(
    limit = 10,
    mailboxId?: string,
  ): Promise<ThreadDocument[]> {
    const filter: Record<string, unknown> = {
      categorySource: { $exists: false },
      aiCheckedAt: { $exists: false },
    };

    if (mailboxId) filter.mailboxId = mailboxId;
    return this.collection
      .find(filter)
      .sort({ lastMessageAt: -1 })
      .limit(limit)
      .toArray();
  }

  async findWithoutCategory(
    limit = 10,
    mailboxId?: string,
  ): Promise<ThreadDocument[]> {
    const filter: Record<string, unknown> = {
      categorySource: {
        $exists: false,
      },
    };

    if (mailboxId) filter.mailboxId = mailboxId;
    return this.collection
      .find(filter)
      .sort({ lastMessageAt: -1 })
      .limit(limit)
      .toArray();
  }

  async setCategory(
    id: string,
    category: MailCategory | null,
    source?: CategorySource,
    checkedAt?: Date,
  ): Promise<void> {
    if (!category) {
      await this.updateOne(
        { _id: docId(id) },
        {
          $set: { updatedAt: new Date() },
          $unset: { category: "", categorySource: "", aiCheckedAt: "" },
        },
      );

      return;
    }

    const $set: Record<string, unknown> = {
      category,
      categorySource: source ?? "ai",
      updatedAt: new Date(),
    };

    if (checkedAt) $set.aiCheckedAt = checkedAt;
    await this.updateOne({ _id: docId(id) }, { $set });
  }

  async markAiChecked(id: string, checkedAt: Date): Promise<void> {
    await this.updateOne(
      { _id: docId(id) },
      { $set: { aiCheckedAt: checkedAt, updatedAt: checkedAt } },
    );
  }

  async resetAiChecks(): Promise<void> {
    await this.updateMany(
      { categorySource: { $ne: "manual" } },
      { $unset: { aiCheckedAt: "" } },
    );
  }

  async updateLastMessage(
    id: string,
    updates: {
      lastMessageAt: Date;
      messageCount: number;
      snippet: string;
      participants: string[];
      rfcMessageIds: string[];
    },
  ): Promise<void> {
    await this.updateOne(
      { _id: docId(id) },
      {
        $set: {
          lastMessageAt: updates.lastMessageAt,
          messageCount: updates.messageCount,
          snippet: updates.snippet,
          participants: updates.participants,
          rfcMessageIds: updates.rfcMessageIds,
          updatedAt: new Date(),
        },
      },
    );
  }
}
