import { BaseRepository } from "./base";
import { Db, Document } from "mongodb";
import { Mailbox } from "../domain/entities";
import { docId } from "../db";

export interface MailboxDocument extends Mailbox, Document {}

export class MailboxRepository extends BaseRepository<MailboxDocument> {
  constructor(db: Db) {
    super(db, "mailboxes");
  }

  async findByAddress(address: string): Promise<MailboxDocument | null> {
    return this.findOne({ address: address.toLowerCase() });
  }

  async findById(id: string): Promise<MailboxDocument | null> {
    return this.findOne({ _id: docId(id) });
  }

  async deleteById(id: string): Promise<void> {
    await this.deleteOne({ _id: docId(id) });
  }

  async findPersonalByOwner(userId: string): Promise<MailboxDocument[]> {
    return this.find({ type: "personal", ownerUserId: userId, isActive: true });
  }

  async findGroupsByMember(userId: string): Promise<MailboxDocument[]> {
    return this.find({ type: "group", memberUserIds: userId, isActive: true });
  }

  async findAccessibleByUser(
    userId: string,
    role: string,
  ): Promise<MailboxDocument[]> {
    if (role === "owner") {
      return this.find({ isActive: true });
    }

    return this.find({
      isActive: true,
      $or: [
        { type: "personal", ownerUserId: userId },
        { type: "group", memberUserIds: userId },
      ],
    });
  }

  async addressExists(address: string): Promise<boolean> {
    const count = await this.count({ address: address.toLowerCase() });
    return count > 0;
  }
}
