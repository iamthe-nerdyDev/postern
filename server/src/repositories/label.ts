import { BaseRepository } from "./base";
import { Db, Document } from "mongodb";
import { docId } from "../db";

export interface LabelDocument extends Document {
  id: string;
  userId: string;
  name: string;
  color: string;
  createdAt: Date;
  updatedAt: Date;
}

export class LabelRepository extends BaseRepository<LabelDocument> {
  constructor(db: Db) {
    super(db, "labels");
  }

  async findById(id: string): Promise<LabelDocument | null> {
    return this.findOne({ _id: docId(id) });
  }

  async findByUser(userId: string): Promise<LabelDocument[]> {
    return this.collection.find({ userId }).sort({ createdAt: 1 }).toArray();
  }

  async findByIdsForUser(
    ids: string[],
    userId: string,
  ): Promise<LabelDocument[]> {
    if (ids.length === 0) return [];
    return this.collection.find({ userId, _id: { $in: ids } } as any).toArray();
  }

  async updateLabel(
    id: string,
    userId: string,
    patch: { name?: string; color?: string },
  ): Promise<void> {
    const $set: Record<string, unknown> = { updatedAt: new Date() };
    if (patch.name !== undefined) $set.name = patch.name;
    if (patch.color !== undefined) $set.color = patch.color;
    await this.updateOne({ _id: docId(id), userId }, { $set });
  }

  async removeForUser(id: string, userId: string): Promise<boolean> {
    const doc = await this.findOne({ _id: docId(id), userId });
    if (!doc) return false;
    await this.deleteOne({ _id: docId(id), userId });
    return true;
  }
}
