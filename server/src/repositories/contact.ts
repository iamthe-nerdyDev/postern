import { BaseRepository } from "./base";
import { Db, Document, ObjectId } from "mongodb";
import { docId } from "../db";

export interface ContactDocument extends Document {
  id: string;
  name: string;
  email: string;
  company?: string;
  phone?: string;
  notes?: string;
  favorite: boolean;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export class ContactRepository extends BaseRepository<ContactDocument> {
  constructor(db: Db) {
    super(db, "contacts");
  }

  async findById(id: string): Promise<ContactDocument | null> {
    return this.findOne({ _id: docId(id) });
  }

  async findByEmail(email: string): Promise<ContactDocument | null> {
    return this.findOne({ email: email.toLowerCase() });
  }

  async list(search?: string, limit = 500): Promise<ContactDocument[]> {
    const filter: Record<string, unknown> = {};
    if (search && search.trim()) {
      const rx = new RegExp(escapeRegex(search.trim()), "i");
      filter.$or = [{ name: rx }, { email: rx }, { company: rx }];
    }

    return this.collection
      .find(filter)
      .sort({ favorite: -1, name: 1 })
      .limit(limit)
      .toArray();
  }

  async updateContact(
    id: string,
    patch: Partial<
      Pick<
        ContactDocument,
        "name" | "email" | "company" | "phone" | "notes" | "favorite"
      >
    >,
  ): Promise<void> {
    const $set: Record<string, unknown> = { updatedAt: new Date() };
    for (const [key, value] of Object.entries(patch)) {
      if (value !== undefined) $set[key] = value;
    }

    if (typeof patch.email === "string") $set.email = patch.email.toLowerCase();
    await this.updateOne({ _id: docId(id) }, { $set });
  }

  async removeContact(id: string): Promise<boolean> {
    const doc = await this.findById(id);
    if (!doc) return false;

    await this.deleteOne({ _id: docId(id) });
    return true;
  }

  async findByIds(ids: string[]): Promise<ContactDocument[]> {
    return this.find({ _id: { $in: ids.map(docId) } });
  }

  async setFavoriteMany(ids: string[], favorite: boolean): Promise<void> {
    await this.updateMany(
      { _id: { $in: ids.map(docId) } },
      { $set: { favorite, updatedAt: new Date() } },
    );
  }

  async removeMany(ids: string[]): Promise<number> {
    const result = await this.collection.deleteMany({
      _id: { $in: ids.map(docId) as unknown as ObjectId[] },
    });

    return result.deletedCount;
  }
}
