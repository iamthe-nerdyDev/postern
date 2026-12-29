import { BaseRepository } from "./base";
import { Db, Document } from "mongodb";

export interface WebhookEventDocument extends Document {
  svixId: string;
  type: string;
  receivedAt: Date;
  processedAt?: Date;
}

export class WebhookEventRepository extends BaseRepository<WebhookEventDocument> {
  constructor(db: Db) {
    super(db, "webhookEvents");
  }

  async exists(svixId: string): Promise<boolean> {
    const count = await this.count({ svixId });
    return count > 0;
  }

  async record(svixId: string, type: string): Promise<void> {
    await this.insertOne({ svixId, type, receivedAt: new Date() });
  }

  async markProcessed(svixId: string): Promise<void> {
    await this.updateOne({ svixId }, { $set: { processedAt: new Date() } });
  }
}
