import { BaseRepository } from "./base";
import { Db, Document } from "mongodb";

export interface MailboxStateDocument extends Document {
  userId: string;
  mailboxId: string;
  isMuted: boolean;
  updatedAt: Date;
}

export class MailboxStateRepository extends BaseRepository<MailboxStateDocument> {
  constructor(db: Db) {
    super(db, "mailboxStates");
  }

  async findByUserAndMailbox(
    userId: string,
    mailboxId: string,
  ): Promise<MailboxStateDocument | null> {
    return this.findOne({ userId, mailboxId });
  }

  async findByUser(userId: string): Promise<MailboxStateDocument[]> {
    return this.find({ userId });
  }

  async setMuted(
    userId: string,
    mailboxId: string,
    isMuted: boolean,
  ): Promise<void> {
    await this.updateOne(
      { userId, mailboxId },
      { $set: { isMuted, updatedAt: new Date() } },
      { upsert: true } as any,
    );
  }

  async deleteByMailbox(mailboxId: string): Promise<void> {
    await this.collection.deleteMany({ mailboxId });
  }
}
