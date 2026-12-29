import { BaseRepository } from "./base";
import { Db, Document } from "mongodb";
import { docId } from "../db";
import { User } from "../domain/entities";

export interface UserDocument extends User, Document {}

export class UserRepository extends BaseRepository<UserDocument> {
  constructor(db: Db) {
    super(db, "users");
  }

  async findByEmail(email: string): Promise<UserDocument | null> {
    return this.findOne({ email: email.toLowerCase() });
  }

  async findById(id: string): Promise<UserDocument | null> {
    return this.findOne({ _id: docId(id) });
  }

  async emailExists(email: string): Promise<boolean> {
    const count = await this.count({ email: email.toLowerCase() });
    return count > 0;
  }

  async updateLastLogin(id: string, date: Date): Promise<void> {
    await this.updateOne(
      { _id: docId(id) },
      { $set: { lastLoginAt: date, updatedAt: date } },
    );
  }

  async setPassword(id: string, hash: string, date: Date): Promise<void> {
    await this.updateOne(
      { _id: docId(id) },
      {
        $set: {
          passwordHash: hash,
          updatedAt: date,
          mustChangePassword: false,
        },
      },
    );
  }

  async setActive(id: string, active: boolean, date: Date): Promise<void> {
    await this.updateOne(
      { _id: docId(id) },
      { $set: { isActive: active, updatedAt: date } },
    );
  }

  async listActive(): Promise<UserDocument[]> {
    return this.find({ isActive: true });
  }

  async listByRole(role: "owner" | "member"): Promise<UserDocument[]> {
    return this.find({ role });
  }

  async setNotifyOnCc(id: string, value: boolean, date: Date): Promise<void> {
    await this.updateOne(
      { _id: docId(id) },
      { $set: { notifyOnCc: value, updatedAt: date } },
    );
  }
}
