import { Db } from "mongodb";
import { parseMessageIds } from "../services/emailHeaders";

export class IndexInitializer {
  constructor(private db: Db) {}

  async ensure(): Promise<void> {
    const messages = this.db.collection("messages");
    const existingMessageIndexes = await messages.indexes().catch(() => []);
    const legacyMessageIndex = existingMessageIndexes.find(
      (index) =>
        index.name === "mailboxId_1_resendEmailId_1" &&
        !index.partialFilterExpression,
    );

    if (legacyMessageIndex) {
      await messages.dropIndex("mailboxId_1_resendEmailId_1");
    }

    await this.db.collection("scheduledMessages").updateMany(
      {
        error: {
          $regex:
            "^E11000 duplicate key error collection: postern\\.messages index: mailboxId_1_resendEmailId_1",
        },
      },
      {
        $set: {
          error: "The message could not be sent. Retry to try again.",
        },
      },
    );

    const agendaJobs = this.db.collection("agendaJobs");
    const duplicateSingles = await agendaJobs
      .aggregate([
        { $match: { type: "single" } },
        { $sort: { _id: 1 } },
        {
          $group: {
            _id: "$name",
            ids: { $push: "$_id" },
            count: { $sum: 1 },
          },
        },
        { $match: { count: { $gt: 1 } } },
      ])
      .toArray()
      .catch(() => []);

    for (const group of duplicateSingles) {
      await agendaJobs.deleteMany({
        _id: {
          $in: group.ids.slice(1),
        },
      });
    }

    const duplicateScheduled = await agendaJobs
      .aggregate([
        {
          $match: {
            name: "send scheduled message",
            "data.scheduledId": { $type: "string" },
            nextRunAt: { $type: "date" },
          },
        },
        { $sort: { _id: 1 } },
        {
          $group: {
            _id: "$data.scheduledId",
            ids: { $push: "$_id" },
            count: { $sum: 1 },
          },
        },
        { $match: { count: { $gt: 1 } } },
      ])
      .toArray()
      .catch(() => []);

    for (const group of duplicateScheduled) {
      await agendaJobs.deleteMany({
        _id: {
          $in: group.ids.slice(1),
        },
      });
    }

    await Promise.all([
      // agendaJobs: one recurring job per name and one active send job per message
      (async () => {
        await agendaJobs.createIndex(
          { name: 1 },
          {
            name: "postern_single_job_unique",
            unique: true,
            partialFilterExpression: { type: "single" },
          },
        );

        await agendaJobs.createIndex(
          { "data.scheduledId": 1 },
          {
            name: "postern_scheduled_job_unique",
            unique: true,
            partialFilterExpression: {
              name: "send scheduled message",
              "data.scheduledId": { $type: "string" },
              nextRunAt: { $type: "date" },
            },
          },
        );
      })(),
      // users
      this.db.collection("users").createIndex({ email: 1 }, { unique: true }),
      // mailboxStates
      this.db
        .collection("mailboxStates")
        .createIndex({ userId: 1, mailboxId: 1 }, { unique: true }),
      // mailboxes
      this.db
        .collection("mailboxes")
        .createIndex({ address: 1 }, { unique: true }),
      // threads
      this.db
        .collection("threads")
        .createIndex({ mailboxId: 1, lastMessageAt: -1 }),
      this.db
        .collection("threads")
        .createIndex({ mailboxId: 1, rfcMessageIds: 1 }),
      this.db
        .collection("threads")
        .createIndex({ categorySource: 1, aiCheckedAt: 1 }),
      // messages
      messages.createIndex(
        { mailboxId: 1, resendEmailId: 1 },
        {
          unique: true,
          partialFilterExpression: { resendEmailId: { $type: "string" } },
        },
      ),
      messages.createIndex({ threadId: 1 }),
      this.db
        .collection("messages")
        .createIndex({ direction: 1, occurredAt: -1 }),
      messages.createIndex({ status: 1 }),
      // threadStates
      this.db
        .collection("threadStates")
        .createIndex({ userId: 1, threadId: 1 }, { unique: true }),
      // unroutedEmails
      this.db.collection("unroutedEmails").createIndex({ receivedAt: -1 }),
      // sessions
      this.db
        .collection("sessions")
        .createIndex({ tokenHash: 1 }, { unique: true }),
      this.db.collection("sessions").createIndex({ userId: 1, createdAt: -1 }),
      this.db
        .collection("sessions")
        .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      // passkeys
      this.db.collection("passkeys").createIndex({ userId: 1 }),
      this.db
        .collection("passkeys")
        .createIndex({ credentialId: 1 }, { unique: true }),
      // pushSubscriptions
      this.db
        .collection("pushSubscriptions")
        .createIndex({ endpoint: 1 }, { unique: true }),
      // auditLogs
      this.db.collection("auditLogs").createIndex({ createdAt: -1 }),
      // webhookEvents
      this.db
        .collection("webhookEvents")
        .createIndex({ svixId: 1 }, { unique: true }),
      // signatures
      this.db.collection("signatures").createIndex({ userId: 1 }),
      // scheduledMessages
      this.db
        .collection("scheduledMessages")
        .createIndex({ status: 1, scheduledAt: 1 }),
      this.db
        .collection("scheduledMessages")
        .createIndex({ userId: 1, scheduledAt: -1 }),
      // labels
      this.db.collection("labels").createIndex({ userId: 1 }),
      // contacts
      this.db
        .collection("contacts")
        .createIndex({ email: 1 }, { unique: true }),
      // drafts
      this.db.collection("drafts").createIndex({ userId: 1, updatedAt: -1 }),
      this.db.collection("contacts").createIndex({ name: 1 }),
      // files (GridFS metadata)
      this.db
        .collection("files.files")
        .createIndex({ "metadata.ownerUserId": 1 }),
      this.db
        .collection("files.files")
        .createIndex(
          { "metadata.publicToken": 1 },
          { unique: true, sparse: true },
        ),
    ]);

    await this.repairThreadMetadata();
    await this.repairSentThreadStates();
  }

