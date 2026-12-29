import { BaseRepository } from "./base";
import { Db, Document } from "mongodb";
import { docId } from "../db";

export type ScheduledStatus =
  "scheduled" | "sending" | "sent" | "failed" | "cancelled";

export interface ScheduledAttachment {
  id: string;
  fileId: string;
  filename: string;
  contentType: string;
  size: number;
  contentId?: string;
  isInline?: boolean;
  storage: "gridfs";
  purpose: "composer" | "attachment";
}

export interface ScheduledMessageDocument extends Document {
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
  replyTo: string[];
  attachments?: ScheduledAttachment[];
  agendaJobId?: string;
  scheduledAt: Date;
  status: ScheduledStatus;
  error?: string;
  messageId?: string;
  resendEmailId?: string;
  sentAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export class ScheduledMessageRepository extends BaseRepository<ScheduledMessageDocument> {
  constructor(db: Db) {
    super(db, "scheduledMessages");
  }

  async findById(id: string): Promise<ScheduledMessageDocument | null> {
    return this.findOne({ _id: docId(id) });
  }

  async findPending(): Promise<ScheduledMessageDocument[]> {
    return this.collection.find({ status: "scheduled" }).toArray();
  }

  async findByUser(
    userId: string,
    limit = 100,
  ): Promise<ScheduledMessageDocument[]> {
    return this.collection
      .find({ userId, status: { $in: ["scheduled", "sending", "failed"] } })
      .sort({ scheduledAt: 1 })
      .limit(limit)
      .toArray();
  }

  async findPendingForThread(
    threadId: string,
  ): Promise<ScheduledMessageDocument[]> {
    return this.collection.find({ threadId, status: "scheduled" }).toArray();
  }

  async findDue(now: Date, limit = 20): Promise<ScheduledMessageDocument[]> {
    return this.collection
      .find({ status: "scheduled", scheduledAt: { $lte: now } })
      .sort({ scheduledAt: 1 })
      .limit(limit)
      .toArray();
  }

  async claim(id: string): Promise<ScheduledMessageDocument | null> {
    const claimed = await this.collection.findOneAndUpdate(
      { _id: docId(id), status: "scheduled" } as any,
      { $set: { status: "sending", updatedAt: new Date() } },
      { returnDocument: "after" },
    );

    return (claimed as ScheduledMessageDocument | null) ?? null;
  }

  async markSent(
    id: string,
    result: { messageId: string; resendEmailId: string },
  ): Promise<void> {
    const now = new Date();
    await this.updateOne(
      { _id: docId(id) },
      {
        $set: {
          status: "sent",
          messageId: result.messageId,
          resendEmailId: result.resendEmailId,
          sentAt: now,
          error: undefined,
          updatedAt: now,
        },
      },
    );
  }

  async markFailed(id: string, error: string): Promise<void> {
    await this.updateOne(
      { _id: docId(id) },
      { $set: { status: "failed", error, updatedAt: new Date() } },
    );
  }

  async markRetry(id: string, error: string): Promise<void> {
    await this.updateOne(
      { _id: docId(id), status: "sending" },
      { $set: { status: "scheduled", error, updatedAt: new Date() } },
    );
  }

  async setAgendaJobId(id: string, jobId: string): Promise<void> {
    await this.updateOne(
      { _id: docId(id) },
      { $set: { agendaJobId: jobId, updatedAt: new Date() } },
    );
  }

  async deleteById(id: string): Promise<void> {
    await this.deleteOne({ _id: docId(id) });
  }

  async findByMailbox(mailboxId: string): Promise<ScheduledMessageDocument[]> {
    return this.collection.find({ mailboxId }).toArray();
  }

  async deleteByMailbox(mailboxId: string): Promise<void> {
    await this.collection.deleteMany({ mailboxId });
  }

  async resetStaleSending(olderThan: Date): Promise<number> {
    const result = await this.collection.updateMany(
      { status: "sending", updatedAt: { $lt: olderThan } },
      { $set: { status: "scheduled", updatedAt: new Date() } },
    );

    return result.modifiedCount;
  }

  async resetStaleSendingFor(id: string, olderThan: Date): Promise<boolean> {
    const result = await this.collection.updateOne(
      {
        _id: docId(id),
        status: "sending",
        updatedAt: { $lt: olderThan },
      } as any,
      { $set: { status: "scheduled", updatedAt: new Date() } },
    );

    return result.modifiedCount > 0;
  }

  async cancel(id: string, userId: string): Promise<boolean> {
    const result = await this.collection.updateOne(
      { _id: docId(id), userId, status: "scheduled" } as any,
      { $set: { status: "cancelled", updatedAt: new Date() } },
    );

    return result.matchedCount > 0;
  }

  async deleteFailed(id: string, userId: string): Promise<boolean> {
    const result = await this.collection.deleteOne({
      _id: docId(id),
      userId,
      status: "failed",
    } as any);

    return result.deletedCount > 0;
  }

  async retry(
    id: string,
    userId: string,
  ): Promise<ScheduledMessageDocument | null> {
    const now = new Date();
    const result = await this.collection.updateOne(
      { _id: docId(id), userId, status: "failed" } as any,
      {
        $set: { status: "scheduled", scheduledAt: now, updatedAt: now },
        $unset: { error: "" },
      },
    );

    if (result.matchedCount === 0) return null;
    return this.findById(id);
  }
}
