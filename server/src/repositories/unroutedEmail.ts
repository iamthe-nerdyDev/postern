import { BaseRepository } from "./base";
import { Db, Document } from "mongodb";

export interface UnroutedEmailDocument extends Document {
  subject: string;
  from: { name?: string; address: string };
  to: Array<{ name?: string; address: string }>;
  cc: Array<{ name?: string; address: string }>;
  html?: string;
  text?: string;
  receivedAt: Date;
  resendEmailId?: string;
}

export class UnroutedEmailRepository extends BaseRepository<UnroutedEmailDocument> {
  constructor(db: Db) {
    super(db, "unroutedEmails");
  }

  async listRecent(limit = 50): Promise<UnroutedEmailDocument[]> {
    return this.find({}, { sort: { receivedAt: -1 }, limit });
  }
}