  private async repairThreadMetadata(): Promise<void> {
    const counts = await this.db
      .collection("messages")
      .aggregate<{ _id: string | null; count: number }>([
        { $group: { _id: "$threadId", count: { $sum: 1 } } },
      ])
      .toArray()
      .catch(() => []);

    const countByThread = new Map<string, number>();
    for (const row of counts) {
      if (typeof row._id === "string") countByThread.set(row._id, row.count);
    }

    const threads = await this.db
      .collection("threads")
      .find({}, { projection: { messageCount: 1, rfcMessageIds: 1 } })
      .toArray()
      .catch(() => []);

    const operations: Record<string, unknown>[] = [];
    for (const thread of threads) {
      const id = String(thread._id);
      const expectedCount = countByThread.get(id) ?? 0;
      const currentIds = Array.isArray(thread.rfcMessageIds)
        ? thread.rfcMessageIds
        : [];
      const normalizedIds = parseMessageIds(currentIds);
      const idsChanged =
        JSON.stringify(normalizedIds) !== JSON.stringify(currentIds);

      const set: Record<string, unknown> = {};
      if (thread.messageCount !== expectedCount) {
        set.messageCount = expectedCount;
      }
      if (idsChanged) set.rfcMessageIds = normalizedIds;

      if (Object.keys(set).length > 0) {
        operations.push({
          updateOne: {
            filter: { _id: thread._id },
            update: { $set: set },
          },
        });
      }
    }

    if (operations.length > 0) {
      await this.db
        .collection("threads")
        .bulkWrite(operations as any, { ordered: false });
    }
  }

  private async repairSentThreadStates(): Promise<void> {
    const latest = await this.db
      .collection("messages")
      .aggregate<{ _id: string; direction: string }>([
        { $sort: { occurredAt: 1, _id: 1 } },
        { $group: { _id: "$threadId", direction: { $last: "$direction" } } },
      ])
      .toArray()
      .catch(() => []);

    const outboundThreadIds = latest
      .filter((row) => row.direction === "out" && typeof row._id === "string")
      .map((row) => row._id);

    if (outboundThreadIds.length === 0) return;

    await this.db
      .collection("threadStates")
      .updateMany(
        { threadId: { $in: outboundThreadIds }, isRead: false },
        { $set: { isRead: true, updatedAt: new Date() } },
      )
      .catch(() => {});
  }
}
