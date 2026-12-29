import { BaseRepository } from "./base";
import { Db, Document } from "mongodb";

export interface PushSubscriptionDocument extends Document {
  userId: string;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  userAgent?: string;
  createdAt: Date;
}

export class PushSubscriptionRepository extends BaseRepository<PushSubscriptionDocument> {
  constructor(db: Db) {
    super(db, "pushSubscriptions");
  }

  async findByUser(userId: string): Promise<PushSubscriptionDocument[]> {
    return this.find({ userId });
  }

  async findByEndpoint(
    endpoint: string,
  ): Promise<PushSubscriptionDocument | null> {
    return this.findOne({ endpoint });
  }

  async create(sub: PushSubscriptionDocument): Promise<void> {
    await this.updateOne({ endpoint: sub.endpoint }, { $set: sub }, {
      upsert: true,
    } as any);
  }

  async deleteByEndpoint(endpoint: string): Promise<void> {
    await this.deleteOne({ endpoint });
  }

  async deleteByUser(userId: string): Promise<void> {
    await this.collection.deleteMany({ userId });
  }
}
