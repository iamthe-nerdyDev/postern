import { Db, Document } from "mongodb";
import { BaseRepository } from "./base";

export interface AppSettingDocument extends Document {
  key: string;
  value: unknown;
  updatedAt: Date;
}

export class AppSettingsRepository extends BaseRepository<AppSettingDocument> {
  constructor(db: Db) {
    super(db, "appSettings");
  }

  async get<T>(key: string): Promise<T | null> {
    const doc = await this.findOne({ _id: key });
    return (doc?.value as T) ?? null;
  }

  async set(key: string, value: unknown): Promise<void> {
    await this.updateOne(
      { _id: key },
      { $set: { key, value, updatedAt: new Date() } },
      { upsert: true },
    );
  }
}
